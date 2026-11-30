import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";

const read = path => JSON.parse(readFileSync(new URL("../experiments/" + path, import.meta.url), "utf8"));

async function withWorkspace(browser, options, run) {
  const server = buildServer(options);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const root = "http://127.0.0.1:" + server.address().port;
  const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => route.request().url().startsWith(root + "/") ? route.continue() : route.abort());
  try {
    await run(page, root);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    await new Promise(resolve => server.close(resolve));
  }
}

async function switchInterface(page, language) {
  const menu = page.locator("#languagesMenu");
  await menu.locator("summary").click();
  await menu.locator("[data-ownit-interface]").selectOption(language);
  assert.equal(await menu.locator('[lang="en"]').last().textContent(), "English");
  await menu.locator("summary").click();
  await page.waitForFunction(locale => document.documentElement.lang === locale, language);
}

async function checkHistory(browser, dbPath) {
  const { session } = read("v11-workshop.json");
  const [original] = session.concepts.find(concept => concept.history.length).history;
  const stored = JSON.stringify(session);
  // Schema captured from the released V1.8.1 database. The session is the committed workshop recording.
  const old = new DatabaseSync(dbPath);
  try {
    old.exec(`CREATE TABLE sessions (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE comparisons (
        target TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
        previous TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, data TEXT NOT NULL);
      CREATE TABLE activity (
        session TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        id TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, idx INTEGER,
        calls INTEGER NOT NULL DEFAULT 0, waitMs INTEGER NOT NULL DEFAULT 0, focusMs INTEGER NOT NULL DEFAULT 0,
        goal TEXT, detail TEXT NOT NULL DEFAULT '', PRIMARY KEY(session,id));`);
    old.prepare("INSERT INTO sessions VALUES (?, ?)").run(session.id, stored);
  } finally {
    old.close();
  }

  await withWorkspace(browser, { dbPath, ask: () => assert.fail("History must not call the provider") }, async (page, root) => {
    const writes = [];
    page.on("request", request => { if (request.method() === "POST") writes.push(request.url()); });
    await page.goto(root + "/?session=" + session.id);
    await page.getByRole("button", { name: "My learning summary" }).waitFor();
    await switchInterface(page, "zh-CN");
    await page.getByRole("button", { name: "我的学习小结" }).click();
    const summary = page.locator("#dialogBody");
    await summary.getByText("回答与评估依据", { exact: true }).first().click();
    assert.equal(await summary.getByText(original.answer, { exact: true }).first().textContent(), original.answer);
    await page.locator("#closeDialog").click();
    await page.reload();
    await page.getByRole("button", { name: "我的学习小结" }).waitFor();
    await switchInterface(page, "en");
    await page.getByRole("button", { name: "My learning summary" }).waitFor();
    assert.deepEqual(writes, []);
  });

  const current = new DatabaseSync(dbPath, { readOnly: true });
  try {
    assert.equal(current.prepare("SELECT data FROM sessions WHERE id=?").get(session.id).data, stored);
  } finally {
    current.close();
  }
}

async function checkMixedLanguage(browser) {
  const fixture = read("bilingual-mixed-replay.json");
  const { responses, assessment, answer, source } = fixture;
  const stages = ["scope", "map", "assessment", "review", "tutor"];
  const languageHeaders = [];
  const ask = async (_prompt, data, schema) => {
    const fields = schema.properties;
    const stage = fields.status ? "scope" : fields.concepts ? "map" : fields.foundation ? "tutor" : fields.signal ? "assessment" : "review";
    assert.equal(stage, stages.shift());
    if (stage === "assessment") assert.equal(data.answer, answer);
    if (stage === "tutor") assert.equal(data.request, fixture.tutorQuestion);
    return structuredClone(responses[stage]);
  };
  await withWorkspace(browser, { ask }, async (page, root) => {
    page.on("request", request => {
      const language = request.headers()["x-ownit-learning-language"];
      if (language) languageHeaders.push(language);
    });
    const allow = async (includeMap = false) => {
      const dialog = page.locator("dialog:has([data-allow])");
      await dialog.getByText("本次请求的学习语言 · English", { exact: true }).waitFor();
      if (includeMap) await dialog.locator("[data-scope]").check();
      const element = await dialog.elementHandle();
      await dialog.locator("[data-allow]").click();
      await page.waitForFunction(node => !node.isConnected, element);
    };
    await page.goto(root + "/?import=1");
    await switchInterface(page, "zh-CN");
    await page.locator("#filename").fill("Fictional reservation fixture");
    await page.locator("#source").fill(source);
    await page.locator("#custom").fill(fixture.goal);
    await page.locator("#analyze").click();
    await allow(true);
    await page.getByRole("heading", { name: responses.map.concepts[0].title }).waitFor();
    await page.locator("#answer").fill(answer);
    await page.reload();
    assert.equal(await page.locator("#answer").inputValue(), answer);
    await page.locator("#judge").click();
    await allow();
    await allow();
    await page.locator(".feedback").getByText(assessment.rationale, { exact: true }).first().waitFor();
    const sessionPath = root + "/api/sessions/" + new URL(page.url()).searchParams.get("session");
    const saved = async () => (await page.request.get(sessionPath)).json();
    const assessed = await saved();
    const [attempt] = assessed.concepts[0].history;
    assert.equal(assessed.source, source);
    assert.equal(attempt.coached, false);
    assert.equal(attempt.answer, answer);
    assert.equal(attempt.quote, assessment.quote);
    assert.equal(attempt.basisQuote, assessment.basisQuote);
    assert.equal(attempt.signal, assessment.signal);
    assert.equal(attempt.review.grounded, true);
    await page.locator("#askTutor").click();
    await page.locator("#tutorQuestion").fill(fixture.tutorQuestion);
    await page.locator("#sendHelp").click();
    await allow();
    await page.getByText(responses.tutor.explanation, { exact: true }).waitFor();
    const withTutor = await saved();
    assert.equal(withTutor.concepts[0].coaching[0].sourceQuote, responses.tutor.sourceQuote);
    assert.deepEqual(withTutor.concepts[0].history, [attempt]);
  });
  assert.deepEqual(stages, []);
  assert.deepEqual(languageHeaders, ["en", "en", "en"]);
}

const dir = await mkdtemp(join(tmpdir(), "ownit-bilingual-"));
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  await checkHistory(browser, join(dir, "v1.8.1.sqlite"));
  await checkMixedLanguage(browser);
  console.log("PASS · V1.8.1 storage and verbatim history; saved Agentaus mixed-language map, assessment and tutor replay.");
} finally {
  await browser?.close();
  await rm(dir, { recursive: true, force: true });
}

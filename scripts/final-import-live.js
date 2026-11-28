// Paid, stage-by-stage browser verification on synthetic ordinary imports.
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { complete, configured } from "../src/agentaus.js";
import { buildServer } from "../src/server.js";

const [, , caseId, stage, inputPath, recoveryMode] = process.argv;
const cases = {
  code: { file: "rain-window.js", goal: "Change the outdoor scheduling rule and predict what happens at boundary cases." },
  memo: { file: "reading-room.txt", goal: "Make and defend the Saturday opening decision when a volunteer drops out." },
};
assert.ok(Object.hasOwn(cases, caseId) && ["map","coach","practice","fresh","independent","replan"].includes(stage));
assert.ok(configured(), "Configure Agentaus before running the paid experiment.");
const example = cases[caseId];
const input = inputPath ? JSON.parse(readFileSync(inputPath, "utf8"))[stage] ?? {} : {};
const run = process.env.OWNIT_EVAL_RUN ?? "initial";
assert.ok(["initial","repaired"].includes(run));
const dir = resolve(".local", "final-import-live", caseId + (run === "initial" ? "" : "-repaired"));
mkdirSync(dir, { recursive: true });
const reportPath = resolve(dir, "report.json");
const report = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, "utf8")) :
  { synthetic: true, ordinaryImport: true, file: example.file, stages: [], calls: [] };
const save = () => writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
const previousAttempts = report.stages.filter(s => s.stage === stage);
const savedResponse = report.calls.find(c => c.stage === stage && c.state === "returned");
if (recoveryMode) {
  assert.ok((stage === "coach" && recoveryMode === "--replay-returned") ||
    (stage === "fresh" && recoveryMode === "--retry-changed"));
  assert.equal(previousAttempts.length, 1);
  assert.equal(previousAttempts[0].state, "failed");
  assert.ok(savedResponse);
} else assert.ok(!previousAttempts.length && !savedResponse, "Inspect the paid stage before retrying.");
report.stages.push({ stage, state: "started", input, recoveryMode });
save();
const event = report.stages.at(-1);
const server = buildServer({ dbPath: resolve(dir, "session.sqlite"), ask: async (instructions, data, schema) => {
  if (recoveryMode === "--replay-returned") return savedResponse.result;
  const start = Date.now();
  const call = { stage, request: Object.keys(schema.properties), state: "dispatched" };
  report.calls.push(call);
  save();
  try {
    call.result = await complete(instructions, data, schema, receipt => {
      Object.assign(call, receipt, { milliseconds: Date.now() - start }); save();
    });
    call.state = "returned";
    save();
    return call.result;
  } catch (error) {
    call.state = "failed";
    call.error = error.message;
    save();
    throw error;
  }
}});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const root = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel:"chrome" });
  const page = await browser.newPage({viewport: {width: caseId === "memo" ? 390 : 1280, height: 900}});
  page.setDefaultTimeout(175_000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const sessionUrl = report.sessionId ? root + "/?session=" + report.sessionId + "&concept=" + (input.index ?? report.index ?? 0) : root + "/?import=1";
  await page.goto(sessionUrl);
  if (stage === "map") {
    await page.locator("#file").setInputFiles(resolve("experiments", "final-import", example.file));
    await page.getByRole("radio", { name: "Set my own goal" }).check();
    await page.locator("#custom").fill(example.goal);
    await page.locator("#analyze").click();
    await page.waitForURL(u => u.searchParams.has("session"));
    report.sessionId = new URL(page.url()).searchParams.get("session");
  } else {
    await page.locator(".study-content").waitFor();
    report.index = input.index ?? report.index ?? 0;
    if (stage === "coach") {
      await page.locator("#askTutor").click();
      await page.locator("#tutorQuestion").fill(input.text);
      const result = page.waitForResponse(r => r.url() === root + "/api/sessions/" + report.sessionId && r.request().method() === "POST");
      await page.locator("#sendHelp").click();
      const response = await result;
      assert.equal(response.status(), 200, await response.text());
      await page.locator(".tutor .worked").waitFor();
    } else if (stage === "practice" || stage === "independent") {
      await page.locator("#answer").fill(input.text);
      if (input.oracle) event.beforeJudgment = input.oracle;
      event.question = await page.locator("#current-question").innerText();
      await page.reload();
      assert.equal(await page.locator("#answer").inputValue(), input.text);
      assert.equal(await page.locator("#current-question").innerText(), event.question);
      event.draftResumed = true;
      const result = page.waitForResponse(r => r.url().endsWith("/answers") && r.request().method() === "POST");
      await page.locator("#judge").click();
      assert.equal((await result).status(), 200, "Answer request failed");
      await page.locator(".feedback").waitFor();
    } else if (stage === "fresh") {
      if (input.target) {
        await page.locator("#depth").click();
        await page.locator('[data-target="' + input.target + '"]').click();
        await page.locator("#dialog").waitFor({state:"hidden"});
      }
      const result = page.waitForResponse(r => r.url() === root + "/api/sessions/" + report.sessionId && r.request().method() === "POST");
      await page.locator("#fresh").click();
      const response = await result;
      assert.equal(response.status(), 200, await response.text());
      await page.locator(".verification").waitFor();
      const q = await page.locator("#current-question").innerText();
      await page.reload();
      assert.equal(await page.locator("#current-question").innerText(), q);
      event.freshResumed = true;
    } else {
      await page.locator("#changeGoal").click();
      await page.locator("#revisedGoal").fill(input.text);
      await page.locator("#saveGoal").click();
      await page.locator(".study-meta").filter({hasText:input.text}).waitFor();
    }
  }
  const session = await (await page.request.get(root + "/api/sessions/" + report.sessionId)).json();
  assert.equal(!!session.exercise, false);
  if (stage === "independent" || stage === "replan") {
    await page.locator("#summary").click();
    event.summary = await page.locator("#dialogBody").innerText();
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(errors, []);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path:resolve(dir, stage + ".png"),fullPage:true});
  event.state = "saved";
  event.session = session;
  console.log(JSON.stringify({caseId, stage, revision:session.revision, calls:report.calls.length, selected:report.index,
    teaching:session.concepts[report.index]?.coaching?.at(-1)?.explanation,
    map:session.concepts.map(n=>[n.title,n.plan.target,n.plan.treatment,n.question]), pending:session.concepts[report.index]?.nextTask,
    feedback:session.concepts[report.index]?.history.at(-1)?.rationale}));
} catch (error) {
  event.state = "failed";
  event.error = error.message;
  throw error;
} finally {
  save();
  await browser?.close();
  server.close();
}

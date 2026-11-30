import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";

const dir = mkdtempSync(join(tmpdir(), "ownit-zip-check-")),
  dbPath = join(dir, "isolated.sqlite");
const zip = process.argv[2] || join(dir, "project.zip");
if (!process.argv[2]) {
  execFileSync("git", ["archive", "--format=zip", "--output=" + zip, "HEAD"]);
}
let dispatched = 0;
const runtime = async (_instructions, data, schema, observe) => {
  dispatched++;
  if (schema.properties.paths)
    return {
      paths: data.catalog.slice(0, 2).map((r) => r.path),
      terms: ["project", "source"],
    };
  const src = data.excerpts[0];
  observe({ tokens: 12, model: "browser-fixture" });
  return {
    status: "answer",
    steps: [
      {
        explanation: "A scripted response exercises the source binding.",
        source: src.id,
      },
    ],
    gap: "",
    next: "",
  };
};
let server, browser;
async function start() {
  server = buildServer({ dbPath, ask: runtime });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
async function stop() {
  if (server?.listening) {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
}
try {
  let base = await start();
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1200, height: 850 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.locator(".zip-pick").first().waitFor();
  if (process.env.OWNIT_SCREEN_DIR)
    await page.screenshot({
      path: join(process.env.OWNIT_SCREEN_DIR, "home.png"),
    });
  await page.locator(".zip-pick input").setInputFiles(zip);
  await page.waitForURL(/library=/, { timeout: 90000 });
  const path = new URL(page.url()).search,
    digest = await page.locator(".zip-scope small").last().textContent();
  const importState = await page.evaluate(async () => {
    const id = new URLSearchParams(location.search).get("library");
    return fetch("/api/library/" + id).then((r) => r.json());
  });
  assert.ok(
    importState.coverage.parsed > 0 && importState.overview.cards.length >= 2,
  );
  const rejected = await page.evaluate(async () => {
    const id = new URLSearchParams(location.search).get("library");
    const statuses = [];
    for (const override of [{ engine: "device" }, { model: "unapproved" }, { endpoint: "https://example.invalid" }]) {
      const response = await fetch("/api/library/" + id + "/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-OwnIt-Preview": "1" },
        body: JSON.stringify({
          rev: 1, request: crypto.randomUUID(), question: "How does it start?",
          mode: "auto", ...override,
        }),
      });
      statuses.push(response.status);
    }
    return statuses;
  });
  assert.deepEqual(rejected, [400, 400, 400]);
  assert.equal(dispatched, 0);
  await page.locator("#zipQuestion").fill("How does the project start?");
  await page.locator("#zipQuick").click();
  await page.locator(".zip-turn").waitFor();
  assert.equal(dispatched, 0);
  await page.locator("[data-model=explain]").click();
  const preview = page.locator("dialog:has([data-allow])");
  await preview.waitFor();
  assert.match(await preview.locator("pre").textContent(), /excerpt/);
  assert.match(await preview.textContent(), /Learning language for this request · English/);
  await preview.locator("[data-cancel]").click();
  await page
    .locator("#zipFeedback")
    .filter({ hasText: /stopped/i })
    .waitFor();
  assert.equal(dispatched, 0);
  await page.locator("[data-model=explain]").click();
  await preview.locator("[data-allow]").click();
  await page
    .locator(".zip-turn blockquote")
    .filter({ has: page.locator("small") })
    .first()
    .waitFor();
  await page
    .getByText("A scripted response exercises the source binding.", {
      exact: true,
    })
    .waitFor();
  assert.equal(dispatched, 1);
  await page.getByText("Save my own explanation", { exact: true }).click();
  await page
    .locator("#zipNote")
    .fill("Automated browser observation, no human assessment.");
  await page.locator("#saveZipNote").click();
  await page
    .getByText(/Automated browser observation/)
    .waitFor({ state: "attached" });
  await stop();
  base = await start();
  await page.goto(base + "/" + path);
  await page
    .getByText("A scripted response exercises the source binding.", {
      exact: true,
    })
    .waitFor();
  await page.setViewportSize({ width: 320, height: 860 });
  await page.locator("#languagesMenu summary").click();
  await page
    .locator("#languageSettings [data-ownit-interface]")
    .selectOption("zh-CN");
  await page.locator("#languagesMenu summary").click();
  await page.getByText("项目第一课", { exact: true }).waitFor();
  if (process.env.OWNIT_SCREEN_DIR)
    await page.screenshot({
      path: join(process.env.OWNIT_SCREEN_DIR, "room-mobile.png"),
    });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.locator(".zip-pick input").setInputFiles(zip);
  await page.waitForFunction(
    () => !document.querySelector(".zip-pick input")?.disabled,
  );
  await page.goto(base);
  await page.locator(".zip-resume a").click();
  assert.equal(
    await page.locator(".zip-scope small").last().textContent(),
    digest,
  );
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      archiveBytes: readFileSync(zip).length,
      coverage: importState.coverage,
      manualSourceChoices: 0,
      paidCalls: 0,
      fixtureCalls: dispatched,
      restart: true,
      mobileWidth: 320,
    }),
  );
} finally {
  await browser?.close();
  await stop();
}

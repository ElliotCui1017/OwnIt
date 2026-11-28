import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { complete } from "../src/agentaus.js";
import { obj, str } from "../src/contracts.js";
import { buildServer } from "../src/server.js";
import { sample } from "../public/sample.js";

const dir = new URL(
  "../.local/live-browser-" + Date.now() + "/",
  import.meta.url,
);
await mkdir(dir, { recursive: true });
const report = {
  type: "REAL_API_AUTOMATED_BROWSER_SYNTHETIC_LEARNER",
  at: new Date().toISOString(),
  calls: [],
  steps: [],
  entry: process.argv.includes("--import") ? "import" : "guided",
  timing: {},
};
async function dispatch(instructions, data, schema) {
  const started = performance.now(),
    call = {};
  report.calls.push(call);
  try {
    const result = await complete(instructions, data, schema, (r) =>
      Object.assign(call, r),
    );
    await writeFile(
      new URL("synthetic-response-" + report.calls.length + ".json", dir),
      JSON.stringify(result, null, 2),
    );
    return result;
  } finally {
    call.elapsedMs = Math.round(performance.now() - started);
  }
}
const resumeIndex = process.argv.indexOf("--resume");
let resumed;
const dbPath = fileURLToPath(new URL("temporary.sqlite", dir));
if (resumeIndex !== -1) {
  const filename = resolve(process.argv[resumeIndex + 1]);
  resumed = JSON.parse(await readFile(filename, "utf8"));
  if (
    resumed.type !== report.type ||
    resumed.session?.source !== sample.source ||
    resumed.session.concepts[resumed.index]?.history.length !== 1
  ) {
    throw Error(
      "Only a bundled public-case checkpoint with one saved answer can resume.",
    );
  }
  report.transferAnswer = resumed.transferAnswer;
  if (
    typeof report.transferAnswer !== "string" ||
    !report.transferAnswer.trim()
  )
    throw Error("No saved synthetic transfer answer.");
  report.entry = resumed.entry;
  report.timing = resumed.timing;
  report.priorCalls = resumed.calls;
  report.resumed = true;
  report.session = resumed.session;
  const db = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE sessions (id TEXT PRIMARY KEY, data TEXT NOT NULL)");
  db.prepare("INSERT INTO sessions VALUES (?,?)").run(
    resumed.session.id,
    JSON.stringify(resumed.session),
  );
  db.close();
}
const server = buildServer({ ask: dispatch, dbPath });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const url = "http://127.0.0.1:" + server.address().port;
let browser;
async function checkpoint(step) {
  report.steps.push(step);
  await writeFile(
    new URL("case.json", dir),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(step, dir.pathname);
}
try {
  browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: "chrome" },
  );
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(220000);
  async function clickFor(button, path) {
    const response = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" && new URL(r.url()).pathname === path,
      { timeout: 220000 },
    );
    await button.click();
    const r = await response;
    const s = await r.json();
    if (!r.ok()) throw Error(s.error);
    report.session = s;
    return s;
  }
  let s;
  if (resumed) {
    s = resumed.session;
    report.index = resumed.index;
    await page.goto(url + "/?session=" + s.id + "&concept=" + resumed.index);
    await page.getByText("Evidence history (1)").waitFor();
    await checkpoint(
      "Restored a prior checked answer and re-used the saved synthetic transfer answer",
    );
  } else {
    await page.goto(url);
    if ((await page.locator("#source").inputValue()) !== sample.source)
      throw Error("Unexpected artifact. Stopped before dispatch.");
    if (report.entry === "import")
      await page
        .locator("#filename")
        .fill("quote-cache.js (synthetic case)");
    const opened = performance.now();
    s = await clickFor(
      page.locator(report.entry === "guided" ? "#quickStart" : "#analyze"),
      "/api/sessions",
    );
    await page.locator("#answer").waitFor();
    report.timing.questionReadyMs = Math.round(performance.now() - opened);
    report.timing.callsBeforeQuestion = report.calls.length;
    const path = "/api/sessions/" + s.id;
    await checkpoint("Imported public artifact and generated debt plan");
    const index = Math.max(
      0,
      s.concepts.findIndex((n) =>
        n.sourceQuote.includes("now < entry.expiresAt"),
      ),
    );
    report.index = index;
    if (report.entry === "import")
      await page.locator("button.node").nth(index).click();
    const first = s.concepts[index].sourceQuote.includes(
      "now < entry.expiresAt",
    )
      ? "An existing entry is always reused. The time comparison cannot change that decision."
      : "I do not know how to trace this decision yet.";
    await page.locator("#answer").fill(first);
    if (await page.locator("#prediction").count()) await page.locator("#prediction").selectOption("reuse");
    const submitted = performance.now();
    s = await clickFor(page.locator("#judge"), path + "/answers");
    await page.locator(".feedback").waitFor();
    report.timing.firstFeedbackMs = Math.round(performance.now() - submitted);
    report.timing.systemToFirstInsightMs =
      report.timing.questionReadyMs + report.timing.firstFeedbackMs;
    await checkpoint("Submitted initial reasoning and inspected lesson");
  }
  const path = "/api/sessions/" + s.id;
  const index = report.index;
  const other = index === 0 ? 1 : 0;
  await page.locator("#transfer").click();
  if (await page.locator("#prediction").count()) {
    await page.locator("#prediction").selectOption("reuse");
    report.transferAnswer = "The reader can still use it on the deadline because the updated comparison includes equality.";
    await checkpoint("Prepared authored synthetic transfer answer");
  } else if (!resumed) {
    const previous = s.concepts[index].history.at(-1);
    const solved = await dispatch(
      "Independently solve this changed task as an automated synthetic participant. Provide the concrete result and concise reasoning. Use the situation's stated facts.",
      {
        artifact: sample.source,
        context: previous.transferContext,
        question: previous.transferQuestion,
      },
      obj({ answer: str }),
    );
    report.transferAnswer = solved.answer;
    await checkpoint("Prepared public synthetic transfer answer");
  }
  await page.locator("#answer").fill(report.transferAnswer);
  s = await clickFor(page.locator("#judge"), path + "/answers");
  await page.getByText("Evidence history (2)").waitFor();
  await page.locator("button.node").nth(other).click();
  await page.locator("#adjust").click();
  await page.locator("#treatment").selectOption("defer");
  await page
    .locator("#reason")
    .fill(
      "For this maintenance walkthrough I will inspect the cache decision first.",
    );
  s = await clickFor(page.locator("#savePolicy"), path);
  await page.locator("button.node").nth(index).click();
  await page.reload();
  await page.getByText("Evidence history (2)").waitFor();
  await page.screenshot({
    path: fileURLToPath(new URL("case.png", dir)),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("Mobile overflow.");
  const history = s.concepts[index].history;
  report.passed =
    history.length === 2 &&
    history[0].state !== "demonstrated" &&
    history[1].state === "demonstrated" &&
    history[1].review?.quality === "sound" &&
    (report.entry !== "guided" || report.timing.callsBeforeQuestion === 0) &&
    !!s.concepts[other].override;
  await checkpoint(
    "Transfer checked, saved session reopened and mobile width checked",
  );
  if (!report.passed) process.exitCode = 1;
} catch (e) {
  report.error = e.message;
  await checkpoint("Incomplete");
  process.exitCode = 1;
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}

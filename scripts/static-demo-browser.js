import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const file = process.argv[2] ? pathToFileURL(process.argv[2]) : new URL("../docs/try/index.html", import.meta.url);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({ offline: true, viewport: { width: 320, height: 800 } });
  const page = await context.newPage();
  const errors = [], connections = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => { if (/^https?:/.test(request.url())) connections.push(request.url()); });
  const fit = async () => {
    const view = await page.evaluate(() => ({
      viewport: innerWidth,
      content: document.documentElement.scrollWidth,
      step: document.querySelector("[aria-current=step]")?.textContent,
    }));
    assert.ok(view.content <= view.viewport, `${view.step}: ${view.content}px content at ${view.viewport}px viewport`);
  };
  const click = name => page.getByRole("button", { name, exact: true }).click();
  const read = async pattern => assert.match(await page.locator("#result").innerText(), pattern);

  await page.goto(file.href);
  await fit();
  await click("Check the booking sheet");
  await read(/Learn the booking limit/);
  await click("Decide which workshop to run");
  await read(/Learn the trade-off/);
  await click("Try the workshop decision");
  await page.getByText("Open a worked example", { exact: true }).click();
  await click("Clay, because $80 after setup exceeds Print’s $72");
  await read(/used in-demo help/);
  assert.ok(await page.locator("[data-practice]").first().isDisabled());
  await fit();

  await click("Try the changed room");
  await page.getByText("Read the recorded changed-room attempt", { exact: true }).click();
  await click("Print, because serving 18 buyers leaves $120 versus Clay’s $80");
  await read(/Correct practice with help/);
  await fit();
  await click("Try a fresh case");
  await click("Clay, because Print can sell only 11 seats and leaves $64 versus $80");
  await read(/You can stop for this demo goal/);
  await fit();

  await click("See what carries forward");
  await read(/Only the changed retry decision/);
  await click("Set aside the source answer");
  await read(/Reused support withdrawn/);
  await page.getByText("Original answer remains available", { exact: true }).click();
  assert.match(await page.getByText(/A signed twice but contributes/).innerText(), /Release the batch/);
  await fit();
  await click("Restore the source answer");
  await read(/Only the changed retry decision/);
  await page.locator("[data-ownit-interface]").selectOption("zh-CN");
  await page.getByRole("heading", { name: "哪些内容需要重新理解？" }).waitFor();
  await read(/只需重新验证变动后的重试决定/);
  await fit();
  await click("遇到困难时");
  await read(/这里仍按原教室的容量计算/);
  assert.match(await page.locator("[data-assistance] blockquote").first().textContent(), /\bsetup\b/i);
  await fit();
  await click("应对变化与停止");
  await read(/本演示的目标已达到/);
  await fit();
  await click("回看证据");
  await page.locator("[data-ownit-interface]").selectOption("en");
  await read(/Only the changed retry decision/);
  const [download] = await Promise.all([page.waitForEvent("download"), click("Download feedback prompts")]);
  assert.equal(download.suggestedFilename(), "OwnIt-feedback.txt");
  assert.match(await readFile(await download.path(), "utf8"), /Did it save you from repeating any work/);
  assert.deepEqual(errors, []);
  assert.deepEqual(connections, []);
  await page.reload();
  assert.equal(await page.locator("[aria-current=step]").textContent(), "Choose a goal");
  await page.setViewportSize({ width: 1280, height: 960 });
  await fit();
  if (process.argv[3]) await page.screenshot({ path: process.argv[3], fullPage: true });
  await context.close();

  const hosted = await browser.newPage();
  const url = "https://example.github.io/ownit/";
  const requests = [];
  hosted.on("request", request => requests.push(request.url()));
  await hosted.route("**/*", route => route.request().url() === url
    ? route.fulfill({ path: fileURLToPath(file), contentType: "text/html" })
    : route.abort());
  await hosted.goto(url);
  await hosted.getByRole("button", { name: "Revisit the evidence" }).click();
  assert.equal(await hosted.getByRole("link", { name: "Open the source repository" }).getAttribute("href"),
    "https://github.com/example/ownit");
  assert.deepEqual(requests, [url]);
  console.log("PASS · offline file, preset and assisted attempts, stopping, revision recourse, download, 320px layout and mocked Pages subpath.");
} finally {
  await browser.close();
}

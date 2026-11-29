import { strict as assert } from "node:assert";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";
import { fixtureAsk, sample } from "../tests/fixtures.js";

const server = buildServer({ offlineReplay:true,ask: fixtureAsk });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const dir = new URL("../.local/screens/", import.meta.url);
const errors = [];
let browser;
try {
  await mkdir(dir, { recursive: true });
  browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: "chrome" },
  );
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:" + server.address().port + "/?trial=1");
  await page.getByText("Bring your work", { exact: true }).waitFor();
  await page.screenshot({
    path: fileURLToPath(new URL("import-desktop.png", dir)),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Field guide" }).click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#file").setInputFiles({
    name: "shipping-test.js",
    mimeType: "text/plain",
    buffer: Buffer.from(sample.source),
  });
  await page.waitForFunction(() => document.querySelector("#filename").value === "shipping-test.js");
  assert.equal(
    await page.locator("#filename").inputValue(),
    "shipping-test.js",
  );

  await page
    .getByLabel("Your learning goal")
    .fill("Explain the cache expiry boundary");
  await page.getByRole("button", { name: "Find my learning priorities" }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "confirm sharing" })
    .waitFor();
  await page.locator("#shareTrial").check();
  await page.getByRole("button", { name: "Find my learning priorities" }).click();
  await page.getByRole("heading", { name: "Your decisions" }).waitFor();
  await page
    .locator("button.node")
    .filter({ hasText: "Expiry boundary" })
    .click();
  await page.getByLabel("Your reasoning").fill("It is fresh at equality.");
  await page.reload();
  await page
    .locator("button.node.selected")
    .filter({ hasText: "Expiry boundary" })
    .waitFor();
  assert.equal(
    await page.getByLabel("Your reasoning").inputValue(),
    "It is fresh at equality.",
  );
  await page.route(
    "**/answers",
    (route) =>
      route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ error: "Temporary assessment failure." }),
      }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "Assess my answer" }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Temporary assessment failure." })
    .waitFor();
  assert.equal(
    await page.getByLabel("Your reasoning").inputValue(),
    "It is fresh at equality.",
  );
  await page.getByRole("button", { name: "Assess my answer" }).click();
  await page.getByRole("heading", { name: "Targeted lesson" }).waitFor();
  await page.getByRole("button", { name: "Try a new situation" }).click();
  await page
    .getByLabel("Your reasoning")
    .fill("Entry is refused because 30 is not less than 30.");
  await page.getByRole("button", { name: "Assess my answer" }).click();
  await page.getByText("Evidence history (2)").waitFor();
  await page.locator(".feedback [data-dispute]").click();
  await page.locator("#reviewReason").fill("Synthetic check of the local review control.");
  await page.locator("#flagCheck").click();
  await page.locator("button.node.selected .state").filter({ hasText: "Misconception" }).waitFor();
  await page.reload();
  await page.locator(".feedback [data-dispute]").click();
  assert.match(await page.locator("#reviewReason").inputValue(), /Synthetic check/);
  await page.locator("#restoreCheck").click();
  await page.locator("button.node.selected .state").filter({ hasText: "Transfer supported" }).waitFor();
  await page.locator("#debrief").click();
  await page
    .locator("#feelChange")
    .fill("I traced the comparison rather than assuming the old result.");
  await page.locator("#feelJudgment").fill("None");
  await page
    .locator("#feelFriction")
    .fill("I needed to re-read the revised condition.");
  await page.locator("#saveDebrief").click();
  await page.getByRole("button", { name: "Review debrief" }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Review debrief" }).click();
  assert.match(await page.locator("#feelChange").inputValue(), /traced/);
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: fileURLToPath(new URL("evidence-desktop.png", dir)),
    fullPage: true,
  });
  await page.reload();
  await page.getByText("Evidence history (2)").waitFor();
  await page.getByText("See decision dependencies").click();
  await page
    .getByRole("button", { name: "Inspect concept 1: Per-zone lookup" })
    .press("Enter");
  await page
    .getByRole("heading", { name: "Per-zone lookup", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page.getByRole("button", { name: /shipping-test.js/ }).click();
  await page
    .locator("button.node")
    .filter({ hasText: "Expiry boundary" })
    .click();
  await page.getByText("Evidence history (2)").click();
  assert.equal(await page.locator("article.evidence").count(), 2);
  await page.getByText("Priority and delegation", { exact:true }).click();
  await page.locator("#adjust").click();
  await page.locator("#treatment").selectOption("delegate");
  await page
    .locator("#reason")
    .fill("Another maintainer checks the expiry tests.");
  await page.locator("#savePolicy").click();
  await page.getByText("Priority and delegation", { exact:true }).click();
  await page
    .locator(".debt-panel h3")
    .filter({ hasText: "Reasonably delegatable" })
    .waitFor();
  await page.locator("#changeGoal").click();
  await page
    .locator("#revisedGoal")
    .fill("Prepare to explain closure behavior");
  await page.locator("#saveGoal").click();
  await page
    .locator(".study-meta")
    .filter({ hasText: "Prepare to explain" })
    .waitFor();
  await page.getByText("Evidence history (2)").waitFor();
  await page.locator(".session-options > summary").click();
  await page.locator("#trialNotes").click();
  await page
    .locator("#reflection")
    .fill("Automated fixture: the boundary was the difficult step.");
  await page.locator("#saveNotes").click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.reload();
  await page.locator(".session-options > summary").click();
  await page.locator("#trialNotes").click();
  assert.match(
    await page.locator("#reflection").inputValue(),
    /Automated fixture/,
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Delete local session" }).click();
  await page.getByRole("button", { name: "Keep session" }).click();
  await page.getByRole("button", { name: "Delete local session" }).click();
  await page
    .getByRole("button", { name: "Delete session", exact: true })
    .click();
  await page.getByRole("heading", { name: "What do you need to decide?" }).waitFor();
  await page.locator("#startExcerpt").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: fileURLToPath(new URL("import-mobile.png", dir)),
    fullPage: true,
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page
    .getByText("Analyze an artifact to save your first session on this device.")
    .waitFor();
  await page.keyboard.press("Escape");
  const writes = [];
  page.on("request", (r) => {
    if (r.method() === "POST") writes.push(r.url());
  });
  await page.getByRole("button",{name:"Field guide"}).click();
  await page.getByRole("link", { name: "Recorded cache case" }).click();
  await page
    .getByRole("heading", { name: "Who owns the cache decision?" })
    .waitFor();
  await page.getByRole("button", { name: "First answer", exact: true }).click();
  await page
    .getByRole("heading", { name: "Prediction needs revision" })
    .waitFor();
  await page
    .getByRole("button", { name: "Transfer check", exact: true })
    .click();
  await page.getByRole("heading", { name: "Reasoned application" }).waitFor();
  await page.getByRole("button", { name: "Disputed answer" }).click();
  await page.getByRole("heading", { name: "When the checks disagree" }).waitFor();
  assert.match(await page.locator(".case-content").innerText(), /Prior evidence stays in force/);
  assert.equal(writes.length, 0);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByRole("link", { name: "Learn OwnIt with OwnIt" }).click();
  await page.getByText("Earlier guided exercise · assessment and storage").click();
  await page.getByRole("button", { name: "Open the OwnIt exercise" }).click();
  await page.getByRole("heading", { name: "Which evidence is in force?" }).waitFor();
  await page.locator("#prediction").selectOption("latest");
  await page.getByLabel("Your reasoning").fill("The latest record is always used.");
  await page.getByRole("button", { name: "Assess my answer" }).click();
  await page.getByText("Prediction differs from the checked result").first().waitFor();
  await page.getByRole("button", { name: "Try a new situation" }).click();
  await page.locator("#prediction").selectOption("latest");
  await page.getByLabel("Your reasoning").fill("The restored record is eligible and newer.");
  await page.reload();
  assert.equal(await page.locator("#prediction").inputValue(), "latest");
  assert.equal(await page.getByLabel("Your reasoning").inputValue(), "The restored record is eligible and newer.");
  await page.getByRole("button", { name: "Assess my answer" }).click();
  await page.getByText("Prediction matches the checked result").first().waitFor();
  await page.getByRole("button", { name: "Record observations" }).click();
  await page.getByRole("heading", { name: "Finish your personal trial" }).waitFor();
  await page.keyboard.press("Escape");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.getByRole("link",{name:"Start another question"}).click();
  await page.locator("#startExcerpt").click();
  await page.locator("#quickStart").click();
  await page.getByLabel("Your reasoning").waitFor();
  await page
    .getByText("Does the original code reuse that quote", { exact: false })
    .waitFor();
  console.log(
    "PASS · automated Chromium / simulated Agentaus · import, custom goal, study, transfer, resume, deletion, mobile layout",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}

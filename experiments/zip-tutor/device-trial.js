import { once } from "node:events";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { chromium } from "playwright-core";
import { buildServer } from "../../src/server.js";
import { localTutor } from "../../src/local-tutor.js";
const [zip, engine, out] = process.argv.slice(2),
  sha = createHash("sha256").update(readFileSync(zip)).digest("hex");
const cases = {
  a3011b03622c89dd15dd8880d23eeb66a7cfee0a5e3ada7d4a4a37e19e0365b9: [
    "我把一段三行文字统一向右挪两格，中间那行是空的。默认情况下，空行也会多出两个空格吗？",
    "那想让空行也一起缩进，该怎么改？",
  ],
  "537412a06529532ef6ff079a6a39a4cd49c0f2836890c74672a226a492f99352": [
    "我传入一千个字节，默认会把它显示成一千字节还是一个千字节？换成按 1024 计算会怎样？",
    "那如果正好是一千零二十四个字节呢？",
  ],
  "5b0d06894e6b9bdbcd129d729bd2ec1d47335cc7bcceaa513c6aaa78084329e7": [
    "我电脑上已经设置了一个值，打开项目时会被配置文件里的值覆盖吗？",
    "那如果我想优先用文件里的值，应该改什么？",
  ],
  "9138600c2bf9e2eee9906d0e391988f6ab1615322c3a0530324bfceca5c3b693": [
    "我同时交给它十件事，只允许同时做两件。为什么第三件不会马上开始？做完一件后怎么办？",
    "那正在做的有几件，它在哪儿记？",
  ],
  a0ed1048985f015557f45e2963f40e0e2b1b5c12677a737fe3efe1b95f86221e: [
    "Why can an early preview be left out even if the numbers look inside the range?",
    "我有一串版本号，只想挑一个符合条件的最新版。它需要把整个列表排好序吗？",
  ],
  "25702360dab0bfaad65870d8ac936de8c3eb8c8d0a5ec2631a7bbe4125ce1a78": [
    "如果网站一直说地址搬了，让我去另一个地址，程序靠什么停下来？",
    "那如果地址只改了一次呢？",
  ],
};
assert.ok(cases[sha]);
const device = localTutor(engine);
assert.ok(device);
const server = buildServer({
  device,
  ask: () => assert.fail("No external inference in device trial"),
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1100, height: 850 },
  });
  const origin = "http://127.0.0.1:" + server.address().port,
    requests = [];
  await page.route("**/*", (route) => {
    assert.equal(new URL(route.request().url()).origin, origin);
    return route.continue();
  });
  await page.goto(origin);
  await page.locator("[data-archive]").setInputFiles(zip);
  await page.waitForURL(/library=/, { timeout: 90000 });
  const path =
    "/api/library/" + new URL(page.url()).searchParams.get("library");
  const project = await fetch(origin + path).then((r) => r.json());
  const result = {
    archive: sha,
    coverage: project.coverage,
    overview: project.overview.cards.map((r) => r.path),
    questions: requests,
  };
  for (const [index, q] of cases[sha].entries()) {
    await page.locator("#languagesMenu summary").click();
    await page
      .locator("#languageSettings [data-ownit-learning]")
      .selectOption(/[\u3400-\u9fff]/.test(q) ? "zh-CN" : "en");
    await page.locator("#languagesMenu summary").click();
    await page
      .locator("#zipLevel")
      .selectOption(index ? "maintainer" : "beginner");
    await page.locator("#zipQuestion").fill(q);
    const at = Date.now();
    const sent = page.waitForResponse((r) => r.url().endsWith("/ask"), {
      timeout: 360000,
    });
    await page.locator(".zip-question button[type=submit]").click();
    const response = await sent;
    const turn = await response.json();
    const room = await fetch(origin + path).then((r) => r.json()),
      saved = room.turns.at(-1);
    requests.push({
      q,
      elapsedMs: Date.now() - at,
      error: turn.error,
      sources: saved?.refs.map((r) => [r.path, r.start, r.end]),
      steps: turn.steps,
      gap: turn.gap,
      usage: turn.usage,
    });
    writeFileSync(out, JSON.stringify(result, null, 2));
    await page.locator(".zip-question button[type=submit]:enabled").waitFor();
  }
  console.log(JSON.stringify(requests));
} finally {
  await browser?.close();
  server.close();
  server.closeAllConnections();
}

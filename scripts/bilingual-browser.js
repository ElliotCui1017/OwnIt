import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { AppError } from "../src/agentaus.js";
import { buildServer } from "../src/server.js";
import { chineseLearningUnavailable } from "../public/languages.js";

const read = file => JSON.parse(readFileSync(new URL("../experiments/" + file, import.meta.url), "utf8"));
const [fixture] = read("basis17/cases.json");
const receipts = read("basis17/receipts.json").calls;
const replies = stage => receipts.filter(call => call.stage === stage).map(call => structuredClone(call.response));
const mapping = replies("kiln map");
mapping[0].finding = "两份材料提供了展出的规则和实际的瓷砖数量。";
mapping[1].concepts[0].title = "判断烧制记录是否符合展出标准";
mapping[1].concepts[0].why = "您负责判断这项试验是否符合展出条件。";
const guide = replies("kiln tutor");
const englishGuide = structuredClone(guide[0]);
guide[0].foundation = "理解最低数量";
guide[0].explanation = "只要达到规定的最低数量，就通过这一项检查。";
guide[0].example = "若需要至少三个苹果，三个就够，两个则不够。";
const assessment = replies("kiln answer");
const englishAssessment = structuredClone(assessment);
const answer = "C 可以展出。完整的两块砖已达到门槛。";
assessment[0].quote = "完整的两块砖已达到门槛。";
assessment[0].lesson = "判断展出资格时先核对完整瓷砖的数量，再把实际数量与最低门槛比较。";
assessment[0].rationale = "回答指出了数量达到条件，所以可以展出。";
assessment[1].answerSpan = 2;
englishAssessment[0].quote = assessment[0].quote;
englishAssessment[1].answerSpan = 2;
const unavailable = () => new AppError(502, chineseLearningUnavailable);
const queue = [...mapping, unavailable(), englishGuide, ...guide, assessment[0], unavailable(), ...englishAssessment];
const dispatched = [];
const server = buildServer({ ask: async (_instruction, data) => {
  dispatched.push(data);
  assert.ok(queue.length, "Unexpected model request");
  const reply = queue.shift();
  if (reply instanceof Error) throw reply;
  return reply;
}});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const root = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 320, height: 850 } });
  const errors = [], languages = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    const language = request.headers()["x-ownit-learning-language"];
    if (language) languages.push(language);
  });
  const openMenu = async () => {
    const menu = page.locator("#languagesMenu");
    if (!await menu.evaluate(node => node.open)) await menu.locator("summary").click();
    return menu;
  };
  const setInterface = async locale => {
    const menu = await openMenu();
    await menu.locator("[data-ownit-interface]").selectOption(locale);
    await menu.locator("summary").click();
    await page.waitForFunction(value => document.documentElement.lang === value, locale);
  };
  const setLearning = async locale => {
    const menu = await openMenu();
    await menu.locator("[data-ownit-learning]").selectOption(locale);
    await menu.locator("summary").click();
  };
  const preview = () => page.locator("dialog:has([data-allow])");
  async function allow(scope = false) {
    const dialog = preview();
    await dialog.waitFor();
    if (scope) await dialog.locator("[data-scope]").check();
    const element = await dialog.elementHandle();
    await dialog.locator("[data-allow]").click();
    await page.waitForFunction(node => !node.isConnected, element);
  }
  const reflow = async stage => {
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(width <= 320, stage + " overflowed: " + width);
  };

  await page.goto(root);
  const firstGoal = "解释这项试验能否展出。";
  await page.locator("#startQuestion").fill(firstGoal);
  await page.locator("#startExcerpt").click();
  await page.getByRole("heading", { name: "Bring your work" }).waitFor();
  await page.locator("#filename").fill(fixture.name);
  await page.locator("#source").fill(fixture.source);
  assert.equal(await page.locator("#custom").inputValue(), firstGoal);
  await setInterface("zh-CN");
  await page.getByRole("heading", { name: "导入您的成果" }).waitFor();
  await reflow("Chinese import");
  await page.locator("#materialEditor summary").click();
  await page.locator("[data-add]").click();
  await page.getByLabel("材料名称", { exact: true }).fill(fixture.related[0].label);
  await page.getByLabel("相关摘录", { exact: true }).fill(fixture.related[0].text);
  await page.reload();
  assert.equal(await page.locator("#source").inputValue(), fixture.source);
  assert.equal(await page.locator("#custom").inputValue(), "解释这项试验能否展出。");

  await page.locator("#analyze").click();
  await preview().getByText("本次请求的学习语言 · English", { exact: true }).waitFor();
  await preview().locator("[data-cancel]").click();
  await preview().waitFor({ state: "detached" });
  assert.equal(dispatched.length, 0);
  assert.equal(await page.locator("#source").inputValue(), fixture.source);
  await setLearning("zh-CN");
  await page.locator("#analyze").click();
  await preview().getByRole("heading", { name: "将这些材料发送给 Agentaus？" }).waitFor();
  await preview().getByText("中文学习仍在实验阶段。如果本次请求失败，OwnIt 会保留您的内容。您可以选择英文后重新预览。", { exact: true }).waitFor();
  const originalPreview = await preview().locator("pre").textContent();
  await preview().locator("[data-ownit-interface]").selectOption("en");
  await preview().getByRole("heading", { name: "Send this material to Agentaus?" }).waitFor();
  assert.equal(await preview().locator("pre").textContent(), originalPreview);
  assert.deepEqual(languages, ["en", "zh-CN"]);
  assert.equal(dispatched.length, 0);
  await allow(true);
  await page.getByRole("heading", { name: mapping[1].concepts[0].title }).waitFor();
  assert.equal(dispatched.length, 2);
  await setLearning("zh-CN");
  await page.getByText("在这里您会怎么决定？为什么？", { exact: true }).waitFor();

  const draft = "先把这段草稿留在当前决定。";
  await page.locator("#answer").fill(draft);
  await setInterface("zh-CN");
  await page.getByRole("link", {name:"先学到这里"}).click();
  await page.locator("main a.primary").click();
  assert.equal(await page.locator("#answer").inputValue(), draft);
  await page.locator("#askTutor").click();
  await page.locator("#tutorQuestion").fill("我只看到了现象。");
  await page.getByRole("button",{name:"分清规则、现象和缺少的依据"}).click();
  const composed = await page.locator("#tutorQuestion").inputValue();
  assert.ok(composed.startsWith("我只看到了现象。"));
  assert.match(composed,/规则/);
  await page.keyboard.press("Escape");
  assert.equal(dispatched.length,2);
  await page.getByRole("button", { name: "帮我理解", exact: true }).waitFor();
  await page.getByText("成果摘要", { exact: true }).click();
  await page.getByText("为您的目标梳理关键决定时使用的材料", { exact: true }).waitFor();
  await page.locator(".artifact-summary li").getByText(fixture.related[0].label, { exact: true }).waitFor();
  assert.equal(await page.locator("#answer").inputValue(), draft);
  await page.reload();
  assert.equal(await page.locator("#answer").inputValue(), draft);
  await reflow("Chinese session");
  await page.locator("#askTutor").click();
  const question = page.locator("#tutorQuestion");
  await question.fill("minimum quantity");
  await page.getByRole("button", { name: "读懂术语或句子" }).click();
  const tutorDraft = "请用容易懂的话解释下面的术语或句子，并指出它在原文哪里影响判断：\nminimum quantity";
  assert.equal(await question.inputValue(), tutorDraft);
  assert.equal(dispatched.length, 2);
  await page.locator("#sendHelp").click();
  await allow();
  const recovery = page.locator(".language-recovery");
  await recovery.getByText("您可以选用英文，沿用当前草稿。重试时，请先核对新的分享预览，再决定是否发送。", { exact: true }).waitFor();
  assert.equal(await question.inputValue(), tutorDraft);
  assert.equal(await page.locator("#answer").inputValue(), draft);
  await recovery.locator("[data-ownit-learning]").selectOption("en");
  assert.deepEqual(languages, ["en", "zh-CN", "zh-CN"]);
  assert.equal(dispatched.length, 3);
  await page.locator("#sendHelp").click();
  await allow();
  await page.getByText(englishGuide.explanation, { exact: true }).waitFor();
  await page.getByRole("button", { name: "继续提问", exact: true }).waitFor();
  await setLearning("zh-CN");
  await page.locator("#askTutor").click();
  await page.locator("#tutorQuestion").fill("最低数量是什么意思？");
  await page.locator("#sendHelp").click();
  await allow();
  await page.getByText(guide[0].explanation, { exact: true }).waitFor();
  await page.locator("#answer").fill(answer);
  const sessionPath = root + "/api/sessions/" + new URL(page.url()).searchParams.get("session");
  const readSession = async () => (await page.request.get(sessionPath)).json();
  const before = await readSession();
  await page.locator("#judge").click();
  await allow();
  await allow();
  await recovery.waitFor();
  assert.deepEqual(await readSession(), before);
  assert.equal(await page.locator("#answer").inputValue(), answer);
  await recovery.locator("[data-ownit-learning]").selectOption("en");
  assert.equal(dispatched.length, 7);
  await page.locator("#judge").click();
  await preview().getByText("本次请求的学习语言 · English", { exact: true }).waitFor();
  assert.equal(dispatched.length, 7);
  await allow();
  await allow();
  await page.locator(".feedback").getByText(englishAssessment[0].rationale, { exact: true }).first().waitFor();
  assert.equal(dispatched.at(-1).answerSegments[1].text, assessment[0].quote);
  assert.equal(dispatched.at(-2).answer, answer);
  await page.locator("#summary").click();
  await page.getByRole("heading", { name: "我的学习小结", exact: true }).waitFor();
  await page.locator("#closeDialog").click();
  const saved = await readSession();
  assert.equal(saved.concepts[0].history[0].answer, answer);
  assert.equal(saved.concepts[0].history[0].basisQuote, mapping[1].concepts[0].basis.rules[0].quote);
  await setInterface("en");
  assert.equal(await page.locator(".feedback blockquote").first().textContent(), "“" + assessment[0].quote + "”");
  assert.equal(queue.length, 0);
  await setInterface("zh-CN");
  for (const [query, heading] of [
    ["demo", "一间教室，两场工作坊"],
    ["workshop", "一间教室，两场工作坊"],
    ["example", "谁需要理解缓存的决定？"],
    ["transfer", "从分配外勤物资到安排排练"],
    ["changes", "这名学习者实际证明了什么？"],
    ["return", "继续学习您的成果"],
    ["self", "用 OwnIt 学习 OwnIt"],
  ]) {
    await page.goto(root + "/?" + query + "=1");
    await page.getByRole("heading", { name: heading, exact: true, level: 1 }).waitFor();
    await reflow(query);
    if (query === "return") await page.getByRole("link", { name: "添加新版本", exact: true }).waitFor();
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  const sourcePath = page.url();
  await setInterface("en");
  await page.getByRole("heading", { name: "Learn OwnIt with OwnIt", exact: true, level: 1 }).waitFor();
  assert.equal(page.url(), sourcePath);
  assert.deepEqual(languages, ["en", "zh-CN", "zh-CN", "en", "zh-CN", "zh-CN", "en"]);
  assert.deepEqual(errors, []);
  console.log("PASS · bilingual Chrome routes, sharing, learning-language recovery, original evidence, drafts and reload.");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

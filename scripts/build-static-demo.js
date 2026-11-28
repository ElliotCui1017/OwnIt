import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { compare, interpret } from "../src/continuity.js";
import { briefView } from "../public/workshop-brief.js";

const root = new URL("../", import.meta.url);
const file = name => new URL(name, root);
const text = name => readFileSync(file(name), "utf8").replaceAll("\r\n", "\n");
const json = name => JSON.parse(text(name));
const escape = value => String(value).replace(/[&<>]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[character]);
const label = message => '<span data-i18n="' + escape(message).replaceAll('"', "&quot;") + '">' + escape(message) + "</span>";
const assessment = json("experiments/v11-workshop.json").session;
const coaching = json("experiments/v11-coaching.json").session.concepts[0].coaching;
const [first, transfer] = assessment.concepts[0].history;
const { learned, revised, calls } = json("experiments/continuity/journey.json");
const saved = calls.find(call => call.operation === "full-diff" && call.status === "returned").response;
const report = await compare(learned, revised, "version", () => saved);
const before = interpret(report, learned, revised);
const disputed = structuredClone(learned);
disputed.concepts[0].history[0].dispute = { reason: "Preset demonstration" };
const after = interpret(report, disputed, revised);
assert.deepEqual(before.decisions.map(row => row.action), ["carry", "recheck"]);
assert.deepEqual(after.decisions.map(row => row.action), ["study", "recheck"]);
const data = {
  brief: briefView(assessment.source, escape, label),
  tutor: coaching[0].example,
  firstAnswer: first.answer,
  transferAnswer: transfer.answer,
  transferReview: transfer.rationale,
  revision: before.decisions.map(({ action, newQuote, oldQuote, oldAnswer }) => ({ action, newQuote, oldQuote, oldAnswer })),
  suspendedAction: after.decisions[0].action,
  feedback: { en: text("docs/FEEDBACK.txt"), "zh-CN": text("docs/FEEDBACK.zh-CN.txt") },
};

const targetRules = text("public/targets.js").replace(/^export /gm, "");
const localeRuntime = ["public/languages.js", "public/messages-zh.js", "public/i18n.js"]
  .map(name => text(name).replace(/^import .*;\n/gm, "").replace(/^export /gm, "")).join("\n");
const browserScript = '"use strict";\n' + localeRuntime + "\n" + targetRules + "\n" + text("demo/page.js");
assert.ok(!/<\/script/i.test(browserScript));
const html = text("demo/page.html")
  .replace("<!-- MARK -->", () => text("public/mark.svg").trim().replace("<svg ", '<svg aria-hidden="true" '))
  .replace("/* STYLE */", () => text("demo/page.css"))
  .replace("RECORDINGS</script>", () => JSON.stringify(data).replaceAll("<", "\\u003c") + "</script>")
  .replace("/* SCRIPT */", () => browserScript);
const output = "docs/try/index.html";
if (process.argv.includes("--check")) {
  assert.equal(text(output), html, "Run node scripts/build-static-demo.js to update the standalone demo.");
} else {
  mkdirSync(file("docs/try"), { recursive: true });
  writeFileSync(file(output), html);
}

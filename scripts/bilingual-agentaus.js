import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { complete, configured } from "../src/agentaus.js";
import { analyze, assess } from "../src/learning.js";
import { coach } from "../src/coaching.js";
import { assemble } from "../src/materials.js";
import { goalEvidence } from "../public/targets.js";
import { isLanguage } from "../public/languages.js";

assert.ok(process.argv.includes("--live"), "Use --live to send the synthetic bilingual fixtures to Agentaus.");
assert.ok(configured(), "Agentaus is not configured.");
const outputDir = new URL("../.local/v19-bilingual/", import.meta.url);
mkdirSync(outputDir, { recursive: true });
const followUp = process.argv.includes("--follow-up");
const witness = process.argv.includes("--line-witness");
const journeyOption = process.argv.find(arg => arg === "--journey" || arg.startsWith("--journey="));
const journey = journeyOption && (journeyOption.split("=")[1] ?? "zh-CN");
assert.ok(!journeyOption || isLanguage(journey) || journey === "mixed", "Choose --journey=zh-CN, --journey=en or --journey=mixed.");
assert.ok([followUp, witness, journey].filter(Boolean).length <= 1, "Choose one live check.");
const firstRun = new URL("live.json", outputDir);
const secondRun = new URL("live-followup.json", outputDir);
const count = file => JSON.parse(readFileSync(file, "utf8")).calls.length;
const output = journey ? new URL(`live-journey-${journey}-${Date.now()}.json`, outputDir)
  : witness ? new URL("live-witness.json", outputDir) : followUp ? secondRun : firstRun;
const earlier = witness ? count(firstRun) + count(secondRun) : followUp ? count(firstRun) : 0;
const track = { synthetic: true, maximumRequests: journey ? 5 : 8 - earlier, calls: [], cases: [] };
writeFileSync(output, JSON.stringify(track), { flag: "wx" });
const save = () => writeFileSync(output, JSON.stringify(track, null, 2) + "\n");

const EnglishSource = [
  "A reservation is accepted if the requested quantity is at most ready stock minus held stock.",
  "The current request is for 7 units. There are 11 ready units and 4 held units.",
].join("\n");
const ChineseSource = [
  "只有在申请数量小于或等于可用库存扣除已承诺库存后的剩余数量时，才接受申请。",
  "现在申请领取七件，库存有十一件，其中四件已承诺给其他订单。",
].join("\n");

function dispatch(language, stage) {
  return async (instructions, data, schema) => {
    assert.ok(track.calls.length < track.maximumRequests, "The fixed check reached its request limit.");
    const call = { language, stage, state: "dispatched", inputHash: createHash("sha256")
      .update(JSON.stringify({ instructions, data, schema, language })).digest("hex") };
    track.calls.push(call);
    save();
    const start = performance.now();
    try {
      call.response = await complete(instructions, data, schema, receipt => Object.assign(call, receipt), language);
      call.state = "returned";
      return call.response;
    } catch (error) {
      call.state = "failed";
      call.error = error.message;
      throw error;
    } finally {
      call.ms = Math.round(performance.now() - start);
      save();
    }
  };
}

async function runCase(language, source, goal, answer, tutorQuestion, related = []) {
  const name = "Fictional reservation fixture";
  const specimen = { language, source, goal, answer, tutorQuestion, related };
  track.cases.push(specimen);
  save();
  try {
    const artifact = { name, goal, ...assemble(name, source, related) };
    let session;
    if (journey || (language === "zh-CN" && !witness)) {
      session = await analyze(artifact, (instructions, data, schema) => {
        if (!followUp || !schema.properties.status) {
          const stage = journey && schema.properties.status ? "scope" : "map";
          return dispatch(language, stage)(instructions, data, schema);
        }
        specimen.seededScope = true;
        return { status: "sufficient", finding: "合成测试预先核对了材料完整性。", needed: "" };
      });
    } else {
      const lines = artifact.source.split("\n");
      const start = artifact.materials[0].start;
      const rule = lines[start - 1], fact = lines[start];
      const responses = [{ status: "sufficient", finding: "Fictional seeded map, not a model receipt.", needed: "" }, {
        concepts: [{ title: "Reservation boundary", importance: "core", sourceLine: start, requires: [],
          why: "Determine whether the seven-unit request can be accepted.", target: "explain", treatment: "essential",
          impact: "Avoid using held stock twice.", effort: "small", effortReason: "One subtraction and one inclusive comparison.",
          basis: { rules: [{ line: start, quote: rule }], facts: [{ line: start + 1, quote: fact }], method: "decide", interpretation: "Compare the request with unheld stock." } }],
      }];
      session = await analyze(artifact, () => responses.shift());
      specimen.seededMap = true;
    }
    const facts = language === "en" ? "七件" : "7 units";
    const index = journey ? session.concepts.findIndex(concept => concept.nextTask?.context?.includes(facts)) : 0;
    assert.ok(index >= 0, "The map did not select the visible reservation facts. Inspect before assessment.");
    const node = session.concepts[index];
    specimen.map = { title: node.title, sourceQuote: node.sourceQuote, task: node.nextTask?.question, context: node.nextTask?.context };
    assert.ok(node.nextTask?.context?.includes(facts),
      "The map did not select the visible reservation facts. Inspect before assessment.");
    const tutorial = structuredClone(session);
    try {
      await coach(tutorial, { index, request: tutorQuestion }, dispatch(language, "tutor"));
      specimen.tutor = tutorial.concepts[index].coaching[0];
    } catch (error) {
      if (!witness || language !== "zh-CN") throw error;
      specimen.tutorError = error.message;
    }
    if ((followUp || witness) && language === "en") {
      specimen.tutoringOnly = true;
      specimen.passed = true;
      save();
      console.log(language, "tutoring and exact source quotation verified");
      return;
    }
    await assess(session, index, answer, (instructions, data, schema) => {
      if (!witness || !schema.properties.quality) {
        const stage = schema.properties.quality ? "review" : "assessment";
        return dispatch(language, stage)(instructions, data, schema);
      }
      specimen.seededReview = true;
      return {
        quality: "sound", evidence: "supports", sourceLine: node.sourceLine, answerSpan: 2,
        basisLines: [node.sourceLine, node.sourceLine + 1], basis: "合成测试预先核对过等于剩余数量的边界。",
      };
    }, undefined, undefined, undefined, undefined, language);
    const attempt = node.history[0];
    specimen.assessment = { signal: attempt.signal, grounded: attempt.review?.grounded,
      quote: attempt.quote, basisQuote: attempt.basisQuote, rationale: attempt.rationale, lesson: attempt.lesson };
    assert.ok(answer.includes(attempt.quote), "The assessment must quote the submitted answer verbatim.");
    assert.equal(attempt.signal, "reasoned");
    assert.ok(attempt.review?.grounded);
    assert.ok(goalEvidence(node, goal).met);
    if (journey) {
      assert.ok(!attempt.coached, "The assessment is a separate run without tutor help.");
      assert.ok(attempt.review.quote && answer.includes(attempt.review.quote), "Review must retain the original answer span.");
      assert.ok(source.includes(attempt.basisQuote), "Assessment must retain the original source quotation.");
      const prose = [session.scope, node.title, specimen.tutor.foundation, specimen.tutor.explanation,
        specimen.tutor.example, attempt.rationale, attempt.lesson, attempt.review.basis];
      const script = language === "zh-CN" ? /\p{Script=Han}{2}/u : /\p{Script=Latin}{3}/u;
      assert.ok(prose.every(text => typeof text === "string" && script.test(text)), "Inspect the learning language in the response.");
    }
    if (witness) {
      assert.ok(specimen.tutor, specimen.tutorError);
      for (const prose of [specimen.tutor.explanation, attempt.rationale, attempt.lesson])
        assert.ok(/\p{Script=Han}{3}/u.test(prose), "Provider did not produce Chinese learner-facing prose.");
    }
    specimen.passed = true;
  } catch (error) {
    specimen.error = error.message;
  }
  save();
  console.log(language, specimen.passed ? "scope, tutoring and evidence verified" : specimen.error);
}

if (!journey || journey === "zh-CN") await runCase("zh-CN", EnglishSource, "解释这次七件库存申请能否通过，说明边界条件。",
  "可以接受申请。可用库存十一件减去四件已承诺库存，剩下七件。申请正好等于剩余数量，满足小于或等于的条件。",
  "如果当前申请正好等于剩余库存，为什么不能一律拒绝？请用不涉及当前数字的小例子解释。",
  [{ label: "库存术语", text: "已承诺库存是预留给其他订单的数量，不可再次分配。小于或等于是包含等号的比较。" }]);
if (!journey || journey === "en" || journey === "mixed") await runCase("en", ChineseSource, "Explain whether this request for seven units can be accepted.",
  journey === "mixed" ? "可以接受申请。十一件库存减去预留的四件，剩七件。申请的七件等于剩余数量，所以没有超过上限。"
    : "Accept it. Subtract the four held units from eleven ready units to get seven. The request equals seven, and the rule includes equality.",
  "Explain when equality is acceptable without giving away the current case result.");
console.log("Requests:", track.calls.length, "reported tokens:", track.calls.reduce((sum, call) => sum + (call.tokens ?? 0), 0));
if (!track.cases.every(specimen => specimen.passed)) process.exitCode = 1;

import test from "node:test";
import assert from "node:assert/strict";
import { bilingualContract, hasChineseLearningProse } from "../src/bilingual-contract.js";
import { obj, str, array, matchesContract } from "../src/contracts.js";
import { hasSixWords, reasoningSpans } from "../src/language-text.js";
import { complete } from "../src/agentaus.js";
import { chineseLearningUnavailable } from "../public/languages.js";

test("bilingual source witnesses refer to original lines without asking the model to translate the quotation", () => {
  const schema = obj({ sourceQuote: str, foundation: str, explanation: str, example: str,
    citations: array(obj({ line: { type: "integer" }, quote: str })) });
  const source = "已承诺库存不可再次分配。";
  const wire = bilingualContract(schema, { artifact: "1 | " + source });
  const response = { sourceLine: 1, foundation: "Stock", explanation: "Held stock is unavailable.", example: "Exclude two held units.", citations: [{ line: 1 }] };
  assert.ok(matchesContract(response, wire.shape));
  assert.ok(!matchesContract({ ...response, sourceQuote: "Translated source." }, wire.shape));
  const original = wire.restore(response);
  assert.equal(original.sourceQuote, source);
  assert.equal(original.citations[0].quote, source);
  assert.ok(matchesContract(original, schema));
});

test("Chinese answer spans and English reasoning use the same minimum-detail rule without changing the submitted text", () => {
  const answer = "可以接受。申请正好等于七件，符合规则。";
  const spans = reasoningSpans(answer);
  assert.deepEqual(spans, ["可以接受。", "申请正好等于七件，符合规则。"]);
  assert.ok(hasSixWords(answer));
  assert.ok(hasSixWords("Accept it because equality satisfies the limit."));
  assert.ok(!hasSixWords("可以。"));
  const schema = obj({ quote: str, signal: str, rationale: str });
  const wire = bilingualContract(schema, { answerSegments: spans.map((text, i) => ({ number: i + 1, text })) });
  const cited = wire.restore({ answerSpan: 2, signal: "reasoned", rationale: "该回答说明了等号边界。" });
  assert.ok(answer.includes(cited.quote));
  assert.equal(cited.quote, spans[1]);
  assert.ok(matchesContract(cited, schema));
});

test("Chinese output safeguards only assess generated teaching prose and keep verbatim quotes unchanged", () => {
  assert.ok(hasChineseLearningProse({ quote: "const limit = 2", rationale: "数量正好达到最低门槛。" }));
  assert.ok(!hasChineseLearningProse({ example: "7 7 7 7 7 7 7 7" }));
  assert.ok(!hasChineseLearningProse({ lesson: "这个这个这个这个这个这个这个", quote: "original" }));
  assert.ok(!hasChineseLearningProse({ rationale: "The reason was correctly stated." }));
  assert.ok(!hasChineseLearningProse({ lesson: " " }));
  assert.ok(hasChineseLearningProse({ finding: "数量正好达到最低门槛。", needed: "" }));
});

test("unusable Chinese model responses offer language recovery without another dispatch", async t => {
  const old = process.env.AGENTAUS_API_KEY;
  process.env.AGENTAUS_API_KEY = "fixture-key-unused";
  t.after(() => {
    if (old === undefined) delete process.env.AGENTAUS_API_KEY;
    else process.env.AGENTAUS_API_KEY = old;
  });
  const schema = obj({ explanation: str });
  const reply = (content, finish_reason = "stop") => Response.json({ model: "agentaus", choices: [{ finish_reason, message: { content } }] });
  const fetch = t.mock.method(globalThis, "fetch");
  const request = language => complete("Explain the rule.", { source: "原始材料。" }, schema, undefined, language);
  const unusable = [
    reply("", "length"), reply(""), reply("not JSON"), reply('{"unexpected":true}'),
    reply('{"explanation":"English only"}'), reply('{"explanation":""}'),
  ];
  for (const [index, response] of unusable.entries()) {
    fetch.mock.mockImplementation(async () => response);
    await assert.rejects(request("zh-CN"), { status: 502, message: chineseLearningUnavailable });
    assert.equal(fetch.mock.callCount(), index + 1);
  }
  fetch.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  await assert.rejects(request("zh-CN"), { status: 502, message: /^Agentaus returned HTTP 429/ });
  fetch.mock.mockImplementation(async () => reply('{"explanation":"English explanation"}'));
  assert.deepEqual(await request("en"), { explanation: "English explanation" });
  assert.equal(fetch.mock.callCount(), unusable.length + 2);
});

import test from "node:test";
import assert from "node:assert/strict";
import { analyze, assess, promptFor, stateOf } from "../src/learning.js";
import { exercises, predictionTask } from "../src/exercises.js";
import { recommend } from "../public/priority.js";
import { replan } from "../src/planning.js";
import { sample, mapFixture, gradeFixture, fixtureAsk } from "./fixtures.js";

test("maps start without user evidence and include ordered dependencies", async () => {
  const s = await analyze(sample, fixtureAsk);
  assert.deepEqual(s.concepts.map(stateOf), ["unverified", "unverified"]);
  assert.equal(recommend(s.concepts), 0);
  assert.deepEqual(s.concepts[1].requires, [0]);
  assert.equal(s.concepts[1].importance, "core");
});
test("source anchors, graph shape, and question types must be grounded", async () => {
  for (const edit of [
    (n) => (n.sourceLine = 400),
    (n) => (n.requires = [1]),
    (n) => (n.requires = [-1]),
    (n) => (n.taskType = "Execute"),
    (n) => (n.title = "Per-zone lookup"),
  ]) {
    const map = mapFixture();
    edit(map.concepts[1]);
    await assert.rejects(
      analyze(sample, async () => map),
      { status: 502 },
    );
  }
  await assert.rejects(
    analyze(sample, async () => ({ summary: "empty", concepts: [] })),
    { status: 422 },
  );
});
test("invalid input fails before dispatch", async () => {
  for (const value of ["", " ", "a".repeat(12001), "abc\0def", null]) {
    await assert.rejects(
      analyze({ ...sample, source: value }, () => assert.fail()),
      { status: 400 },
    );
  }
});
test("new situation changes evidence only after another answer", async () => {
  const s = await analyze(sample, fixtureAsk);
  await assess(s, 1, "It is fresh at equality.", fixtureAsk);
  assert.equal(recommend(s.concepts), 1);
  const n = s.concepts[1];
  assert.equal(stateOf(n), "misconception");
  const transfer = promptFor(n);
  assert.notEqual(transfer.question, n.question);
  await assess(
    s,
    1,
    "Entry is refused because 30 is not less than 30.",
    fixtureAsk,
  );
  assert.deepEqual(
    n.history.map((h) => h.state),
    ["misconception", "demonstrated"],
  );
  assert.deepEqual(n.history[1].task, transfer);
  assert.equal(stateOf(s.concepts[0]), "unverified");
  assert.equal(recommend(s.concepts), 0);
});
test("unsupported evidence fails without changing state", async () => {
  const s = await analyze(sample, fixtureAsk);
  for (const fields of [
    { quote: "invented" },
    { quote: "" },
    { signal: "expert" },
    { answerability: "invented" },
    { reference: "situation" },
    { lesson: "" },
    { lesson: "misconception" },
  ]) {
    await assert.rejects(
      assess(s, 0, "test", async () => ({
        ...gradeFixture("test"),
        ...fields,
      })),
      { status: 502 },
    );
    assert.equal(s.revision, 1);
    assert.deepEqual(s.concepts[0].history, []);
  }
});
test("skip or uncertainty may remain unverified after a response", async () => {
  const s = await analyze(sample, fixtureAsk);
  await assess(s, 1, "I am unsure.", async () => ({
    ...gradeFixture("unsure"),
    signal: "insufficient",
  }));
  assert.equal(stateOf(s.concepts[1]), "unverified");
  assert.equal(s.concepts[1].history.length, 1);
});
test("unanswerable tasks preserve earlier evidence even when the provider blames the learner", async () => {
  const s = await analyze(sample, fixtureAsk);
  await assess(
    s,
    1,
    "Equal values fail the strict comparison.",
    async (instructions, data, schema) =>
      schema.properties.quality
        ? fixtureAsk(instructions, data, schema)
        : {
            ...gradeFixture("strict comparison"),
            signal: "reasoned",
          },
  );
  await assess(s, 1, "Maybe 7.", async () => ({
    ...gradeFixture("7"),
    answerability: "missing_context",
    signal: "conflicting",
    basis: "The stated context omits the external rate.",
    transferQuestion: "Which fact would settle the branch and why?",
    transferContext: "A stated independent rate now fixes the result.",
  }));
  const node = s.concepts[1];
  assert.equal(stateOf(node), "supported");
  assert.equal(node.history[1].signal, "unscorable");
  assert.match(node.history[1].rationale, /withheld/);
});
test("verbatim prior lesson cannot earn transfer credit and the changed situation stays traceable", async () => {
  const s = await analyze(sample, fixtureAsk);
  await assess(s, 1, "Equality counts as fresh.", fixtureAsk);
  const n = s.concepts[1];
  await assess(s, 1, n.history[0].lesson, fixtureAsk);
  assert.equal(n.history[1].signal, "restatement");
  assert.equal(n.history[1].basisQuote, n.history[0].transferContext);
  assert.equal(n.history[1].testedChange, n.history[0].change);
});
test("second check cannot confirm ungrounded or answer-leaking transfer", async () => {
  const s = await analyze(sample, fixtureAsk);
  await assess(s, 1, "Expiry allows reuse.", fixtureAsk);
  const answer = "Refused because equality is excluded.";
  const review = (patch) => async (instructions, data, schema) => {
    const result = await fixtureAsk(instructions, data, schema);
    return schema.properties.quality
      ? { type: "object", properties: { ...result, ...patch } }
      : result;
  };
  await assert.rejects(assess(s, 1, answer, review({ answerSpan: 400 })), {
    status: 502,
  });
  assert.equal(s.concepts[1].history.length, 1);
  await assess(s, 1, answer, review({ quality: "leaks_answer", answerSpan: 0 }));
  assert.equal(stateOf(s.concepts[1]), "misconception");
  assert.equal(s.concepts[1].history.at(-1).signal, "unscorable");
});
test("defer and delegate stay outside the queue and replanning keeps prior answers", async () => {
  const s = await analyze(sample, fixtureAsk);
  await assess(s, 1, "It stays fresh.", fixtureAsk);
  const before = structuredClone(s.concepts[1].history);
  s.concepts[0].override = {
    treatment: "delegate",
    reason: "Independent checks available.",
  };
  s.concepts[1].override = { treatment: "defer", reason: "Other owner today." };
  assert.equal(recommend(s.concepts), -1);
  await replan(s, "Explain this in an interview", fixtureAsk);
  assert.equal(s.originalGoal, sample.goal);
  assert.equal(s.concepts[0].override, undefined);
  assert.equal(s.concepts[0].plan.treatment, "delegate");
  assert.deepEqual(s.concepts[1].history, before);
  assert.equal(recommend(s.concepts), 1);
  const saved = structuredClone(s);
  await assert.rejects(
    replan(s, "New goal", async () => ({ plans: [] })),
    { status: 502 },
  );
  assert.deepEqual(s, saved);
});

test("a negative verdict disputed by review cannot overwrite prior evidence", async () => {
  const s = await analyze(sample, fixtureAsk);
  await assess(s, 1, "I expect reuse at equality.", fixtureAsk);
  await assess(s, 1, "The strict guard refuses entry.", async (...args) => {
    const result = await fixtureAsk(...args);
    return args[2].properties.quality ? result : { ...result, signal: "conflicting" };
  });
  const node = s.concepts[1];
  assert.equal(node.history[1].signal, "unconfirmed");
  assert.equal(node.history[1].review.evidence, "supports");
  assert.equal(stateOf(node), "misconception");
});

test("two agreeing calls cannot turn a supplied explanation into fresh evidence", async () => {
  const s = await analyze(sample, fixtureAsk);
  await assess(s, 1, "I expect reuse at equality.", fixtureAsk);
  const n = s.concepts[1];
  const supplied = "The entry is refused because equality fails the strict guard.";
  n.history[0].transferContext += " " + supplied;
  await assess(s, 1, supplied, fixtureAsk);
  assert.equal(n.history[1].firstSignal, "reasoned");
  assert.equal(n.history[1].review.evidence, "supports");
  assert.equal(n.history[1].signal, "unconfirmed");
  assert.equal(stateOf(n), "misconception");
});

test("the primary citation can differ from the concept anchor and must exist", async () => {
  const s = await analyze(sample, fixtureAsk);
  const grade = (sourceLine) => async () => ({
    ...gradeFixture("unknown"), signal: "insufficient", sourceLine,
  });
  await assert.rejects(assess(s, 0, "unknown", grade(99)), { status: 502 });
  await assess(s, 0, "unknown", grade(7));
  const h = s.concepts[0].history[0];
  assert.notEqual(s.concepts[0].sourceQuote, h.basisQuote);
  assert.equal(h.basisQuote, sample.source.split("\n")[6]);
});

test("an authored outcome vetoes positive model output without an extra call", async () => {
  const { artifact, map } = exercises.cache;
  const s = await analyze(artifact, () => map);
  s.exercise = "cache";
  const n = s.concepts[0];
  n.nextTask = predictionTask("cache", 0, 0).task;
  let calls = 0;
  const reasoned = async (_instructions, data, schema) => {
    calls++;
    assert.equal(data.prediction, "Reuse the cached quote");
    assert.equal("expected" in data, false);
    if (schema.properties.quality)
      return { quality: "sound", evidence: "supports", sourceLine: 7, basis: "The first model claims reuse.", answerSpan: 1 };
    return { ...gradeFixture(data.answer), signal: "reasoned" };
  };
  await assert.rejects(assess(s, 0, "Equality allows reuse.", reasoned), { status: 400 });
  assert.equal(calls, 0);
  await assess(s, 0, "Equality allows reuse.", reasoned, "reuse");
  assert.equal(calls, 1);
  assert.equal(n.history[0].firstSignal, "reasoned");
  assert.equal(n.history[0].signal, "prediction_mismatch");
  assert.equal(n.history[0].state, "unverified");
  assert.equal(n.history[0].predictionCheck.witness, "150 < 150 is false.");
  assert.equal(n.nextTask.kind, "Transfer");
  assert.equal(n.history[0].transferQuestion, n.nextTask.question);
});

test("an outcome match cannot substitute for an explanation", async () => {
  const { artifact, map } = exercises.cache;
  const s = await analyze(artifact, () => map);
  s.exercise = "cache";
  const n = s.concepts[0];
  n.nextTask = predictionTask("cache", 0, 0).task;
  await assess(s, 0, "I guessed.", () => ({ ...gradeFixture("I guessed."), signal: "outcome_only" }), "fetch");
  assert.equal(n.history[0].predictionCheck.status, "match");
  assert.equal(n.history[0].state, "unverified");
  assert.equal(n.history[0].review, null);
});

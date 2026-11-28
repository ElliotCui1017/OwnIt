import test from "node:test";
import assert from "node:assert/strict";
import { goalEvidence } from "../public/targets.js";
import { recommend } from "../public/priority.js";
import { coach } from "../src/coaching.js";
import { exercises } from "../src/exercises.js";
import { analyze } from "../src/learning.js";

test("goal depth is independent of priority, assisted answers, disputed work and previous goals", () => {
  const initial = { goal:"present", state:"supported", signal:"reasoned", task:{kind:"Explain"} };
  const node = { plan:{target:"explain", treatment:"essential"}, history:[initial], requires:[] };
  assert.equal(recommend([node],"present"), -1);
  assert.equal(goalEvidence(node,"change").met, false);
  node.targetChoice = "adapt";
  assert.equal(recommend([node],"present"), 0);
  node.history.push({ ...initial, state:"demonstrated", task:{kind:"Transfer"}, coached:true });
  assert.equal(goalEvidence(node,"present").met, false);
  node.history[1].coached = false;
  assert.equal(goalEvidence(node,"present").met, true);
  initial.dispute = {reason:"Wrong premise"};
  assert.equal(goalEvidence(node,"present").met, false);
});

test("a teaching turn must cite the artifact and never dispatch the pending exercise", async () => {
  const {artifact,map} = exercises.workshop;
  const s = await analyze(artifact, () => map);
  const node = s.concepts[0];
  const ask = {index:0,request:"What is a fixed cost?"};
  const reply = {foundation:"Setup", explanation:"You pay once per event.", example:"A $4 booth fee is $4 for three sales."};
  await assert.rejects(coach(s, ask, () => ({...reply,sourceQuote:"invented source"})), /incomplete explanation/);
  assert.equal(node.coaching, undefined);
  await coach(s, ask, (_instructions, data) => {
    assert.equal(data.artifact, artifact.source);
    assert.equal(JSON.stringify(data).includes(node.question), false);
    assert.equal(JSON.stringify(data).includes("overflow room"), false);
    return {...reply,sourceQuote:artifact.source.split("\n")[4]};
  });
  assert.equal(node.history.length, 0);
  assert.equal(node.coaching[0].request, ask.request);
  assert.equal(node.coaching[0].beforeAttempt, 0);
  await coach(s, ask, () => ({...reply,sourceQuote:"Print costs $24 and Clay costs $32"}));
  assert.equal(node.coaching[1].sourceQuote,artifact.source.split("\n")[4]);
});

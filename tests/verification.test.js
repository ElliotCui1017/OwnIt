import test from "node:test";
import assert from "node:assert/strict";
import { analyze, assess } from "../src/learning.js";
import { coach } from "../src/coaching.js";
import { openSourceExample,prepareCheck } from "../src/verification.js";
import { currentHelp, promptFor } from "../public/checks.js";
import { goalEvidence } from "../public/targets.js";
import { fixtureAsk, gradeFixture, sample } from "./fixtures.js";

const worked = {
  foundation: "Compare the two deadlines",
  explanation: "Here is the answer to the case you asked about.",
  example: "A different bakery example.",
  sourceQuote: "const entry = cache.get(zone);",
};
test("returning to the same self-authored check retains help and the original withheld answer",async()=>{
  const s=await analyze(sample,fixtureAsk), n=s.concepts[0];s.materials=[{label:s.name,start:1,end:10}];
  n.targetChoice="explain";n.history=[{signal:"unscorable",answer:"Original attempt"}];
  openSourceExample(s,0);const original=promptFor(n);
  n.coaching=[{beforeAttempt:1,taskKey:original.key}];
  n.nextTask={key:"other",kind:"Independent",question:"A different question",context:"Other inputs"};
  openSourceExample(s,0);
  assert.equal(promptFor(n).key,original.key);assert.equal(currentHelp(n).length,1);
  assert.equal(n.history[0].answer,"Original attempt");
});
test("help follows the exact pending task and a reviewed fresh transfer can replace it", async () => {
  const s = await analyze(sample, fixtureAsk);
  const n = s.concepts[0];
  n.targetChoice = "adapt";
  await coach(s, {index:0, request:"How do I read this?"}, () => worked);
  assert.equal(currentHelp(n).length, 1);
  const old = promptFor(n);
  await assert.rejects(prepareCheck(s,0,()=>({context:"Different", question:old.question, change:"Same question"})),{status:502});
  assert.deepEqual(promptFor(n), old);
  await prepareCheck(s,0,(_instructions,data)=>{
    assert.equal(data.recentTutor[0].explanation, worked.explanation);
    return {context:"Two areas share a cache key after a policy change.",question:"Which area gets the second stored quote, and why?",change:"Shared key"};
  });
  const fresh = promptFor(n);
  assert.ok(fresh.key);
  assert.equal(currentHelp(n).length, 0);
  const answer = "Both reads see the later stored value since they now look up the same entry.";
  await assess(s,0,answer,(_instructions,data,schema)=>{
    if (schema.properties.quality) {
      assert.equal(data.priorExposure.preparation[0], worked.explanation + " " + worked.example);
      return {quality:"sound",evidence:"supports",sourceLine:0,basis:"One shared key holds the later value.",answerSpan:1};
    }
    return {...gradeFixture(answer), signal:"reasoned", transferContext:fresh.context, transferQuestion:fresh.question};
  });
  assert.equal(n.history[0].coached,false);
  assert.equal(goalEvidence(n,s.goal).transfer,true);
  assert.equal(promptFor(n),null,"Keep accepted evidence when the optional next question repeats the current task");
});
test("help received during a fresh check makes its result practice", async () => {
  const s = await analyze(sample, fixtureAsk);
  const n = s.concepts[0];
  await prepareCheck(s,0,()=>({context:"Two new zones with different quotes.",question:"What happens when zones share the same key?",change:"New case"}));
  await coach(s,{index:0,request:"Show me how to answer."},()=>worked);
  assert.equal(currentHelp(n)[0].taskKey,promptFor(n).key);
  await assess(s,0,"I think the strict comparison still applies.",fixtureAsk);
  assert.equal(n.history[0].coached,true);
  assert.equal(goalEvidence(n,s.goal).met,false);
});

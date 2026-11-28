import test from "node:test";
import assert from "node:assert/strict";
import { applicationCheck,prepareSuppliedCase } from "../src/application.js";
import { AppError } from "../src/agentaus.js";

const make=()=>({goal:"Decide release",source:"Release when both inspectors sign.",concepts:[{
  title:"Release decision",sourceLine:1,sourceQuote:"Release when both inspectors sign.",requires:[],
  question:"One inspector signed. What happens?",history:[],taskType:"Explain",plan:{target:"explain"}
}]});
const link={link:{id:"original",index:0,attempt:0},previousTasks:[]};
const never=()=>assert.fail("A local/resumed action dispatched inference");
test("generation timeout recovers locally, survives reload, and keeps help attached to the same construction prompt",async()=>{
  const session=make();
  await applicationCheck(session,0,link,async()=>{throw new AppError(502,"Timeout");});
  const saved=structuredClone(session), n=saved.concepts[0], key=n.nextTask.key;
  assert.equal(n.nextTask.application.reason,"provider_unavailable");
  await applicationCheck(saved,0,link,never);
  assert.equal(n.nextTask.key,key);
  n.coaching=[{taskKey:key,beforeAttempt:0}];
  await applicationCheck(saved,0,link,never,true);
  assert.equal(n.nextTask.key,key);
});
test("an earlier withheld judgment opens a construction prompt without another paid generation",async()=>{
  const session=make(),n=session.concepts[0];
  n.history.push({goal:session.goal,signal:"unscorable",task:{application:{link:link.link}}});
  await applicationCheck(session,0,link,never);
  assert.equal(n.nextTask.application.mode,"construct");
  assert.equal(n.nextTask.application.reason,"previous_check_withheld");
});
test("reading an application pair never exposes the private solution",async()=>{
  const session=make();
  await applicationCheck(session,0,link,async(_instructions,_data,schema)=>schema.properties.firstFacts?
    {sourceLine:1,variable:"number of inspectors",firstFacts:"A and B signed.",secondFacts:"Only A signed."}:
    {quality:"sound",sourceLine:1,firstDecision:"Release",secondDecision:"Hold",basis:"private solution"});
  const t=session.concepts[0].nextTask;
  assert.equal(t.application.mode,"pair");
  assert.ok(!JSON.stringify(t).includes("private solution"));
  await applicationCheck(session,0,link,never);
  assert.equal(session.concepts[0].nextTask.key,t.key);
});

test("a failed supplied case keeps the learner's task and does not repeat a rejected proposal",async()=>{
  const s=make();s.materials=[{label:"Brief",start:1,end:1}];
  const n=s.concepts[0], original=n.nextTask={key:"original",question:"What does one signature allow?",context:"One inspector signed."};
  await prepareSuppliedCase(s,0,()=>({sourceLine:1,firstFacts:"A signed.",secondFacts:"A signed.",variable:"signatures"}));
  assert.equal(n.preparedCase.issue,"invalid_pair");assert.deepEqual(n.nextTask,original);
  await prepareSuppliedCase(s,0,never);assert.equal(n.history.length,0);
});

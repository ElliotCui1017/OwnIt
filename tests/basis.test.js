import assert from "node:assert/strict";
import test from "node:test";
import {EventEmitter} from "node:events";
import {readFileSync} from "node:fs";
import {assemble} from "../src/materials.js";
import {analyze,assess} from "../src/learning.js";
import {prepareCheck} from "../src/verification.js";
import {currentHelp} from "../public/checks.js";
import {sharingGate} from "../src/sharing.js";
import {decisionContext} from "../src/basis.js";
import {baseline} from "../src/returning.js";
import {goalEvidence} from "../public/targets.js";
import {sameSupportingContext} from "../src/materials.js";

const read=file=>JSON.parse(readFileSync(file,"utf8"));
const loan=read("experiments/context16/holdout.json");
const history=read("experiments/context16/recovery.json").calls;
const oldMap=history.find(c=>c.stage==="with register" && c.response.concepts).response;
const sources=assemble(loan.name,loan.main,[{label:"Packing notes",text:loan.studio},{label:"Delegation register",text:loan.policy}]);
const quote=(line,text)=>({line,quote:text});
const mappedLoan={...oldMap.concepts[0],sourceLine:7,basis:{
  rules:[quote(7,loan.policy)],facts:[quote(2,"Card 41 belongs to the textiles collection.")],
  method:"decide",interpretation:"Textiles notices go to the collections secretary under the register."
}};
async function open(node=mappedLoan){
  return analyze({...sources,name:loan.name,goal:loan.goal},(_i,_d,s)=>s.properties.status?
    {status:"sufficient",finding:"Register provided.",needed:""}:{concepts:[node]});
}
test("the saved leaking question, model interpretation and swapped rule never become an ordinary task",async()=>{
  const session=await open(), n=session.concepts[0];
  assert.match(mappedLoan.question,/secretary/i);
  assert.doesNotMatch(n.nextTask.question+n.nextTask.context,/secretary/i);
  assert.ok(!JSON.stringify(decisionContext(n,n.nextTask)).includes(n.basis.interpretation));
  const receipts=history.filter(c=>c.stage==="holdout answer");
  await assess(session,0,loan.expected,(_i,_d,s)=>receipts[s.properties.signal?0:1].response);
  assert.equal(n.history[0].signal,"unscorable");
  assert.match(n.history[0].rationale,/heading/);
  assert.equal(n.history[0].transferQuestion,null);
  n.targetChoice="explain";
  await prepareCheck(session,0,()=>assert.fail("Unexpected generation"));
  assert.equal(n.nextTask.mode,"example");
  n.coaching=[{beforeAttempt:1,taskKey:n.nextTask.key}];
  await prepareCheck(session,0,()=>assert.fail("Unexpected retry"));
  assert.equal(currentHelp(n).length,1);
  assert.doesNotMatch(n.nextTask.context,/workshop lead/);
  n.targetChoice="adapt";
  await prepareCheck(session,0,()=>assert.fail("Unexpected generation"));
  assert.equal(n.nextTask.mode,"contrast");
});
test("source quotes must occur on the identified content line",async()=>{
  for(const bad of [quote(6,"Delegation register"),quote(7,"Card 41"),quote(53,"outside")]){
    const node=structuredClone(mappedLoan);node.basis.facts=[bad];
    await assert.rejects(open(node),{status:502});
  }
});
test("source checks without observations start from the rule without asking the learner to invent a case",async()=>{
  const node=structuredClone(mappedLoan);node.basis.facts=[];
  const s=await open(node);
  assert.equal(s.concepts[0].nextTask.mode,"reading");
});
const status={properties:{status:{}}}, map={properties:{concepts:{}}}, grade={properties:{signal:{}}};
function previewStream(){
  const r=new EventEmitter();
  r.writeHead=()=>{r.headersSent=true;};
  r.write=text=>{r.preview=JSON.parse(text).preview;};
  return r;
}
test("scope grants match the exact payload, purpose and import and can be revoked",async()=>{
  const gate=sharingGate(), data={goal:"Choose a route",numberedSource:"One route"};
  async function start(input=data){
    const res=previewStream(),scope={};
    const held=gate.authorize(res,input,status,{},scope);
    gate.decide(res.preview.id,true,true);await held;
    return {res,scope};
  }
  const ok=await start();
  await gate.authorize(ok.res,data,map,{},ok.scope);
  assert.equal(gate.revoke(ok.scope.id),false);
  for(const [next,contract,scopeType] of [[{...data,goal:"Different goal"},map,"same"],[data,grade,"same"],[data,map,"new"],[{...data,notes:"a@example.com"},map,"same"]]){
    const {res,scope}=await start();
    const held=gate.authorize(res,next,contract,{},scopeType==="same"?scope:{});
    assert.notEqual(res.preview.id,scope.id);
    gate.decide(res.preview.id,false);await assert.rejects(held,{status:409});res.emit("close");
  }
  const stopped=await start();
  assert.equal(gate.revoke(stopped.scope.id),true);
  await assert.rejects(gate.authorize(stopped.res,data,map,{},stopped.scope),{status:409});
  const closed=await start();closed.res.emit("close");assert.equal(gate.revoke(closed.scope.id),false);
  const sensitive=await start({notes:"x@example.com"});assert.equal(sensitive.res.preview.canIncludeMap,false);
  assert.equal(sensitive.scope.id,undefined);
});

test("an original explanation remains a return baseline; reusing it on a new case requires no second reading",async()=>{
  const f=read("experiments/basis17/cases.json")[0];
  const receipts=read("experiments/basis17/receipts.json").calls;
  const replies=receipts.filter(r=>r.stage==="kiln map").map(r=>r.response);
  const session=await analyze({name:f.name,goal:f.goal,...assemble(f.name,f.source,f.related)},()=>replies.shift());
  session.id="local-test";
  const n=session.concepts[0], [grade,review]=receipts.filter(r=>r.stage==="kiln answer").map(r=>r.response);
  await assess(session,0,f.answer,(_i,_d,s)=>s.properties.signal?grade:review);
  assert.equal(baseline(session,0)?.attempt,0);
  assert.equal(goalEvidence(n,session.goal).met,true);
  const switched=structuredClone(n);
  [switched.basis.rules,switched.basis.facts]=[n.basis.facts,n.basis.rules];
  assert.equal(sameSupportingContext(n,switched,session,session),false);
  await prepareCheck(session,0,()=>assert.fail("Unexpected generation"));
  let calls=0;
  await assess(session,0,f.answer,()=>{calls++;return grade;},undefined,undefined,undefined,undefined,"zh-CN");
  assert.equal(calls,1);assert.equal(n.history.at(-1).signal,"restatement");
  assert.equal(n.history.at(-1).rationale,"这份回答复述了先前的讲解，尚未提供独立推导这项案例的证据。");
  assert.equal(n.history.at(-1).answer,f.answer);
  assert.equal(n.history[0].signal,"reasoned");
  assert.equal(n.history[0].rationale,grade.rationale);
});

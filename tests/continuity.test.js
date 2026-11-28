import assert from "node:assert/strict";
import test from "node:test";
import { assemble } from "../src/materials.js";
import { compare, interpret, resolveComparison, profile, earlierWorks } from "../src/continuity.js";
import { comparisonHelp } from "../public/checks.js";
import { recommend } from "../public/priority.js";
import { prepareCheck } from "../src/verification.js";

const release="Two named reviewers must sign.", retry="Retry after one failure.", revision="Retry after two failures.";
const answer={ at:"2026-01-01", signal:"reasoned", coached:false, state:"supported", goal:"Operate desk",
  task:{kind:"Explain",context:"",question:"Do two signatures from Pat suffice?"}, answer:"Only Pat signed; we need a second person.",
  basisSource:"Artifact", basisQuote:release, rationale:"Identifies the distinct person condition." };
const artifact=(id,lines)=>({id,created:id,goal:"Operate desk",name:"Desk "+id,source:lines.join("\n"),
  concepts:lines.slice(0,2).map((line,i)=>({title:line,question:"Explain "+line,sourceQuote:line,sourceLine:i+1,
  requires:[],plan:{target:"explain",treatment:"essential",impact:line},history:[]}))});
const rows=[{index:0,previous:0,relation:"same",oldLine:1,newLine:1,covers:true,reason:"Named reviewers still count once."},
  {index:1,previous:1,relation:"changed",oldLine:2,newLine:2,covers:false,reason:"Second failure triggers the move."}];
async function setup(kind="version",extra=[]) {
  const old=artifact("1",[release,retry]), current=artifact("2",[release,revision,...extra]);
  old.concepts[0].history.push(structuredClone(answer));
  const report=await compare(old,current,kind,async()=>({decisions:rows}));
  return {old,current,report};
}
test("version keeps narrow historical support, promotes changed work and leaves the new transcript empty",async()=>{
  const {old,current,report}=await setup();
  const diff=interpret(report,old,current);
  assert.deepEqual(diff.decisions.map(r=>r.action),["carry","recheck"]);
  assert.deepEqual(diff.added,[{line:2,text:revision}]);
  let p=profile([old,current],[report]);
  assert.deepEqual(p.actions.map(a=>[a.id,a.index]),[["2",1]]);
  assert.equal(p.journal[0].answer,answer.answer);
  assert.equal(current.concepts[0].history.length,0);
  current.concepts[0].override={treatment:"essential",reason:"I want to revisit signatures."};
  p=profile([old,current],[report]);
  assert.ok(p.actions.some(a=>a.index===0 && a.reason.includes("revisit")));
  current.concepts[1].override={treatment:"defer",reason:"Another operator handles retries."};
  assert.deepEqual(profile([old,current],[report]).actions.map(a=>a.index),[0]);
  assert.equal(recommend(current.concepts,current.goal,["carry","recheck"]),0);
});
test("a version comparison cannot carry the old answer when only the companion rule changes",async()=>{
  const primary="Dispatch follows the desk policy.", make=(id,policy)=>{
    const pack=assemble("Dispatch",primary,[{label:"Desk policy",text:policy}]);
    const s=artifact(id,[primary,policy]);Object.assign(s,pack);
    s.concepts.forEach((n,i)=>{n.sourceLine=i===0?2:4;n.basisLines=i===0?[2,4]:[4];});
    return s;
  };
  const old=make("1","Count distinct signers."), revised=make("2","Count all signatures.");
  old.concepts[0].history.push({...answer,basisQuote:primary});
  const report=await compare(old,revised,"version",()=>({decisions:rows.map((r,i)=>({...r,oldLine:i===0?2:4,newLine:i===0?2:4}))}));
  const result=interpret(report,old,revised);
  assert.equal(result.decisions[0].action,"verify");assert.equal(result.decisions[0].unchangedScope,false);
  assert.equal(profile([old,revised],[report]).journal.length,1);
  assert.deepEqual(revised.concepts[0].history,[]);
});
test("the workspace and session agree when estimated effort breaks a tie, and respect a changed responsibility",()=>{
  const s=artifact("1",[release,retry]);
  s.concepts[0].plan.effort="involved";s.concepts[1].plan.effort="small";
  assert.equal(recommend(s.concepts,s.goal),1);assert.equal(profile([s],[]).actions[0].index,1);
  s.concepts[1].override={treatment:"delegate",reason:"Another maintainer handles retries"};
  assert.equal(recommend(s.concepts,s.goal),0);assert.equal(profile([s],[]).actions[0].index,0);
});

test("three versions trace to a direct answer; changes, unlink and disputes interrupt carry",async()=>{
  const {old,current,report}=await setup();
  const third=artifact("3",[release,"Retry after three failures."]);
  const r3=await compare(current,third,"version",async(_instruction,input)=>{
    assert.equal(input.previous.decisions[0].evidence.answer,answer.answer);
    return {decisions:rows};
  },interpret(report,old,current));
  const sessions=new Map([old,current,third].map(s=>[s.id,s]));
  const reports=new Map([report,r3].map(r=>[r.currentId,r]));
  const read=r=>resolveComparison(r,id=>sessions.get(id),id=>reports.get(id));
  const inherited=read(r3).decisions[0];
  assert.equal(inherited.action,"carry");
  assert.deepEqual(inherited.origin.path,["1","2","3"]);
  assert.equal(inherited.origin.answer,answer.answer);
  r3.decisions[0].covers=false; assert.equal(read(r3).decisions[0].action,"verify"); r3.decisions[0].covers=true;
  assert.equal(profile([...sessions.values()],[report,r3]).actions.length,1);

  const different=artifact("4",["One reviewer is sufficient.",third.concepts[1].sourceQuote]);
  const changed=rows.map((r,i)=>({...r,relation:i===0?"changed":"same",covers:false}));
  const r4=await compare(third,different,"version",async()=>({decisions:changed}));
  const restored=artifact("5",[release,third.concepts[1].sourceQuote]);
  const r5=await compare(different,restored,"version",async()=>({decisions:changed}));
  for (const s of [different,restored]) sessions.set(s.id,s);
  for (const r of [r4,r5]) reports.set(r.currentId,r);
  assert.equal(read(r4).decisions[0].action,"recheck");
  assert.equal(read(r5).decisions[0].action,"verify");
  assert.equal(read(r5).decisions[0].origin.id,old.id);
  old.concepts[0].history[0].dispute={reason:"Wrong judgment"};
  assert.equal(read(r5).decisions[0].origin,undefined);
  delete old.concepts[0].history[0].dispute;
  reports.delete(current.id);
  assert.equal(read(r3).decisions[0].origin,undefined);
});

test("cross-project similarity always leaves the new decision open, including identical artifacts",async()=>{
  const {old,current,report}=await setup("artifact");
  assert.equal(interpret(report,old,current).decisions[0].action,"verify");
  report.decisions[0].relation="different";
  assert.equal(interpret(report,old,current).decisions[0].action,"separate");
  assert.equal(profile([old,current],[report]).journal.length,1);
});
test("help, dispute, missing provenance, superseding attempts, deeper goals or unmatched changes block carry",async()=>{
  const {old,current,report}=await setup();
  const h=old.concepts[0].history[0];
  for(const patch of [{coached:true},{coached:undefined},{goal:undefined},{dispute:{reason:"wrong basis"}},{goal:"Another role"},
    {basisSource:"Changed situation"},{task:{...h.task,context:"Assume a different rule."}},{signal:"unconfirmed"}]){
    old.concepts[0].history[0]={...h,...patch};
    assert.notEqual(interpret(report,old,current).decisions[0].action,"carry");
  }
  old.concepts[0].history=[h,{...h,signal:"conflicting",state:"misconception"}];
  assert.notEqual(interpret(report,old,current).decisions[0].action,"carry");
  old.concepts[0].history[1].coached=true;
  assert.notEqual(interpret(report,old,current).decisions[0].action,"carry");
  old.concepts[0].history=[h];
  current.concepts[0].targetChoice="adapt";
  assert.equal(interpret(report,old,current).decisions[0].action,"verify");
  delete current.concepts[0].targetChoice;
  current.source+="\nA supervisor may waive all requirements.";
  assert.equal(interpret(report,old,current).decisions[0].action,"verify");
  current.goal="Present the rule";assert.equal(interpret(report,old,current).decisions[0].action,"review");
});
test("unresolved source indices and missing rows cannot create comparison evidence",async()=>{
  const {old,current}=await setup();
  for(const bad of [[rows[0]],[rows[1],rows[0]],[{...rows[0],oldLine:8},rows[1]],
    [{...rows[0],relation:"new"},rows[1]]]){
    await assert.rejects(compare(old,current,"version",async()=>({decisions:bad})),{status:502});
  }
  assert.deepEqual(earlierWorks(current,[old,current]).map(s=>s.id),["1"]);
});
test("a comparison exposes the pending question, and a fresh check excludes old solved tasks",async()=>{
  const {current}=await setup();
  const node=current.concepts[0];
  node.comparisonExposure={attempt:0,taskKey:null};
  assert.equal(comparisonHelp(node),true);
  const exposure={comparison:"Same threshold",previousTasks:[{question:answer.task.question,context:"",answer:answer.answer,lesson:"Count people."}]};
  await assert.rejects(prepareCheck(current,0,async()=>({context:"A new case",question:answer.task.question,change:"New facts."}),exposure),{status:502});
  await prepareCheck(current,0,async(_instructions,data)=>{
    assert.equal(data.earlierComparison.previousTasks[0].answer,answer.answer);
    return {context:"Three items have different signers.",question:"Which item can leave today?",change:"Distinguish signers per item."};
  },exposure);
  assert.equal(comparisonHelp(node),false);
});

test("a brief visit prioritizes a small ready action and never schedules a dependent ahead of its foundation",()=>{
  const s=artifact("1",[release,retry]);
  s.concepts.push({...structuredClone(s.concepts[0]),title:"Follow the release decision"});
  const [first,small,dependent]=s.concepts;
  for(const n of s.concepts)n.plan.treatment="essential";
  first.plan.effort="involved";small.plan.effort="small";dependent.plan.effort="small";
  dependent.requires=[0];
  assert.equal(recommend(s.concepts,s.goal,[],false),0);
  assert.equal(recommend(s.concepts,s.goal,[],true),1);
  small.override={treatment:"delegate",reason:"A colleague checks this step"};
  assert.equal(recommend(s.concepts,s.goal,[],true),0);
});

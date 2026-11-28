import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { applicationCheck } from "../src/application.js";
import { analyze } from "../src/learning.js";
import { complete } from "../src/agentaus.js";

const prior=JSON.parse(readFileSync("experiments/continuity/observations.json","utf8"));
const stage=name=>prior.stages.find(s=>s.stage===name);
const live=process.argv.includes("--live");
const recheck=process.argv.includes("--recheck");
const file=live || recheck?".local/transfer-live/legacy.json":"experiments/transfer13/legacy.json";
if(live) assert.ok(!existsSync(file),"Reconcile saved calls before repeating this evaluation.");
const records=live?[]:JSON.parse(readFileSync(file,"utf8"));
for(const id of ["caption","stamp"]){
  const diff=stage("compare-"+id).diff;
  const [row]=diff.decisions;
  const old=stage("answer-desk").reading;
  const session=await analyze({name:id,goal:diff.currentGoal,source:diff.decisions.map(r=>r.newQuote).join("\n")},
    ()=>stage("map-"+id).calls[0].response);
  const exposure={kind:"artifact",link:{id:diff.previousId,index:row.previous,attempt:row.attempt},
    comparison:row.reason,relation:row.relation,previousTasks:[{...old.task,answer:old.answer,lesson:old.lesson}]};
  const since=Date.now();
  const event=live?{id,calls:[],status:"started"}:records.find(r=>r.id===id);
  if(live)records.push(event);
  const save=()=>{if(live)writeFileSync(file,JSON.stringify(records,null,2)+"\n");};
  save();
  let used=0;
  await applicationCheck(session,0,exposure,async(...args)=>{
    if(!live)return event.calls[used++].response;
    const t=Date.now();const call={status:"dispatched"};event.calls.push(call);save();
    call.response=await complete(...args,r=>Object.assign(call,r));
    Object.assign(call,{status:"returned",milliseconds:Date.now()-t});save();return call.response;
  });
  const task=session.concepts[0].nextTask;
  if(live){Object.assign(event,{mode:task.application.mode,reason:task.application.reason,context:task.context,milliseconds:Date.now()-since,status:"saved"});save();}
  else if(recheck){
    event.finalCheck={mode:task.application.mode,reason:task.application.reason,calls:0,milliseconds:Date.now()-since};
    writeFileSync(file,JSON.stringify(records,null,2)+"\n");
  }else assert.equal(task.application.mode,event.finalCheck?.mode??event.mode);
  await applicationCheck(session,0,exposure,()=>assert.fail("Unexpected redispatch"));
  console.log(id,task.application.mode,task.application.reason,task.context);
}

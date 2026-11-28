import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { applicationCheck } from "../src/application.js";
import { complete } from "../src/agentaus.js";

const live=process.argv.includes("--live");
const dir=live?".local/transfer-live":"experiments/transfer13";
const path=dir+"/defects.json";
const recover=process.argv.includes("--recover");
mkdirSync(dir,{recursive:true});
if(live && !recover) assert.ok(!existsSync(path),"Inspect existing paid receipts before dispatch.");
const records=live && !recover?[]:JSON.parse(readFileSync(path,"utf8"));
const defects=[
  ["off_target","The assistant holds a blank call sheet and a blue pen.","The assistant holds a blank call sheet and a green pen."],
  ["leaks_answer","For a 40-minute booking with a 10-minute reset and a 30-minute scene, offer the slot because the 30 remaining minutes fit.","For the same booking and a 31-minute scene, decline because only 30 minutes remain."],
  ["missing_context","A room booking lasts 50 minutes. Reset takes 5 minutes.","The same room booking lasts 50 minutes. Reset takes 10 minutes."]
];
for(const [expected,firstFacts,secondFacts] of defects){
  const session={source:"Offer a rehearsal slot only if the minutes left after the compulsory room reset cover the whole scene. An exact fit qualifies.\nWrite the stage name on the call sheet.",
    goal:"Decide whether to offer the slot.",concepts:[{title:"Offer a rehearsal slot",sourceLine:1,requires:[],history:[],question:"Does an exact fit qualify?",taskType:"Explain"}]};
  session.concepts[0].sourceQuote=session.source.split("\n")[0];
  const exposure={link:{id:"synthetic",index:0,attempt:0},previousTasks:[],principle:"Capacity net of commitments",boundary:"Time remaining after reset"};
  const start=Date.now();
  const saved=records.find(r=>r.expected===expected);
  if(saved) assert.ok(saved.response,"A dispatched request needs receipt reconciliation.");
  const event=saved??{expected,firstFacts,secondFacts,calls:0,status:"started"};
  const dispatch=live && !saved;
  if(dispatch){records.push(event);writeFileSync(path,JSON.stringify(records,null,2));}
  let calls=0;
  await applicationCheck(session,0,exposure,async(instructions,data,schema)=>{
    if(schema.properties.firstFacts) return {sourceLine:1,variable:"case condition",firstFacts,secondFacts};
    calls++;
    if(!dispatch) return event.response;
    event.calls++;event.response=await complete(instructions,data,schema,r=>Object.assign(event,r));return event.response;
  });
  const task=session.concepts[0].nextTask;
  if(live && saved){event.recovery={mode:task.application.mode,reason:task.application.reason,milliseconds:Date.now()-start,calls:0};writeFileSync(path,JSON.stringify(records,null,2)+"\n");}
  if(dispatch){Object.assign(event,{milliseconds:Date.now()-start,mode:task.application.mode,reason:task.application.reason,status:"returned"});writeFileSync(path,JSON.stringify(records,null,2)+"\n");}
  console.log(expected,task.application.mode,task.application.reason);
  assert.equal(task.application.mode,"construct");
  await applicationCheck(session,0,exposure,async()=>assert.fail("Duplicate dispatch"));
  assert.equal(session.concepts[0].nextTask.key,task.key);
  assert.equal(calls,1);
}

// Prospective component check on the frozen, fictional ferry material. The browser covers the HTTP boundary separately.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {analyze,assess} from "../src/learning.js";
import {assemble} from "../src/materials.js";
import {prepareSuppliedCase} from "../src/application.js";
import {complete} from "../src/agentaus.js";
import {goalEvidence} from "../public/targets.js";

const read=p=>JSON.parse(readFileSync(p,"utf8"));
const f=read("experiments/basis17/cases.json").find(c=>c.id==="ferry");
const old=read("experiments/basis17/receipts.json").calls.filter(c=>c.stage==="ferry map" && c.response.status!=="missing");
const file="experiments/supplied-case/receipts.json", answerFile="experiments/supplied-case/answer.txt";
const live=process.argv.includes("--live");
const trace=existsSync(file)?read(file):{synthetic:true,calls:[]};
const save=()=>{if(live)writeFileSync(file,JSON.stringify(trace,null,2)+"\n");};
const s=await analyze({...f,...assemble(f.name,f.source,f.related)},()=>old.shift().response);
const n=s.concepts[0];n.targetChoice="adapt";
async function ask(...args){
  const hash=createHash("sha256").update(JSON.stringify(args)).digest("hex");
  const saved=trace.calls.find(c=>c.hash===hash);
  if(saved){assert.equal(saved.status,"returned");return saved.response;}
  assert.ok(live && trace.calls.length<4,"No additional dispatch allowed");
  const entry={hash,status:"dispatched"};trace.calls.push(entry);save();
  const start=performance.now();
  try{entry.response=await complete(...args,r=>Object.assign(entry,r));entry.status="returned";return entry.response;}
  catch(e){entry.status="failed";entry.error=e.message;throw e;}
  finally{entry.ms=Math.round(performance.now()-start);save();}
}
await prepareSuppliedCase(s,0,ask);
console.log(n.preparedCase.issue??n.nextTask.context);
if(n.preparedCase.issue)assert.equal(n.nextTask.mode,"source");
else {
  assert.equal(n.nextTask.mode,"prepared");
  if(existsSync(answerFile)){
    // Use the original opaque task ID so all assessment envelopes replay byte for byte.
    trace.taskKey??=n.nextTask.key;n.nextTask.key=trace.taskKey;save();
    const answer=readFileSync(answerFile,"utf8").trim();
    await assess(s,0,answer,ask);
    const h=n.history.at(-1);
    assert.equal(h.signal,"reasoned");assert.ok(h.review?.grounded && goalEvidence(n,s.goal).met);
    console.log(JSON.stringify({signal:h.signal,grounded:h.review?.grounded,met:goalEvidence(n,s.goal).met,rationale:h.rationale}));
  }
}

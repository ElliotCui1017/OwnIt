import assert from "node:assert/strict";
import { readFileSync,writeFileSync,mkdirSync,existsSync } from "node:fs";
import { analyze,assess } from "../src/learning.js";
import { reviewEvidence } from "../src/review.js";
import { baseline,openRevisit } from "../src/returning.js";
import { complete } from "../src/agentaus.js";
import { cases,goal } from "../experiments/transfer13/cases.js";
const read=f=>JSON.parse(readFileSync(f,"utf8"));
const original=read("experiments/transfer13/observations.json").stages;
const past=read("experiments/return14/observations.json");
const live=process.argv.includes("--live");
const path=live?".local/review15.json":"experiments/integration15/reviews.json";
if(live)mkdirSync(".local",{recursive:true});
const report=live && !existsSync(path)?{synthetic:true,v14Characters:past.calls[1].inputCharacters,calls:[]}:read(path);
const save=()=>{if(live)writeFileSync(path,JSON.stringify(report,null,2)+"\n");};
const s=await analyze({name:cases.kit[0],source:cases.kit[1],goal},()=>original.find(t=>t.stage==="map-kit").calls[0].response);
s.id="fixture";
const first=original.find(t=>t.stage==="answer-kit");let i=0;
await assess(s,0,first.answer,()=>first.calls[i++].response);
s.concepts[0].history[0].at=past.result.baselineAt;
openRevisit(s,0,baseline(s,0),s,new Date(Date.parse(past.result.baselineAt)+past.result.gapMs));
let positiveInput;
for(const [index,answer] of [past.answer,past.answer.replace("Only 5 remain, less than 6, so I must decline.","Only 5 remain. I can still promise the request for 6 kits because 5 is sufficient.")].entries()){
  if(index)assert.notEqual(answer,past.answer);
  const sample=structuredClone(s);
  const ask=async(instructions,data,schema)=>{
    if(schema.properties.signal)return past.calls[0].response;
    assert.ok(schema.properties.quality);assert.ok(!("answer" in data));
    const chars=JSON.stringify(data).length;
    if(!index)assert.ok(chars<report.v14Characters);
    if(!index)positiveInput=data;
    if(report.calls[index]){assert.equal(report.calls[index].status,"returned","Inspect incomplete dispatch before proceeding.");assert.equal(chars,report.calls[index].characters);return report.calls[index].response;}
    assert.ok(live);
    const row={case:index?"false conclusion":"original contrast",characters:chars,status:"dispatched"};
    report.calls.push(row);save();const start=performance.now();
    try{row.response=await complete(instructions,data,schema,r=>Object.assign(row,r));row.status="returned";return row.response;}
    catch(e){row.status="failed";row.error=e.message;throw e;}
    finally{row.ms=Math.round(performance.now()-start);save();}
  };
  let review;
  if(index){
    review=await reviewEvidence(s.source,positiveInput.task,answer,s.concepts[0].history[0],ask,positiveInput.firstQuestion,undefined,positiveInput.priorExposure);
  }else{
    await assess(sample,0,answer,ask,undefined,undefined,"own",structuredClone(s.concepts[0].history[0]));
    review=sample.concepts[0].history.at(-1).review;
  }
  assert.equal(review.quality,"sound");assert.equal(review.sourceLine,1);
  if(index)assert.notEqual(review.evidence,"supports");else assert.equal(review.evidence,"supports");
}
console.log("PASS",JSON.stringify(report.calls.map(c=>({case:c.case,characters:c.characters,tokens:c.tokens,ms:c.ms,evidence:c.response.evidence}))));

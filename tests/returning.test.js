import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { baseline,openRevisit,revisitResult,dayMs,initActivity,saveFocus,visitRecord } from "../src/returning.js";

const start=new Date("2026-11-01T03:00:00Z");
function original(){
  return {id:"original",goal:"Explain the decision",concepts:[{sourceLine:1,sourceQuote:"rule",question:"Why?",history:[{
    basisSource:"Artifact",basisQuote:"rule",at:start.toISOString(),task:{kind:"Explain",question:"Why?"},goal:"Explain the decision",signal:"reasoned",state:"supported",coached:false
  }]}]};
}
function submit(s,task){
  const entry={at:new Date(+start+4*dayMs).toISOString(),task,goal:s.goal,review:{quality:"sound",sourceLine:1},
    independence:"own",coached:false,signal:"reasoned",state:"supported"};
  s.concepts[0].history.push(entry);delete s.concepts[0].nextTask;return entry;
}
test("the interval ends at opening and recent recorded help resets the observed gap",()=>{
  const s=original(), node=s.concepts[0], ref=baseline(s,0);
  node.coaching=[{at:new Date(+start+2*dayMs).toISOString()}];
  openRevisit(s,0,ref,s,new Date(+start+3*dayMs-1));
  assert.equal(node.nextTask.revisit.gapMs,dayMs-1);
  const task=node.nextTask;openRevisit(s,0,ref,s,new Date(+start+4*dayMs));assert.equal(node.nextTask,task);
  const h=submit(s,task);
  const status=()=>revisitResult(s,0,1,()=>s).status;
  assert.equal(status(),"Independent immediate application");
  h.coached=true;assert.equal(status(),"Practice with assistance");
  h.coached=false;h.independence="help";assert.equal(status(),"Practice with assistance");
  h.independence="own";h.signal="restatement";assert.equal(status(),"Result withheld or incomplete");
  h.signal="reasoned";h.dispute={reason:"Wrong conclusion"};assert.equal(status(),"Evidence pair no longer in scope");
  delete h.dispute;node.history[0].dispute={reason:"Bad original"};assert.equal(status(),"Evidence pair no longer in scope");
});
test("a changed rule, missing provenance or a changed goal cannot ground a version return",()=>{
  const source=original(),s=original();s.id="later";s.concepts[0].history=[];
  const ref=baseline(source,0),diff={decisions:[{action:"carry",origin:ref}]};
  assert.equal(baseline(s,0,{decisions:[{action:"recheck",origin:ref}]}),null);
  openRevisit(s,0,baseline(s,0,diff),source,new Date(+start+dayMs));
  submit(s,s.concepts[0].nextTask);
  const status=(read=()=>source)=>revisitResult(s,0,0,read,diff).status;
  assert.equal(status(),"Independent delayed application");
  assert.equal(status(()=>null),"Evidence pair no longer in scope");
  s.goal="Different responsibility";assert.equal(status(),"Evidence pair no longer in scope");
  s.goal=source.goal;diff.decisions[0].action="verify";assert.equal(status(),"Evidence pair no longer in scope");
});
test("a V1.3 database gains local visit storage without modifying old evidence; timer retries are monotonic and deletion cascades",()=>{
  const db=new DatabaseSync(":memory:");db.exec("PRAGMA foreign_keys=ON;CREATE TABLE sessions(id TEXT PRIMARY KEY,data TEXT NOT NULL)");
  const s=original(),raw=JSON.stringify(s);db.prepare("INSERT INTO sessions VALUES(?,?)").run(s.id,raw);
  initActivity(db);initActivity(db);
  assert.equal(db.prepare("SELECT data FROM sessions").get().data,raw);assert.equal(visitRecord(db,s).tracking,false);
  const visit=randomUUID();
  assert.throws(()=>saveFocus(db,s,{visit,ms:3000}),/Invalid timed visit/);
  s.tracking=true;for(const ms of [1000,4000,500])saveFocus(db,s,{visit,ms});
  const saved=visitRecord(db,s);assert.equal(saved.rows.length,1);assert.equal(saved.focusedMs,4000);
  db.prepare("DELETE FROM sessions WHERE id=?").run(s.id);assert.equal(visitRecord(db,s).rows.length,0);db.close();
});

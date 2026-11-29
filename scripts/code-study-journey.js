import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync,rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";
import { codeStudy } from "../src/code-study.js";
const dir=mkdtempSync(join(tmpdir(),"ownit-source-")),dbPath=join(dir,"trial.sqlite");
let calls=0;
const server=buildServer({offlineReplay:true,dbPath,ask:async(...args)=>{
  assert.equal(++calls,1,"Unexpected provider dispatch");assert.ok(args[2].properties.decisions);
  const [old,current]=[codeStudy.get("queue-v11"),codeStudy.get("queue-v12")];
  // Local contract fixture. No source code or user data leaves this process.
  return {decisions:current.map.concepts.map((n,i)=>({index:i,previous:i,
    relation:i===0?"same":"changed",oldLine:old.map.concepts[i].sourceLine,newLine:n.sourceLine,
    covers:i===0,reason:i===0?"The treatment filter is the same.":"The revision tests evidence on an earlier version."}))};
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let b;
try{
  b=await chromium.launch({channel:"chrome"});const p=await b.newPage({viewport:{width:390,height:844}});
  const errors=[],gets=[];p.on("pageerror",e=>errors.push(e.message));
  p.on("request",r=>{if(r.method()==="GET" && r.url().includes("/api/"))gets.push(new URL(r.url()).pathname);});
  const json=async path=>(await p.request.get(root+path)).json();
  await p.goto(root);await p.locator(".hero").waitFor();assert.equal(await p.locator(".starting-point .actions a").count(),2);
  await p.getByRole("button",{name:"Field guide"}).click();await p.getByRole("link",{name:"Learn OwnIt with OwnIt"}).click();
  await p.locator('[data-chapter="queue-v11"]').click();await p.locator("#answer").waitFor();
  const id=new URL(p.url()).searchParams.get("session"),before=await json("/api/sessions/"+id);
  assert.equal(before.concepts[0].history.length,0);
  await p.locator("#changeGoal").click();assert.ok(await p.locator("#saveGoal").isDisabled());await p.keyboard.press("Escape");
  const same=await p.request.post(root+"/api/sessions/"+id,{headers:{Origin:root},data:{action:"goal",revision:before.revision,goal:" "+before.goal+" "}});
  assert.equal(same.status(),200);assert.deepEqual(await same.json(),before);
  // A clearly synthetic, seeded source-setting observation for the comparison experiment only.
  const db=new DatabaseSync(dbPath),s=JSON.parse(db.prepare("SELECT data FROM sessions WHERE id=?").get(id).data);
  const n=s.concepts[0];
  n.history.push({at:new Date().toISOString(),goal:s.goal,signal:"reasoned",state:"supported",coached:false,
    task:{kind:"Explain",context:"",question:n.question},answer:"Delegated work is excluded: the filter accepts essential or learn, so the unmet target alone cannot add a delegated item.",
    basisSource:"Artifact",basisQuote:n.sourceQuote,rationale:"Synthetic fixture for scoped carry.",lesson:"",quote:"the filter accepts essential or learn"});
  db.prepare("UPDATE sessions SET data=? WHERE id=?").run(JSON.stringify(s),id);db.close();
  await p.goto(root+"/?self=1");await p.locator('[data-chapter="queue-v11"]').click();await p.locator("#changeGoal").waitFor();
  assert.equal(new URL(p.url()).searchParams.get("session"),id);
  await p.getByRole("link",{name:"Back to the OwnIt source path"}).click();await p.locator('[data-chapter="queue-v12"]').click();
  await p.locator("#compare").waitFor();assert.equal(await p.locator("#earlier").inputValue(),id);
  assert.equal(await p.locator("#relationship").inputValue(),"version");assert.equal(calls,0);
  const response=p.waitForResponse(r=>r.request().method()==="POST",{timeout:130000});
  await p.locator("#compare").click();const res=await response,diff=await res.json();assert.equal(res.status(),201,diff.error);
  assert.equal(diff.decisions[0].action,"carry");assert.equal(diff.decisions[0].origin.id,id);
  assert.notEqual(diff.decisions[1].action,"carry");
  await p.locator("#unlink").waitFor();await p.keyboard.press("Escape");
  const current=new URL(p.url()).searchParams.get("session"),updated=await json("/api/sessions/"+current);
  assert.deepEqual(updated.concepts.map(n=>n.history.length),[0,0]);
  await p.locator('button.node[data-node="0"]').click();
  assert.equal(await p.locator("#answer").count(),0);
  await p.getByRole("button",{name:"Try this decision anyway"}).click();
  await p.locator("#answer").waitFor();assert.equal(await p.locator("#answer").inputValue(),"");
  gets.length=0;await p.goto(root);await p.getByRole("heading",{name:"Pick up your work"}).waitFor();
  assert.deepEqual(gets,["/api/return"]);const next=(await json("/api/return")).next;assert.equal(next.id,current);assert.equal(next.index,1);
  gets.length=0;await p.goto(root+"/?session="+current+"&concept=1");await p.locator("#changeGoal").waitFor();
  assert.deepEqual(gets,["/api/sessions/"+current]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.getByRole("link",{name:"Back to the OwnIt source path"}).click();await p.locator('[data-chapter="return-v14"]').click();
  await p.locator("#answer").waitFor();assert.equal(calls,1);assert.equal((await json("/api/code-study")).length,codeStudy.size);
  assert.deepEqual(errors,[]);console.log("PASS · real source path, local resume, unchanged goal, scoped revision comparison, single-request navigation and mobile study.");
}finally{await b?.close();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});}

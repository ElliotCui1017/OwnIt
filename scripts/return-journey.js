import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { existsSync, readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";
import { AppError,complete } from "../src/agentaus.js";
import { cases,goal } from "../experiments/transfer13/cases.js";
import { copyWorkspace } from "./workspace-copy.js";

const live=process.argv.includes("--live");
const receipt=live?".local/return-live.json":"experiments/return14/observations.json";
if(live){mkdirSync(".local",{recursive:true});assert.ok(!existsSync(receipt),"Inspect existing receipts before any new dispatch.");}
const read=path=>JSON.parse(readFileSync(path,"utf8"));
const previous=read("experiments/transfer13/observations.json").stages;
const trace=live?{synthetic:true,simulatedIntervalDays:3,calls:[]}:read(receipt);
const persist=()=>{if(live)writeFileSync(receipt,JSON.stringify(trace,null,2)+"\n");};
const sandbox=mkdtempSync(join(tmpdir(),"ownit-return-"));
const dbPath=join(sandbox,"workspace.sqlite");
const note="Synthetic private diary marker 14.";
const answer="Case A: There are 18 usable kits and 11 already promised, so 7 remain. A request for 6 fits and I can promise it. Case B: Keep stock and request the same, but 13 kits are already promised. Only 5 remain, less than 6, so I must decline.";
let queue=[],phase="seed",count=0;
const server=buildServer({offlineReplay:!live,dbPath,ask:async(...args)=>{
  assert.ok(!JSON.stringify(args).includes(note),"Private diary reached provider");
  if(phase==="seed"){assert.ok(queue.length,"Unexpected provider call");return queue.shift().response;}
  if(phase==="failure") throw new AppError(502,"Synthetic provider outage for recovery test.");
  assert.equal(phase,"return");assert.ok(count<2);
  if(!live) return trace.calls[count++].response;
  const row={status:"dispatched",kind:count++?"review":"grade",inputCharacters:JSON.stringify(args[1]).length};
  trace.calls.push(row);persist();
  const start=performance.now();
  try {row.response=await complete(...args,r=>Object.assign(row,r));row.status="returned";return row.response;}
  catch(e){row.status="failed";row.error=e.message;throw e;}
  finally{row.elapsedMs=Math.round(performance.now()-start);persist();}
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try {
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(12000);
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  async function click(selector,ending,expected=200){
    const waiting=page.waitForResponse(r=>r.request().method()==="POST" && new URL(r.url()).pathname.endsWith(ending),{timeout:180000});
    await page.locator(selector).click();
    const res=await waiting,data=await res.json();assert.equal(res.status(),expected,data.error);return data;
  }
  await page.goto(root+"/?return=1");await page.getByRole("link",{name:/Bring my own work/}).click();
  assert.ok(await page.locator("#trackImport").isChecked());
  await page.locator("#filename").fill(cases.kit[0]);await page.locator("#source").fill(cases.kit[1]);await page.locator("#custom").fill(goal);
  queue=[...previous.find(s=>s.stage==="map-kit").calls];
  const s=await click("#analyze","/api/sessions",201);
  const first=previous.find(s=>s.stage==="answer-kit");
  queue=[...first.calls];await page.locator("#answer").fill(first.answer);
  const initial=await click("#judge","/answers");assert.equal(initial.concepts[0].history[0].signal,"reasoned");
  assert.equal(queue.length,0);
  // Rewrite only this disposable synthetic observation, never the human trial workspace.
  const db=new DatabaseSync(dbPath);
  const saved=JSON.parse(db.prepare("SELECT data FROM sessions WHERE id=?").get(s.id).data);
  saved.created=saved.concepts[0].history[0].at=new Date(Date.now()-3*86400000).toISOString();
  db.prepare("UPDATE sessions SET data=? WHERE id=?").run(JSON.stringify(saved),s.id);db.close();
  const log=async()=> (await page.request.get(root+"/api/visits/"+s.id)).json();
  await page.goto(root+"/?return=1");await page.getByRole("link",{name:"Try a fresh example"}).click();
  await page.locator("#independence").waitFor();
  await page.locator("#timeVisit").click();
  await page.locator("#answer").fill(answer);
  await page.locator("#visitRecord").click();
  await page.locator("#visitText").fill(note);await click("#saveVisit","/"+s.id);
  await page.getByText(note,{exact:true}).waitFor();await page.keyboard.press("Escape");
  await page.locator("#independence").selectOption("own");
  phase="failure";await click("#judge","/answers",502);
  await page.reload();assert.equal(await page.locator("#answer").inputValue(),answer);
  assert.equal(await page.locator("#independence").inputValue(),"own");
  phase="return";
  const checked=await click("#judge","/answers");
  const result=checked.revisits[0].results.at(-1);
  if(live){trace.result=result;trace.answer=answer;persist();}
  assert.equal(count,2);
  assert.equal(result.status,"Independent delayed application");
  await page.getByText(/Independent delayed application/).first().waitFor();
  await page.goto(root);await page.getByRole("heading",{name:"Pick up your work"}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const journal=await log();assert.ok(journal.focusedMs>0);assert.ok(journal.waitMs>=0);if(live)assert.ok(journal.waitMs>0);
  assert.equal(journal.rows.filter(r=>r.kind==="answer").at(-1).calls,2);
  assert.ok(journal.rows.some(r=>r.detail==="request failed"));
  assert.equal(journal.notes[0].text,note);
  await copyWorkspace(dbPath,join(sandbox,"backup"));await copyWorkspace(join(sandbox,"backup"),join(sandbox,"restored"));
  await assert.rejects(copyWorkspace(dbPath,join(sandbox,"restored")),/existing workspace/);
  const restored=new DatabaseSync(join(sandbox,"restored"),{readOnly:true});
  assert.equal(JSON.parse(restored.prepare("SELECT data FROM sessions WHERE id=?").get(s.id).data).visitNotes[0].text,note);
  assert.equal(restored.prepare("SELECT count(*) AS n FROM activity").get().n,journal.rows.length);restored.close();
  if(!live){
    // Reopen the identical import without mapping it, then carry the original source-setting evidence into a revision.
    phase="seed";
    await page.goto(root+"/?import=1");await page.locator("#filename").fill(cases.kit[0]);
    await page.locator("#source").fill(cases.kit[1]);await page.locator("#custom").fill(goal);
    assert.equal((await click("#analyze","/api/sessions")).id,s.id);
    await page.goto(root);await page.getByRole("link",{name:"Add a revision"}).click();
    await page.waitForFunction(expected=>document.querySelector("#custom")?.value===expected,goal);
    assert.ok(await page.locator("#trackImport").isChecked());
    await page.locator("#filename").fill(cases.v2[0]);await page.locator("#source").fill(cases.v2[1]);
    queue=[...previous.find(t=>t.stage==="map-v2").calls];const revised=await click("#analyze","/api/sessions",201);
    queue=[...previous.find(t=>t.stage==="compare-v2").calls];const diff=await click("#compare","/"+revised.id,201);
    assert.equal(diff.decisions[0].action,"carry");assert.equal(diff.decisions[0].origin.attempt,0);
    await click('[data-use="0"]',"/"+revised.id);
    const revisedLog=await (await page.request.get(root+"/api/visits/"+revised.id)).json();
    assert.equal(revisedLog.rows.filter(r=>r.kind==="reuse").length,1);
    const home=await (await page.request.get(root+"/api/return")).json();
    const duplicateRevision=await page.request.post(root+"/api/sessions",{headers:{Origin:root},data:{
      name:cases.v2[0],source:cases.v2[1],goal,previousId:s.id,relationship:"version",resumeExact:true
    }});
    assert.equal(duplicateRevision.status(),200);assert.equal((await duplicateRevision.json()).id,revised.id);
    assert.deepEqual(home.current.map(item=>item.id),[revised.id]);assert.equal(home.next?.index,1);
    const restoredServer=buildServer({dbPath:join(sandbox,"restored"),ask:()=>{throw Error("Unexpected provider call");}});
    restoredServer.listen(0,"127.0.0.1");await once(restoredServer,"listening");
    try {
      const restoredURL="http://127.0.0.1:"+restoredServer.address().port;
      const again=await (await page.request.get(restoredURL+"/api/sessions/"+s.id)).json();
      assert.equal(again.revisits[0].results[0].status,result.status);
      assert.equal(again.concepts[0].history[0].answer,first.answer);
    }finally{await new Promise(resolve=>restoredServer.close(resolve));}
  }
  assert.deepEqual(errors,[]);if(live){trace.verified=true;persist();}
  console.log("PASS · returned via Chrome, voluntary check, private note, failure and draft recovery, timed focus, durable original answer and restored workspace.");
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));rmSync(sandbox,{recursive:true,force:true});}

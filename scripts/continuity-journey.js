import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";
import { complete } from "../src/agentaus.js";

const paid=process.argv[2]==="--live";
const base=JSON.parse(readFileSync(paid?".local/continuity-live/run.json":"experiments/continuity/observations.json","utf8"));
const file=paid?".local/continuity-live/journey.json":"experiments/continuity/journey.json";
if(paid) assert.ok(!existsSync(file),"Inspect previously dispatched calls before repeating this journey.");
const trace=paid?{synthetic:true,calls:[]}:JSON.parse(readFileSync(file,"utf8"));
const save=()=>{if(paid) writeFileSync(file,JSON.stringify(trace,null,2)+"\n");};
const stage=name=>base.stages.find(e=>e.stage===name);
let queue=[], operation;
const dispatch=async (...args)=>{
  if(queue.length) return queue.shift();
  if(!paid) throw Error("Replay response missing");
  assert.ok(["answer-retry","full-diff"].includes(operation));
  const receipt={operation,status:"dispatched"};trace.calls.push(receipt);save();
  receipt.response=await complete(...args,r=>Object.assign(receipt,r));
  receipt.status="returned";save();return receipt.response;
};
const server=buildServer({offlineReplay:!paid,ask:dispatch});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try {
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:390,height:848}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(200000);
  const post=async(selector)=>{
    const result=page.waitForResponse(r=>r.request().method()==="POST" && r.url().startsWith(root+"/api/"));
    await page.locator(selector).click();const res=await result;const data=await res.json();assert.ok(res.ok(),data.error);
    return data;
  };
  const replay=name=>{operation=name;queue=stage(name).calls.map(c=>c.response);};
  function liveOrRecorded(name){
    operation=name;queue=paid?[]:trace.calls.filter(c=>c.operation===name).map(c=>c.response);
  }
  const goal="Explain and operate the release and retry decisions for this desk.";
  const original="A batch may be released only if two different reviewers have signed it. Duplicate signatures by one reviewer count once.\nA failed scan goes to the retry tray immediately.";
  async function fill(name,source){
    await page.locator("#filename").fill(name);await page.locator("#source").fill(source);await page.locator("#custom").fill(goal);
    return post("#analyze");
  }
  await page.goto(root+"/?import=1");replay("map-desk");await fill("Desk A",original);
  replay("answer-desk");await page.locator("#answer").fill(stage("answer-desk").answer);await post("#judge");
  await page.locator("button.node[data-node='1']").click();
  const initialQuestion=await page.locator("#current-question").innerText();
  assert.equal(initialQuestion,stage("map-desk").calls[0].response.concepts[1].question);
  const response="Move the item to the retry tray as soon as its scan fails. The failure itself triggers that move, so the operator does not wait for another scan.";
  if(paid){trace.beforeJudgment={initialQuestion,response};save();}
  liveOrRecorded("answer-retry");await page.locator("#answer").fill(response);
  const learned=await post("#judge");assert.equal(learned.concepts[1].history[0].signal,"reasoned");
  await page.locator("#profileNav").click();await page.getByText(/No open learn-now decisions/).waitFor();await page.keyboard.press("Escape");
  await page.locator("#continuity").click();await page.getByRole("link",{name:"Import a new version of this work"}).click();
  replay("map-revision");const revised=await fill("Desk A, revision",original.split("\n")[0]+"\nA failed scan goes to the retry tray only on the second failure. After the first failure, keep it at the scanner.");
  await page.locator("#compare").waitFor();assert.equal(await page.locator("#relationship").inputValue(),"version");
  liveOrRecorded("full-diff");const diff=await post("#compare");
  await page.locator("#unlink").waitFor();
  assert.deepEqual(diff.decisions.map(r=>r.action),["carry","recheck"]);
  assert.equal(diff.decisions[1].oldAnswer,response);
  await page.keyboard.press("Escape");await page.reload();
  await page.locator("#profileNav").click();await page.getByRole("heading",{name:"Next learning action"}).waitFor();
  const profile=await (await page.request.get(root+"/api/profile")).json();
  assert.deepEqual(profile.actions.map(a=>a.index),[1]);assert.equal(profile.journal.length,2);
  const evidenceLink=page.locator("#dialogBody a[href*='#attempt-']").first();
  await evidenceLink.locator("xpath=ancestor::details[1]").locator("summary").click();
  await evidenceLink.click();
  await page.locator(".evidence:focus").waitFor();
  assert.equal(await page.locator(".evidence:focus blockquote").first().innerText(),profile.journal[0].answer);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  if(paid){Object.assign(trace,{learned,revised,diff,profile,status:"saved"});save();}
  // Local recourse removes the old record and its derived comparison in this disposable workspace.
  const removed=await page.request.post(root+"/api/sessions/"+learned.id,{headers:{Origin:root},data:{action:"delete",revision:learned.revision}});
  assert.equal(removed.status(),200);
  assert.equal(await (await page.request.get(root+"/api/continuity/"+revised.id)).json(),null);
  assert.equal((await (await page.request.get(root+"/api/profile")).json()).journal.length,0);
  if (!paid) {
    // Recreate the initial single-answer profile for the cross-artifact traces.
    await page.goto(root+"/?import=1"); replay("map-desk");
    const source=await fill("Desk A",original);
    replay("answer-desk");await page.locator("#answer").fill(stage("answer-desk").answer);await post("#judge");
    for (const [id,name,excerpt] of [
      ["caption","Caption desk","A caption may be published only if two distinct editors approve. Repeated approvals from one editor count once.\nThe validator logs each approval."],
      ["stamp","Stamp desk","A batch may be released after two signatures. Signatures are counted per event, even if the same reviewer signs twice.\nA failed scan goes to the retry tray immediately."]
    ]) {
      await page.goto(root+"/?import=1");replay("map-"+id);const s=await fill(name,excerpt);
      await page.locator("#continuity").click();
      await page.locator("#earlier").selectOption(source.id);
      replay("compare-"+id);const report=await post("#compare");
      assert.ok(["verify","recheck"].includes(report.decisions[0].action));
      await page.locator("#unlink").waitFor();await page.keyboard.press("Escape");
      await page.goto(root+"/?session="+s.id+"&concept=0");
      await page.getByRole("button",{name:/Save practice answer/}).waitFor();
      replay("fresh-"+id);
      const fallback=await post("#fresh");
      assert.equal(fallback.concepts[0].nextTask.application.mode,"construct");
      assert.equal(queue.length,0);
      await page.locator("#continuity").click();
      const resumed=await post("[data-apply='0']");
      assert.equal(resumed.concepts[0].nextTask.key,fallback.concepts[0].nextTask.key);
    }
  }
  const posts=[];
  page.on("request",r=>{if(r.method()==="POST") posts.push(r.url());});
  await page.goto(root+"/?changes=1");
  await page.getByRole("heading",{name:"What did the learner actually show?"}).waitFor();
  for (const heading of ["What needs attention after the edit?","Would the old answer count for caption approval?","What if one reviewer signs twice?"]) {
    await page.locator("#forward").click();
    await page.getByRole("heading",{name:heading}).waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
  console.log("PASS · two baseline goals covered, manual revision, scoped carry, changed retry, profile, reload and cascading deletion.");
}catch(e){if(paid){trace.error=e.message;save();}throw e;}
finally{await browser?.close();server.close();}

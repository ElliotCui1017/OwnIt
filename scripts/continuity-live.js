import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";
import { complete, configured } from "../src/agentaus.js";

const [stage, indexText, answer] = process.argv.slice(2);
const cases = {
  desk: ["Desk A", "A batch may be released only if two different reviewers have signed it. Duplicate signatures by one reviewer count once.\nA failed scan goes to the retry tray immediately."],
  revision: ["Desk A, revision", "A batch may be released only if two different reviewers have signed it. Duplicate signatures by one reviewer count once.\nA failed scan goes to the retry tray only on the second failure. After the first failure, keep it at the scanner."],
  caption: ["Caption desk", "A caption may be published only if two distinct editors approve. Repeated approvals from one editor count once.\nThe validator logs each approval."],
  stamp: ["Stamp desk", "A batch may be released after two signatures. Signatures are counted per event, even if the same reviewer signs twice.\nA failed scan goes to the retry tray immediately."]
};
const goal = "Explain and operate the release and retry decisions for this desk.";
const [operation, id] = (stage ?? "").split("-");
assert.ok(Object.hasOwn(cases,id) && ["map","answer","compare","fresh","fresh2"].includes(operation));
assert.ok(configured());
const dir = resolve(".local","continuity-live");
mkdirSync(dir,{recursive:true});
const file=resolve(dir,"run.json");
const log = existsSync(file) ? JSON.parse(readFileSync(file,"utf8")) : { synthetic:true, sessions:{}, stages:[] };
assert.ok(!log.stages.some(s=>s.stage===stage),"Inspect the existing stage before any new paid call");
const event = {stage,calls:[],status:"started"};
log.stages.push(event);
const save = ()=>writeFileSync(file,JSON.stringify(log,null,2)+"\n");
save();
const server = buildServer({dbPath:resolve(dir,"synthetic.sqlite"),ask: async (...args)=>{
  const call={status:"dispatched"}; event.calls.push(call); save();
  try {
    const response=await complete(...args,receipt=>Object.assign(call,receipt));
    Object.assign(call,{status:"returned",response});save();return response;
  } catch(e){Object.assign(call,{status:"failed",error:e.message});save();throw e;}
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try {
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:id==="stamp"?390:1280,height:880}});
  page.setDefaultTimeout(220000);
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  const index=Number(indexText ?? 0);
  await page.goto(root+(operation==="map"?"/?import=1":"/?session="+log.sessions[id]+"&concept="+index));
  const post=async (selector)=>{
    const result=page.waitForResponse(r=>r.request().method()==="POST" && r.url().startsWith(root+"/api/sessions"));
    await page.locator(selector).click();
    const r=await result;const data=await r.json();assert.ok(r.ok(),data.error);return data;
  };
  if(operation==="map"){
    await page.locator("#filename").fill(cases[id][0]);
    await page.locator("#source").fill(cases[id][1]);
    await page.locator("#custom").fill(goal);
    const s=await post("#analyze");log.sessions[id]=s.id;
    console.log(s.concepts.map((n,i)=>[i,n.title,n.question,n.plan.target]));
  }else if(operation==="compare"){
    await page.locator("#continuity").click();await page.locator("#earlier").selectOption(log.sessions.desk);
    await page.locator("#relationship").selectOption(id==="revision"?"version":"artifact");
    const diff=await post("#compare");
    await page.locator("#unlink").waitFor();
    event.diff=diff;console.log(diff.decisions.map(r=>[r.index,r.relation,r.action,r.reason]));
    await page.reload();await page.locator("#continuity").click();await page.locator("#unlink").waitFor();
    assert.equal(await page.locator("[data-open-decision]").count(),diff.decisions.length);
    event.mobileFits=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  }else if(operation.startsWith("fresh")){
    const s=await post("#fresh"); event.task=s.concepts[index].nextTask;console.log(event.task);
  }else{
    event.question=await page.locator("#current-question").innerText();event.answer=answer;save();
    await page.locator("#answer").fill(answer);
    const s=await post("#judge");event.reading=s.concepts[index].history.at(-1);
    console.log(event.reading.signal,event.reading.state,event.reading.rationale);
  }
  await page.goto(root+"/?session="+log.sessions[id]+"&concept="+index);
  await page.locator("#continuity").waitFor();
  await page.locator("#profileNav").click();
  await page.getByRole("heading",{name:"Next learning action"}).waitFor();
  event.profile=await (await page.request.get(root+"/api/profile")).json();
  assert.deepEqual(errors,[]);
  event.status="saved";
}catch(e){event.status="failed";event.error=e.message;throw e;}
finally{save();await browser?.close();server.close();}

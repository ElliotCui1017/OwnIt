import assert from "node:assert/strict";
import {once} from "node:events";
import {readFileSync} from "node:fs";
import {chromium} from "playwright-core";
import {buildServer} from "../src/server.js";

const read=file=>JSON.parse(readFileSync(file,"utf8"));
const f=read("experiments/basis17/cases.json")[0];
const receipts=read("experiments/basis17/receipts.json").calls;
const previous=read("experiments/context16/observations.json").calls;
const old=read("experiments/context16/cases.json");
let queue=[],calls=0,hold;
const server=buildServer({ask:async (_i,data)=>{
  assert.ok(!JSON.stringify(data).includes("LOCAL_EXCLUDED"));
  const reply=queue.shift();assert.ok(reply,"Unexpected provider call");calls++;
  if(hold)await hold;
  return structuredClone(reply);
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try{
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(10000);
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  async function fill(name,source,goal,related){
    await page.goto(root+"/?import=1");
    await page.getByRole("button",{name:"Clear draft"}).click();
    await page.locator("#filename").fill(name);await page.locator("#source").fill(source);
    await page.locator("#custom").fill(goal);
    if(related.length)await page.locator("#materialEditor summary").click();
    for(const [label,text,include=true] of related){
      await page.locator("[data-add]").click();
      const row=page.locator("[data-rows] section").last();
      await row.getByLabel("Source label").fill(label);await row.getByLabel("Related excerpt").fill(text);
      if(!include)await row.locator("[data-include]").uncheck();
    }
  }
  async function permit(scoped=false){
    const dialog=page.locator("dialog:has([data-allow])");
    await dialog.locator("summary").click();assert.ok(!(await dialog.locator("pre").innerText()).includes("LOCAL_EXCLUDED"));
    if(scoped)await dialog.locator("[data-scope]").check();
    const el=await dialog.elementHandle();await dialog.locator("[data-allow]").click();
    await page.waitForFunction(e=>!e.isConnected,el);
  }
  if(process.argv.includes("--context16")){
    for(const stage of ["missing","conflict"]){
      const related=[["Studio notes",old.studio]];
      if(stage==="conflict")related.push(["Current print rule",old.policy],["Second current rule",old.conflict]);
      if(stage==="missing")related.push(["Private note","LOCAL_EXCLUDED",false]);
      await fill(old.name,old.main,old.goal,related);
      queue=[previous.find(c=>c.stage===stage).response];await page.locator("#analyze").click();await permit(true);
      await page.locator("#error").waitFor();assert.match(await page.locator("#error").innerText(),/context|conflict/i);
      assert.equal(await page.locator("#source").inputValue(),old.main);
    }
    console.log("V1.6 missing and conflicting source receipts stop the scoped import before mapping.");
  }else if(process.argv.includes("--supplied")){
    const ferry=read("experiments/basis17/cases.json")[1];
    const checked=read("experiments/supplied-case/receipts.json").calls.map(c=>c.response);
    // An excluded source and the local tracking choice survive a tab reload.
    await fill("Draft", "Unsaved fictional material", "Explain the first rule", [["Scratch", "LOCAL_EXCLUDED", false]]);
    await page.setViewportSize({width:320,height:810});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.setViewportSize({width:390,height:844});
    await page.locator("#trackImport").check();
    await page.reload();
    assert.equal(await page.locator("#source").inputValue(),"Unsaved fictional material");
    assert.equal(await page.locator("#custom").inputValue(),"Explain the first rule");
    assert.equal(await page.getByLabel("Related excerpt").inputValue(),"LOCAL_EXCLUDED");
    assert.equal(await page.locator("[data-include]").isChecked(),false);
    assert.equal(await page.locator("#trackImport").isChecked(),true);
    await page.getByRole("button",{name:"Clear draft"}).click();
    await page.reload();
    assert.equal(await page.locator("#source").inputValue(),"");
    assert.equal(await page.locator("[data-rows] section").count(),0);
    await fill(ferry.name,ferry.source,ferry.goal,[]);
    queue=receipts.filter(r=>r.stage==="ferry map" && r.response.status!=="missing").map(r=>r.response);
    await page.locator("#analyze").click();await permit(true);await page.locator("#answer").waitFor();
    assert.equal(await page.evaluate(()=>sessionStorage.getItem("ownit-import/new")),null);
    await page.locator("#briefVisit").check();
    await page.locator("#depth").click();await page.locator('[data-target="adapt"]').click();
    queue=checked.slice(0,2);
    await page.locator("#prepared").click();await permit();await permit();
    await page.getByText(checked[0].secondFacts,{exact:false}).last().waitFor();
    const answer=readFileSync("experiments/supplied-case/answer.txt","utf8").trim();
    await page.locator("#answer").fill(answer);await page.reload();
    assert.equal(await page.locator("#answer").inputValue(),answer);
    assert.equal(await page.locator("#briefVisit").isChecked(),true);
    queue=checked.slice(2);await page.locator("#judge").click();await permit();await permit();
    await page.getByText("You can finish this visit here.",{exact:false}).last().waitFor();
    await page.goto(root);await page.getByText(/You can stop here/).waitFor();
    await page.getByRole("link",{name:"Apply this to other work"}).click();
    await page.getByRole("heading",{name:"Apply earlier learning to new work"}).waitFor();
    assert.equal(await page.locator("#source").inputValue(),"");
    assert.equal(await page.locator("#custom").inputValue(),ferry.goal);
    assert.equal(calls,6);assert.equal(queue.length,0);
    console.log("Mobile Chrome: brief visit, four scoped case/answer previews, supplied inputs, draft restore, stopping and related-work handoff.");
  }else{
    const map=receipts.filter(r=>r.stage==="kiln map").map(r=>r.response);
    await fill(f.name,f.source,f.goal,[...f.related.map(r=>[r.label,r.text]),["Local scratch","LOCAL_EXCLUDED",false]]);
    await page.locator("#analyze").click();await page.locator("[data-cancel]").click();await page.locator("#error").waitFor();assert.equal(calls,0);
    let release;
    hold=new Promise(resolve=>{release=resolve;});queue=[map[0]];
    await page.locator("#analyze").click();await permit(true);
    await page.getByRole("button",{name:"Stop before mapping"}).click();
    await page.getByText("Stopped the upcoming map.").waitFor();release();hold=null;
    await page.locator("#error").waitFor();assert.equal(calls,1);
    queue=[...map];await page.locator("#analyze").click();await permit(true);
    await page.locator("#answer").waitFor();assert.equal(calls,3);
    assert.equal(await page.locator("#current-question").innerText(),"What would you decide here, and why?");
    await page.locator("#answer").fill(f.answer);
    queue=receipts.filter(r=>r.stage==="kiln answer").map(r=>r.response);
    await page.locator("#judge").click();await permit();await permit();
    await page.locator(".goal-met").waitFor();
    await page.locator("#askTutor").click();await page.locator("#tutorQuestion").fill(f.tutor);
    queue=[receipts.find(r=>r.stage==="kiln tutor").response];
    await page.locator("#sendHelp").click();await permit();await page.locator(".tutor .worked").waitFor();
    const before=calls;
    await page.locator("#fresh").click();await page.locator("#answer").fill(f.own);await page.reload();
    assert.equal(await page.locator("#answer").inputValue(),f.own);
    await page.locator("#summary").click();assert.ok((await page.locator("#dialogBody").innerText()).includes(f.answer));
    assert.equal(calls,before);assert.equal(queue.length,0);
    console.log("Mobile Chrome: exclusion, cancel, revoke, one-preview import, ordinary answer, supported goal, tutor, local example, draft restore and evidence summary.");
  }
  assert.deepEqual(errors,[]);
}finally{await browser?.close();await new Promise(r=>server.close(r));}

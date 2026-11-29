import assert from "node:assert/strict";
import {once} from "node:events";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {chromium} from "playwright-core";
import {buildServer} from "../src/server.js";
import {complete} from "../src/agentaus.js";

const fixtures=JSON.parse(readFileSync(new URL("../experiments/intent/cases.json",import.meta.url)));
const receiptsFile=new URL("../experiments/intent/requests.json",import.meta.url);
const receipts=existsSync(receiptsFile)?JSON.parse(readFileSync(receiptsFile)):[];
const live=process.argv.includes("--live");
const alternatives=process.argv.includes("--check-alternatives");
assert.ok(!(alternatives && live));
const save=()=>writeFileSync(receiptsFile,JSON.stringify(receipts,null,2)+"\n");
const journeys=[];
let expected,approved;
const server=buildServer({ask:async(instruction,data,schema)=>{
  assert.deepEqual(data,approved);
  assert.deepEqual(data,{goal:expected.goal});
  assert.ok(schema.properties.phrases);
  approved=null;
  const prior=receipts.find(r=>r.id===expected.id);
  if(prior){assert.equal(prior.status,"returned");return prior.response;}
  assert.ok(live && receipts.length<6 && !receipts.some(r=>r.status==="dispatched"));
  const row={id:expected.id,goal:data.goal,status:"dispatched"};
  receipts.push(row);save();
  const start=performance.now();
  try{
    row.response=await complete(instruction,data,schema,({tokens,model,finish})=>Object.assign(row,{tokens,model,finish}));
    row.status="returned";return row.response;
  }catch(error){row.status="failed";row.error=error.message;throw error;}
  finally{row.ms=Math.round(performance.now()-start);save();}
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try{
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:390,height:850}});
  const dialog=page.locator("dialog:has([data-allow])");
  for(const trial of fixtures.cases){
    expected=trial;
    if(receipts.find(r=>r.id===trial.id && r.status==="failed"))continue;
    await page.goto(root+"/?scan=1");
    await page.locator("#files").setInputFiles(Object.entries(fixtures.folders[trial.folder]).map(([name,s])=>({name,mimeType:"text/plain",buffer:Buffer.from(s)})));
    await page.locator("#scanName").fill("Synthetic "+trial.id);
    await page.locator("#scanGoal").fill(trial.goal);await page.locator("#suggest").click();
    const before=await page.locator("[data-proposal] [data-part] summary").allTextContents();
    const abstained=await page.locator("#confirmPlan").isDisabled();
    await page.locator("[data-refine]").evaluate(el=>{el.open=true;});
    await page.locator("[data-hints]").click();await dialog.waitFor();
    approved=JSON.parse(await dialog.locator("pre").textContent());
    assert.deepEqual(approved,{goal:trial.goal});
    assert.equal(await dialog.locator("[data-scope]").count(),0);
    await dialog.locator("[data-allow]").click();
    await page.waitForFunction(()=>document.querySelector("[data-clue]")?.value || document.querySelector("#error"));
    if(await page.locator("#error").count()){
      journeys.push({id:trial.id,abstained,error:await page.locator("#error").innerText()});continue;
    }
    await page.locator("[data-search]").click();
    assert.equal(await page.locator("[data-goal]").inputValue(),trial.goal);
    const journey={id:trial.id,before:abstained?[]:before,
      after:await page.locator("[data-part] summary").allTextContents(),preview:false};
    journeys.push(journey);
    if(await page.locator("#confirmPlan").isDisabled()){journey.after=[];continue;}
    if(alternatives && trial.required.length){
      const required=trial.required.map(g=>fixtures.groups[g]);
      await page.locator("[data-compare] summary").first().click();
      const cards=page.locator("[data-compare] div.block");
      let selection=-1;
      for(let i=0;i<await cards.count();i++){
        const sample=await cards.nth(i).innerText();
        if(required.every(([_file,...terms])=>terms.some(t=>sample.includes(t)))){selection=i;break;}
      }
      assert.ok(selection>=0,"No candidate shows a source witness for each required decision");
      if(selection)await cards.nth(selection).locator("[data-use]").click();
      journey.selection=selection+1;
    }
    await page.locator("#confirmPlan").click();await page.locator("[data-unit]").waitFor();
    const id=new URL(page.url()).searchParams.get("project");
    const project=await (await fetch(root+"/api/projects/"+id)).json();
    const recipe=project.units[0].recipe;
    await page.locator("[data-map]").first().click();await dialog.waitFor();
    const data=JSON.parse(await dialog.locator("pre").textContent());
    assert.equal(data.goal,trial.goal);
    const lines=data.numberedSource.split("\n").map(s=>s.replace(/^\d+ \| /,"")).join("\n");
    for(const part of recipe.parts)assert.ok(lines.includes(part.text.trim()));
    if(alternatives)for(const group of trial.required){
      const [path,...terms]=fixtures.groups[group];
      assert.ok(terms.every(t=>recipe.parts.some(p=>p.path===path && p.text.includes(t))));
    }
    await dialog.locator("[data-cancel]").click();await page.locator("#error").waitFor();
    journey.preview=true;
  }
  assert.equal((await (await fetch(root+"/api/workspace")).json()).sessions.length,0);
  if(live)writeFileSync(new URL("../experiments/intent/journeys.json",import.meta.url),JSON.stringify(journeys,null,2)+"\n",{flag:"wx"});
  console.table(journeys.map(j=>({id:j.id,preview:j.preview,selection:j.selection,error:j.error})));
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}

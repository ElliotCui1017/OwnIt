import assert from "node:assert/strict";
import {once} from "node:events";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {chromium} from "playwright-core";
import {buildServer} from "../src/server.js";
import {complete} from "../src/agentaus.js";

// Follow up the unedited, sufficient business-rule default. This is a selected
// positive case, separate from the prospective six-way search comparison.
const fixtures=JSON.parse(readFileSync(new URL("../experiments/intent/cases.json",import.meta.url)));
const {goal}=fixtures.cases.find(c=>c.id==="fare-alt");
const files=fixtures.folders.handbook;
const numberedSource=files["operations.md"].split("\n").slice(1,4).map((s,i)=>(i+1)+" | "+s).join("\n");
const envelope={name:"operations.md",goal,numberedSource};
const file=new URL("../experiments/intent/study.json",import.meta.url);
const trace=existsSync(file)?JSON.parse(readFileSync(file)):{calls:[]};
const live=process.argv.includes("--live");
const save=()=>{if(live)writeFileSync(file,JSON.stringify(trace,null,2)+"\n");};
let approved=false;
const server=buildServer({ask:async(instruction,data,schema)=>{
  assert.ok(approved);approved=false;assert.deepEqual(data,envelope);
  const stage=Object.keys(schema.properties)[0];
  const cached=trace.calls.find(c=>c.stage===stage);
  if(cached){assert.equal(cached.status,"returned");return cached.response;}
  assert.ok(live && ["status","concepts"].includes(stage) && trace.calls.length<2 && trace.calls.every(c=>c.status==="returned"));
  const row={stage,status:"dispatched"};trace.calls.push(row);save();
  const start=performance.now();
  try{
    row.response=await complete(instruction,data,schema,({tokens,model,finish})=>Object.assign(row,{tokens,model,finish}));
    row.status="returned";return row.response;
  }catch(e){row.status="failed";row.error=e.message;throw e;}
  finally{row.ms=Math.round(performance.now()-start);save();}
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try{
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage();
  await page.goto(root+"/?scan=1");
  await page.locator("#files").setInputFiles(Object.entries(files).map(([name,s])=>({name,mimeType:"text/plain",buffer:Buffer.from(s)})));
  await page.locator("#scanName").fill("Synthetic work handbook");await page.locator("#scanGoal").fill(goal);
  await page.locator("#suggest").click();await page.locator("#confirmPlan").click();
  await page.locator("[data-unit]").waitFor();
  const route=root+"/api/projects/"+new URL(page.url()).searchParams.get("project");
  await page.locator("[data-unit] [data-map]").click();
  for(const purpose of ["Check whether the chosen sources","Map decisions and their source basis"]){
    const dialog=page.locator("dialog:has([data-allow])").filter({has:page.locator(".purpose",{hasText:purpose})});
    await dialog.waitFor();
    assert.deepEqual(JSON.parse(await dialog.locator("pre").textContent()),envelope);
    approved=true;
    await dialog.locator("[data-allow]").click();
  }
  await page.locator("#answer").waitFor();
  const {units}=await (await fetch(route)).json();
  const session=await (await fetch(root+"/api/sessions/"+units[0].session)).json();
  assert.equal(session.goal,goal);assert.ok(session.concepts.every(n=>!n.history.length));
  const rules=session.concepts.flatMap(n=>n.basis.rules);
  trace.opened={goal,parts:units[0].recipe.parts.map(({path,start,end})=>({path,start,end})),
    rules,attempts:0};save();console.log(JSON.stringify(trace.opened));
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}

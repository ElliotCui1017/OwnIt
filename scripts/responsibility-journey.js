import assert from "node:assert/strict";
import {once} from "node:events";
import {createHash} from "node:crypto";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {chromium} from "playwright-core";
import {buildServer} from "../src/server.js";
import {complete} from "../src/agentaus.js";

// Only the frozen public email package and scripted test data can reach the provider.
const rootDir=resolve(process.argv[2]), live=process.argv.includes("--live");
const file="experiments/responsibility/receipts.json";
const read=()=>JSON.parse(readFileSync(file,"utf8"));
const trace=existsSync(file)?read():{source:"CPython 3.14.6 email",synthetic:true,calls:[],failures:[]};
const save=()=>{if(live)writeFileSync(file,JSON.stringify(trace,null,2)+"\n");};
const hash=data=>createHash("sha256").update(data).digest("hex");
const raw=readFileSync(join(rootDir,"encoders.py"));
assert.equal(hash(raw),"cc09bd113246fd8084162298948bdf64c3684ed2c8780f03814c7897ce32dca3");
const expected=raw.toString("utf8").replaceAll("\r","").split("\n").slice(46,61).join("\n");
const numbered=expected.split("\n").map((s,i)=>(i+1)+" | "+s).join("\n");
const goal="Explain how the message encoder chooses a 7bit or 8bit transfer label.";
const previews=[];
const server=buildServer({ask:async(instructions,data,schema)=>{
  const serialized=JSON.stringify(data);
  assert.equal(serialized,previews.shift(),"Only dispatch the exact approved preview");
  const key=hash(JSON.stringify([instructions,data,schema]));
  const previous=trace.calls.find(c=>c.key===key);
  if(previous){assert.equal(previous.status,"returned");return structuredClone(previous.response);}
  assert.ok(live && trace.calls.length<8 && !trace.calls.some(c=>c.status==="dispatched"),"No new dispatch");
  const row={stage:Object.keys(schema.properties)[0],key,status:"dispatched"};
  trace.calls.push(row);save();
  const start=performance.now();
  try {
    row.response=await complete(instructions,data,schema,({tokens,model,finish})=>Object.assign(row,{tokens,model,finish}));
    row.status="returned";return row.response;
  }catch(e){row.status="failed";row.error=e.message;throw e;}
  finally{row.ms=Math.round(performance.now()-start);save();}
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
const get=async p=>(await fetch(root+p)).json();
let browser,page;
try {
  browser=await chromium.launch({channel:"chrome"});
  page=await browser.newPage();page.setDefaultTimeout(30000);
  async function allow(){
    const dialog=page.locator("dialog:has([data-allow])");
    const data=JSON.parse(await dialog.locator("pre").textContent());
    assert.equal(data.numberedSource??data.artifact,numbered);
    if(data.name)assert.equal(data.name,"encoders.py");
    if(data.goal)assert.equal(data.goal,trace.unit.goal);
    previews.push(JSON.stringify(data));
    const el=await dialog.elementHandle();
    await dialog.locator("[data-allow]").click();await page.waitForFunction(e=>!e.isConnected,el);
  }
  await page.goto(root+"/?scan=1");
  await page.locator("#folder").setInputFiles(rootDir);
  await page.waitForFunction(()=>!document.querySelector("#suggest").disabled);
  await page.locator("#scanGoal").fill(goal);await page.locator("#suggest").click();
  // A historical response may be replayed only for its original request.
  if(!live)await page.locator("[data-goal]").fill(trace.unit.goal);
  await page.locator("#confirmPlan").click();await page.locator("[data-unit]").waitFor();
  const route="/api/projects/"+new URL(page.url()).searchParams.get("project");
  const [unit]=(await get(route)).units;
  const [part]=unit.recipe.parts;
  assert.equal(unit.recipe.parts.length,1);assert.equal(part.text,expected);
  assert.equal((await get("/api/workspace")).sessions.length,0);
  trace.unit={goal:unit.recipe.goal,path:part.path,start:part.start,end:part.end,hash:part.hash};save();
  await page.locator("[data-unit] [data-map]").click();await allow();await allow();
  await page.locator("#answer").waitFor();
  const sessionId=(await get(route)).units[0].session;
  const session=()=>get("/api/sessions/"+sessionId);
  const initial=await session();trace.map=initial.concepts.map(n=>({title:n.title,rules:n.basis.rules,target:n.plan.target,treatment:n.plan.treatment}));save();
  if(!process.argv.includes("--through-map")){
    await page.locator("#askTutor").click();await page.locator("#tutorQuestion").fill("How does checking the decoded bytes help choose a header, and what happens when there is no payload?");
    await page.locator("#sendHelp").click();await allow();await page.locator(".tutor .worked").waitFor();
    assert.equal((await session()).concepts[0].history.length,0);
    await page.locator("#fresh").click();await page.waitForFunction(()=>!document.querySelector("#fresh"));
    const answer=readFileSync("experiments/responsibility/synthetic-answer.txt","utf8").trim();
    await page.locator("#answer").fill(answer);await page.locator("#judge").click();await allow();await allow();
    await page.locator(".feedback").waitFor();
    const latest=await session(),h=latest.concepts[0].history.at(-1);
    assert.ok(h && h.answer===answer && h.goal===unit.recipe.goal && !h.coached && h.review?.grounded && h.review?.quote);
    await page.getByRole("link",{name:"Back to project path"}).click();
    await page.locator("[data-unit]").waitFor();
    const result=(await get(route)).units[0];
    trace.result={task:h.task.kind,mode:h.task.mode,state:h.state,signal:h.signal,coached:h.coached,grounded:h.review.grounded,
      decisions:result.decisions.map(({title,met,state,target})=>({title,met,state,target})),stop:await page.getByText(/You can stop for this path/).isVisible()};
    save();assert.ok(trace.result.stop);
    if(!live && process.argv.includes("--record-replay"))writeFileSync("experiments/responsibility/replay.json",JSON.stringify({providerCalls:0,...trace.result},null,2)+"\n");
  }
  console.log(JSON.stringify({map:trace.map,result:trace.result,calls:trace.calls.length}));
}catch(e){
  const detail=page?await page.locator("#error").textContent({timeout:500}).catch(()=>""):"";
  if(live)trace.failures.push({after:trace.calls.length,error:e.message.split("\n")[0],detail});save();throw e;
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}

import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { existsSync,mkdirSync,readFileSync,writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";
import { complete } from "../src/agentaus.js";

const read=p=>JSON.parse(readFileSync(p,"utf8"));
const recovery=process.argv.includes("--recovery");
const holdout=recovery || process.argv.includes("--holdout"),live=process.argv.includes("--live");
const f=read("experiments/context16/"+(holdout?"holdout":"cases")+".json");
const file=recovery ? (live?".local/context16-recovery.json":"experiments/context16/recovery.json") : live ? (holdout?".local/context16-holdout.json":".local/context16-verified.json") : "experiments/context16/"+(holdout?"holdout-results":"observations")+".json";
if(live)mkdirSync(".local",{recursive:true});
const trace=existsSync(file)?read(file):{synthetic:true,calls:[],outcomes:{}};
function save(){if(live)writeFileSync(file,JSON.stringify(trace,null,2)+"\n");}
const archives=["initial","strict-first","combined","split","holdout-results"].map(name=>({name,calls:read("experiments/context16/"+name+".json").calls}));
const sentinel="LOCAL_ONLY_STAGE_NOTE_16";
let stage,observed=0;
const server=buildServer({ask:async(...args)=>{
  const wire=JSON.stringify(args);assert.ok(!wire.includes(sentinel));assert.ok(!wire.includes("src/returning.js"));
  const hash=createHash("sha256").update(wire).digest("hex");
  const kind=Object.keys(args[2].properties).join(",");
  const prior=trace.calls.find(c=>c.stage===stage && c.hash===hash);
  observed++;
  if(prior){assert.equal(prior.status,"returned","Inspect incomplete dispatch");return prior.response;}
  if(recovery && stage==="fresh register answer"){
    const saved=trace.calls.find(c=>c.stage===stage && c.kind===kind);
    if(saved){
      assert.ok(!live,"A source-example response was already dispatched. Use its local replay.");
      // This original receipt predates stable local task IDs. Match its fixed question, actual input and schema.
      const input=args[1],sample=read("experiments/context16/recovery-answer.json");
      assert.equal(input.task.question,sample.question);assert.equal(input.task.context,sample.context);
      assert.equal(input.answer ?? input.answerSegments.map(s=>s.text).join(" "),sample.answer);
      assert.ok(input.numberedSource.includes(f.policy));assert.ok(input.task.learnerExample);
      assert.equal(saved.status,"returned");return saved.response;
    }
  }
  if(live){
    for(const archive of archives){
      const compatible=archive.calls.find(c=>c.stage===stage && c.status==="returned" && c.hash===hash);
      if(compatible){trace.calls.push({...compatible,replayedFrom:archive.name});save();return compatible.response;}
    }
  }
  assert.ok(live,"Missing frozen response: "+stage);assert.ok(trace.calls.length<9,"Experiment call limit");
  const c={stage,kind,hash,chars:JSON.stringify(args[1]).length,status:"dispatched"};trace.calls.push(c);save();
  const start=performance.now();
  try{c.response=await complete(...args,r=>Object.assign(c,r));c.status="returned";return c.response;}
  catch(e){c.status="failed";c.error=e.message;throw e;}finally{c.ms=Math.round(performance.now()-start);save();}
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try {
  browser=await chromium.launch({channel:"chrome"});
  const p=await browser.newPage({viewport:{width:420,height:900}});p.setDefaultTimeout(18000);
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(()=>{
    window.ownitStudyReplies=[];
    const original=window.fetch;
    window.fetch=async (...args)=>{
      const r=await original(...args);
      if(r.headers.get("content-type")?.startsWith("application/x-ndjson")){
        void r.clone().text().then(text=>window.ownitStudyReplies.push(text));
      }
      return r;
    };
  });
  async function fill(parts){
    await p.goto(root+"/?import=1");await p.locator("#filename").fill(f.name);await p.locator("#source").fill(f.main);
    await p.locator("#custom").fill(f.goal);await p.locator("#materialEditor summary").click();
    for(const [label,text,include=true] of parts){
      await p.locator("[data-add]").click();const row=p.locator("[data-rows] section").last();
      await row.getByLabel("Source label").fill(label);await row.getByLabel("Related excerpt").fill(text);
      if(!include)await row.locator("[data-include]").uncheck();
    }
  }
  async function act(selector,choices){
    const start=await p.evaluate(()=>window.ownitStudyReplies.length);
    const pending=p.waitForResponse(r=>r.request().method()==="POST" && r.url().startsWith(root+"/api/sessions"),{timeout:130000});
    await p.locator(selector).click();
    await pending;
    for(let i=0;i<choices.length;i++){
      await p.waitForFunction(start=>document.querySelector("dialog [data-allow]") || window.ownitStudyReplies.length>start,start,{timeout:130000});
      if(await p.evaluate(n=>window.ownitStudyReplies.length>n,start))break;
      const modal=p.locator('dialog:has([data-allow])');
      await modal.locator("summary").click({timeout:130000});
      assert.ok(!(await modal.locator("pre").innerText()).includes(sentinel));
      const opened=await modal.elementHandle();
      await modal.locator(choices[i]?"[data-allow]":"[data-cancel]").click();
      await p.waitForFunction(el=>!el.isConnected,opened);
    }
    await p.waitForFunction(n=>window.ownitStudyReplies.length>n,start,{timeout:130000});
    const records=(await p.evaluate(n=>window.ownitStudyReplies[n],start)).trim().split("\n").map(s=>JSON.parse(s));
    await p.waitForFunction(()=>document.querySelector("main")?.getAttribute("aria-busy")!=="true");
    return {final:records.at(-1),permits:records.filter(r=>r.preview).map(r=>r.preview.id)};
  }
  if(holdout){
    stage="absent register";await fill([["Packing notes",f.studio]]);
    const missing=await act("#analyze",[true]);
    trace.outcomes.missing=missing.final;save();assert.equal(missing.final.status,422);
    assert.match(missing.final.body.error,/register/i);
    stage="with register";await fill([["Packing notes",f.studio],["Delegation register",f.policy]]);
    const full=await act("#analyze",[true,true]);
    trace.outcomes.full={status:full.final.status,error:full.final.body.error};save();assert.equal(full.final.status,201,full.final.body.error);
    const s=full.final.body;
    const index=s.concepts.findIndex(n=>n.basisLines.includes(7) && /rout|recipient|notice|receiv/i.test(n.title+" "+n.question));
    assert.ok(index>=0);await p.locator('button.node[data-node="'+index+'"]').click();
    stage="holdout answer";await p.locator("#answer").fill(f.expected);
    const result=await act("#judge",[true,true]);assert.equal(result.final.status,200,result.final.body.error);
    const h=result.final.body.concepts[index].history.at(-1);
    trace.outcomes.answer={question:s.concepts[index].question,signal:h.signal,basis:h.review?.basisLines};save();
    if(!recovery && (live || h.signal==="reasoned")){
      assert.equal(h.signal,"reasoned");assert.ok(h.review.grounded);assert.ok(h.review.basisLines.includes(2) && h.review.basisLines.includes(7));
    }else{
      // The first blind run missed its positive acceptance target. Regression must preserve the veto.
      assert.equal(h.firstSignal,"reasoned");assert.equal(h.signal,"unscorable");assert.equal(h.review.grounded,false);
      assert.match(h.rationale,/source heading/);
    }
    if(recovery){
      stage="fresh register check";
      const refreshed=await act("#fresh",[true]);assert.equal(refreshed.final.status,200,refreshed.final.body.error);
      const task=refreshed.final.body.concepts[index].nextTask;
      trace.outcomes.fresh={context:task.context,question:task.question};save();
      const ownResponse=p.waitForResponse(r=>r.request().method()==="POST" && r.url()===root+"/api/sessions/"+s.id);
      const before=observed;await p.locator("#sourceExample").click();
      const sourceExample=(await (await ownResponse).json()).concepts[index].nextTask;assert.equal(sourceExample.learnerExample,true);assert.equal(observed,before);
      const answerFile="experiments/context16/recovery-answer.json";
      assert.ok(existsSync(answerFile),"Inspect the generated task before composing a synthetic response.");
      const scripted=read(answerFile);assert.equal(scripted.question,sourceExample.question);assert.equal(scripted.context,sourceExample.context);
      stage="fresh register answer";await p.locator("#answer").fill(scripted.answer);
      const judged=await act("#judge",[true,true]);assert.equal(judged.final.status,200,judged.final.body.error);
      const reading=judged.final.body.concepts[index].history.at(-1);
      trace.outcomes.freshReading={signal:reading.signal,grounded:reading.review?.grounded,basis:reading.review?.basisLines,coached:reading.coached};save();
      assert.equal(reading.signal,"reasoned");assert.equal(reading.coached,false);assert.equal(reading.review?.grounded,true);
      assert.deepEqual(judged.final.body.concepts[index].history.map(x=>x.signal),["unscorable","reasoned"]);
    }
    assert.deepEqual(errors,[]);console.log("Blind register workflow · missing authority stopped, full map opened, first assessment: "+h.signal+(recovery?", source-based recovery: "+trace.outcomes.freshReading.signal:""));
  }else{
  const studio=["Studio notes",f.studio],rule=["Current print rule",f.policy];
  stage="missing";await fill([studio,["Private scratch",sentinel,false]]);
  const denied=await act("#analyze",[false]);assert.equal(denied.final.status,409);assert.equal(observed,0);
  assert.equal((await p.request.post(root+"/api/sharing/"+denied.permits[0],{headers:{Origin:root},data:{allow:true}})).status(),409);
  const missing=await act("#analyze",[true]);trace.outcomes.missing=missing.final.body.error??"unexpected map";save();assert.equal(missing.final.status,422);
  stage="conflict";await fill([studio,rule,["Second current rule",f.conflict]]);
  const conflict=await act("#analyze",[true]);trace.outcomes.conflict=conflict.final.body.error??"unexpected map";save();assert.equal(conflict.final.status,422);
  stage="full";await fill([studio,rule,["Poster quotation",f.memo]]);
  const full=await act("#analyze",[true,true]);trace.outcomes.full={status:full.final.status,error:full.final.body.error};save();assert.equal(full.final.status,201,full.final.body.error);
  const s=full.final.body;
  const policy=s.materials.find(m=>m.label==="Current print rule");
  const ix=s.concepts.findIndex(n=>n.basisLines.some(l=>l>=policy.start && l<=policy.end) && /release|print|dispatch|eligib/i.test(n.title+" "+n.question));
  assert.ok(ix>=0);await p.locator('button.node[data-node="'+ix+'"]').click();
  stage="answer";await p.locator("#answer").fill(f.answer);
  const judged=await act("#judge",[true,true]);assert.equal(judged.final.status,200,judged.final.body.error);
  const h=judged.final.body.concepts[ix].history.at(-1);
  trace.outcomes.answer={question:s.concepts[ix].question,signal:h.signal,coached:h.coached,basis:h.review?.basisLines};save();
  stage="teach";await p.locator("#askTutor").click();await p.locator("#tutorQuestion").fill(f.question);
  const taught=await act("#sendHelp",[true]);trace.outcomes.teach=taught.final.status;save();
  assert.equal(missing.final.status,422);assert.match(missing.final.body.error,/Ink-7/i);
  assert.equal(conflict.final.status,422);assert.match(conflict.final.body.error,/conflict/i);
  assert.equal(h.signal,"reasoned");assert.equal(h.coached,false);assert.ok(h.review.grounded);
  assert.equal(taught.final.status,200,taught.final.body.error);
  const t=taught.final.body.concepts[ix].coaching.at(-1);
  assert.match(t.explanation,/Ink-7|print desk/i);assert.match(t.explanation,/studio|font/i);
  const studioSource=s.materials.find(m=>m.label===studio[0]);
  assert.ok(t.basisLines.some(l=>l>=studioSource.start && l<=studioSource.end));assert.ok(t.basisLines.some(l=>l>=policy.start && l<=policy.end));
  assert.ok(!t.explanation.includes("ORCHID"));assert.equal((await (await p.request.get(root+"/api/workspace")).json()).sessions.length,1);
  assert.ok(!JSON.stringify(s).includes(sentinel));
  assert.ok(h.review.basisLines.includes(3) && h.review.basisLines.includes(7));
  const before=observed;
  await fill([studio,rule,["Poster quotation",f.memo]]);
  const cached=p.waitForResponse(r=>r.request().method()==="POST" && r.url()===root+"/api/sessions");
  await p.locator("#analyze").click();
  assert.equal((await (await cached).json()).id,s.id);assert.equal(observed,before);
  await p.goto(root+"/?import=1&previous="+s.id+"&kind=version");
  await p.waitForFunction(()=>document.querySelector("[data-rows]")?.children.length===3);
  assert.equal(await p.locator("#source").inputValue(),f.main);
  assert.equal(await p.locator("#custom").inputValue(),f.goal);
  assert.equal(await p.getByLabel("Related excerpt").nth(1).inputValue(),f.policy);
  await p.goto(root+"/?import=1&context=ownit");
  await p.getByLabel("Related excerpt").waitFor();
  const sourceText=await p.locator("#source").inputValue(), inputText=await p.getByLabel("Related excerpt").inputValue();
  assert.match(sourceText,/function revisitResult/);assert.match(inputText,/function lastExposure/);assert.match(inputText,/const dayMs/);
  assert.equal(observed,before);
  assert.deepEqual(errors,[]);console.log("PASS · excluded local material, canceled/expired permission, missing authority, conflicting rules, scoped teaching, independent answer and reviewed basis.");
  }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}

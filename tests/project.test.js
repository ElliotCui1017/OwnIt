import {createHash} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { buildServer } from "../src/server.js";
import { pathUnits, affectedUnits, nextProjectUnit } from "../public/project-view.js";

test("project routes select prerequisite units and locate shared sources without opening a session", async t => {
  const app=await start();
  t.after(app.close);
  const {units}=await app.get("/api/projects/ownit");
  const route=focus=>pathUnits(units,focus).map(u=>u.key);
  assert.deepEqual(route("privacy"),["architecture","privacy"]);
  assert.deepEqual(route("history"),["architecture","assessment","history"]);
  assert.deepEqual(route("languages"),["architecture","privacy","provider","languages"]);
  assert.equal(route("").length,6);
  assert.deepEqual(affectedUnits(units,"src/agentaus.js"),{direct:["provider","languages"],dependent:[]});
  assert.deepEqual(affectedUnits(units,"public/targets.js"),{direct:["assessment"],dependent:["history"]});
  assert.equal((await app.get("/api/workspace")).sessions.length,0);
  for (const u of units) {
    const s=await app.post("/api/sessions",{codeStudy:u.chapter});
    assert.equal(s.concepts.length,2);
    assert.ok(s.source.length<4000);
    assert.ok(s.concepts.every(n=>!n.history.length && s.source.split("\n")[n.sourceLine-1]===n.sourceQuote));
    assert.equal((await app.post("/api/sessions",{codeStudy:u.chapter})).id,s.id);
  }
});

test("a project links the saved comparison and withdraws exactly its original evidence", async () => {
  const dir=mkdtempSync(join(tmpdir(),"ownit-project-"));
  const dbPath=join(dir,"path.sqlite");
  let app=await start(dbPath);
  try {
    const j=JSON.parse(readFileSync(new URL("../experiments/continuity/journey.json",import.meta.url),"utf8"));
    const fixture=new DatabaseSync(dbPath);
    try {
      for(const s of [j.learned,j.revised]) fixture.prepare("INSERT INTO sessions VALUES (?,?)").run(s.id,JSON.stringify(s));
      fixture.prepare("INSERT INTO comparisons VALUES (?,?,?)").run(j.revised.id,j.learned.id,JSON.stringify(j.diff));
    } finally {fixture.close();}
    const p=await app.post("/api/projects",{name:"Operate the desk"});
    const path="/api/projects/"+p.id;
    const added=await app.post(path,{action:"add",session:j.learned.id});
    const unit=added.units[0].key;
    assert.equal(added.units[0].successors[0].id,j.revised.id);
    const version=await app.post(path,{action:"revision",unit,previous:j.learned.id,session:j.revised.id});
    const [same,changed]=version.units[0].decisions;
    assert.equal(same.ref.id,j.learned.id);
    assert.equal(same.ref.at,j.learned.concepts[0].history[0].at);
    assert.ok(same.met);
    assert.equal(changed.action,"recheck");
    assert.equal(changed.met,false);
    assert.deepEqual(version.units[0].next,[1,1]);
    const old="/api/sessions/"+j.learned.id, current="/api/sessions/"+j.revised.id;
    await app.post(old,{action:"dispute",revision:j.learned.revision,index:0,attempt:0,reason:"Fixture withdrawal"});
    const reading=async()=> (await app.get(path)).units[0];
    assert.equal((await reading()).decisions[0].ref,null);
    assert.equal((await reading()).decisions[0].met,false);
    await app.post(old,{action:"dispute",revision:(await app.get(old)).revision,index:0,attempt:0,restore:true});
    await app.post(current,{action:"depth",revision:(await app.get(current)).revision,index:0,target:"adapt"});
    assert.equal((await reading()).decisions[0].met,false);
    await app.close(); app=await start(dbPath);
    assert.equal((await reading()).session,j.revised.id);
    await app.post(old,{action:"delete",revision:(await app.get(old)).revision});
    assert.ok((await reading()).decisions.every(d=>!d.met && !d.ref));
    await app.post(current,{action:"delete",revision:(await app.get(current)).revision});
    assert.equal((await reading()).missing,true);
    assert.deepEqual((await reading()).decisions,[]);
  } finally { await app.close(); rmSync(dir,{recursive:true,force:true}); }
});

test("short visits select a manageable ready decision across units while respecting prerequisite order",()=>{
  const unit=(key,requires,state,small)=>{
    const action={index:0,core:true,changed:false,prerequisite:false,small,state,unlocks:0};
    return {key,requires,session:key,missing:false,changedGoal:false,priorities:[action,action]};
  };
  const path=[unit("foundation",[],"misconception",false), unit("other",[],"unverified",true), unit("downstream",["foundation"],"misconception",true)];
  assert.equal(nextProjectUnit(path,false).key,"foundation");
  assert.equal(nextProjectUnit(path,true).key,"other");
  path[0].priorities=[null,null];
  assert.equal(nextProjectUnit(path,true).key,"downstream");
});


test("confirmed source versions hold stale evidence until a matching diff and a dependency review", async()=>{
  const dir=mkdtempSync(join(tmpdir(),"ownit-source-versions-")),dbPath=join(dir,"test.sqlite");
  const app=await start(dbPath);
  try{
    const j=JSON.parse(readFileSync(new URL("../experiments/continuity/journey.json",import.meta.url),"utf8"));
    const part=(path,text)=>({path,hash:createHash("sha256").update(text).digest("hex"),start:1,end:text.split("\n").length,text});
    const old=part("one/rules.txt",j.learned.source), revised=part(old.path,j.revised.source), other=part("two/rules.txt","The second desk uses a different rule.");
    const unit=(key,parts,requires=[])=>({key,title:key,parts,requires,goal:j.learned.goal,missing:[]});
    const p=await app.post("/api/projects",{name:"Operate both desks",plan:[unit("a",[old]),unit("b",[other]),unit("c",[other],["a","b"])]});
    const path="/api/projects/"+p.id;
    j.learned.id=(await app.get(path)).units[0].recipe.requestId;
    j.diff.previousId=j.learned.id;
    const fixture=new DatabaseSync(dbPath);
    try{
      for(const s of [j.learned,j.revised]){
        s.name=old.path;
        s.materials=[{label:old.path,start:1,end:s.source.split("\n").length}];
        fixture.prepare("INSERT INTO sessions VALUES (?,?)").run(s.id,JSON.stringify(s));
      }
      fixture.prepare("INSERT INTO comparisons VALUES (?,?,?)").run(j.revised.id,j.learned.id,JSON.stringify(j.diff));
    }finally{fixture.close();}
    let state=await app.get(path);
    const act=async(action,body)=>app.post(path,{action,stamp:state.stamp,...body});
    const input=await act("prepare",{unit:"a"});
    assert.ok(!input.resumeExact);
    const separate=await app.post("/api/projects",{name:"Separate responsibility",plan:[unit("a",[old])]});
    const separatePath="/api/projects/"+separate.id;
    const separatePlan=await app.get(separatePath);
    const separateInput=await app.post(separatePath,{action:"prepare",unit:"a",stamp:separatePlan.stamp});
    assert.notEqual(separateInput.requestId,input.requestId);
    await assert.rejects(app.post(separatePath,{action:"bind",unit:"a",requestId:separateInput.requestId,session:j.learned.id}));
    state=await act("bind",{unit:"a",requestId:input.requestId,session:j.learned.id});
    const stale=state.stamp;
    state=await act("rescan",{rows:[{key:"a",parts:[revised]},{key:"b",parts:[other]},{key:"c",parts:[other]}]});
    assert.ok(state.units[0].sourceReview && state.units[0].decisions[0].ref);
    assert.ok(!state.units[1].sourceReview && state.units[2].dependencyReview);
    await assert.rejects(app.post(path,{action:"acceptSources",stamp:stale,unit:"a"}));
    await assert.rejects(act("reviewDependency",{unit:"c"}));
    await assert.rejects(act("acceptSources",{unit:"a"}));
    await assert.rejects(act("dependencies",{unit:"a",requires:["c"]}));
    const current=await act("prepare",{unit:"a"});
    await assert.rejects(act("bind",{unit:"a",requestId:current.requestId,session:j.learned.id}));
    // Replay the measured successor under the new unit-specific request ID.
    const replayDb=new DatabaseSync(dbPath);
    try {
      j.revised.id=current.requestId;j.diff.currentId=current.requestId;
      replayDb.prepare("INSERT INTO sessions VALUES (?,?)").run(j.revised.id,JSON.stringify(j.revised));
      replayDb.prepare("INSERT INTO comparisons VALUES (?,?,?)").run(j.revised.id,j.learned.id,JSON.stringify(j.diff));
    }finally{replayDb.close();}
    state=await act("bind",{unit:"a",requestId:current.requestId,session:j.revised.id});
    assert.equal(state.units[0].observation.candidate,j.revised.id);
    state=await act("revision",{unit:"a",previous:j.learned.id,session:j.revised.id});
    assert.ok(!state.units[0].sourceReview);
    assert.deepEqual(state.units[0].decisions.map(d=>d.action),["carry","recheck"]);
    assert.equal(state.units[0].decisions[0].ref.id,j.learned.id);
    state=await act("reviewDependency",{unit:"c"});
    assert.ok(!state.units[2].sourceReview);
    state=await act("rescan",{rows:[{key:"a",parts:[null]},{key:"b",parts:[other]},{key:"c",parts:[other]}]});
    assert.equal(state.units[0].session,j.revised.id);
    await assert.rejects(act("prepare",{unit:"a"}));
  }finally{await app.close();rmSync(dir,{recursive:true,force:true});}
});

async function start(dbPath) {
  const server=buildServer({dbPath,ask:()=>assert.fail("Unexpected provider request")});
  server.listen(0,"127.0.0.1"); await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port;
  return {
    get:async path=>(await fetch(base+path)).json(),
    post:async(path,input)=>{
      const response=await fetch(base+path,{method:"POST",headers:{"Content-Type":"application/json",Origin:base},body:JSON.stringify(input)});
      const data=await response.json(); assert.ok(response.ok,data.error); return data;
    },
    close:()=>new Promise(resolve=>server.close(resolve))
  };
}

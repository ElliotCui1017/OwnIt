import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { assemble,sameSupportingContext,materialBasis,checkScope } from "../src/materials.js";
import { analyze,assess } from "../src/learning.js";
import { buildServer } from "../src/server.js";
const read=f=>JSON.parse(readFileSync(f,"utf8"));
const f=read("experiments/context16/cases.json");
const trace=read("experiments/context16/initial.json");
const packed=assemble(f.name,f.main,[{label:"Studio notes",text:f.studio},{label:"Current print rule",text:f.policy},{label:"Poster quotation",text:f.memo}]);
test("source line identities survive serialization; headings and ambiguous labels cannot ground evidence",()=>{
  assert.deepEqual(assemble("one","a\r\nb").materials,[{label:"one",start:1,end:2}]);
  assert.throws(()=>assemble("x","main",[{label:" x",text:"other"}]),/distinct/);
  assert.equal(materialBasis([1],packed.materials,packed.source),false);
  assert.ok(materialBasis([3,7],packed.materials,packed.source));
  assert.throws(()=>checkScope({status:"missing",finding:"The decision depends on a separate authority.",needed:"The referenced definition."}),{status:422});
});
test("version carry requires the supporting context even when the primary code and anchor are unchanged",()=>{
  const n={basisLines:[2,7]};
  const changed=assemble(f.name,f.main,[{label:"Studio notes",text:f.studio},{label:"Current print rule",text:f.conflict},{label:"Poster quotation",text:f.memo}]);
  assert.ok(sameSupportingContext(n,n,packed,structuredClone(packed)));
  assert.equal(sameSupportingContext(n,n,packed,changed),false);
  assert.equal(sameSupportingContext({},n,{source:f.main},packed),false);
});
test("a favorable second reading citing only part of a mapped decision is withheld",async()=>{
  const m=structuredClone(trace.calls.find(c=>c.stage==="full").response);
  const ref=line=>({line,quote:packed.source.split("\n")[line-1]});
  m.concepts[0].basis={rules:[ref(7),ref(m.concepts[0].sourceLine)],facts:[ref(3)],method:"decide",interpretation:"Use the named policy."};
  const s=await analyze({...packed,name:f.name,goal:f.goal},(_i,_d,schema)=>schema.properties.status ? m.context : {concepts:[m.concepts[0]]});
  const grade=trace.calls.find(c=>c.stage==="answer").response;
  const review={...trace.calls.filter(c=>c.stage==="answer")[1].response,basisLines:[7]};
  await assess(s,0,f.answer,(_i,_d,schema)=>schema.properties.signal?grade:review);
  assert.equal(s.concepts[0].history[0].signal,"unscorable");assert.equal(s.concepts[0].history[0].review.grounded,false);
});
test("approving the scope check cannot also authorize mapping",async()=>{
  const requests=[];
  const server=buildServer({ask:async(_instruction,_data,schema)=>{
    requests.push(Object.keys(schema.properties));
    return {status:"sufficient",finding:"Both inputs and the rule are provided.",needed:""};
  }});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const root="http://127.0.0.1:"+server.address().port;
  const post=(path,data)=>fetch(root+path,{method:"POST",headers:{Origin:root,"Content-Type":"application/json","X-OwnIt-Preview":"1"},body:JSON.stringify(data)});
  try{
    const importResponse=await post("/api/sessions",{name:"Desk",source:"Print three paper copies after approval.",goal:"Explain the quantity."});
    const reader=importResponse.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer="";
    async function next(){
      while(!buffer.includes("\n")){const chunk=await reader.read();assert.equal(chunk.done,false);buffer+=chunk.value;}
      const end=buffer.indexOf("\n"), value=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);return value;
    }
    const first=(await next()).preview;
    assert.equal((await post("/api/sharing/"+first.id,{allow:true})).status,200);
    const second=(await next()).preview;assert.notEqual(second.id,first.id);
    assert.equal((await post("/api/sharing/"+second.id,{allow:false})).status,200);
    assert.equal((await next()).status,409);assert.deepEqual(requests,[["status","finding","needed"]]);
    assert.equal((await (await fetch(root+"/api/workspace")).json()).sessions.length,0);
    await reader.cancel();
  }finally{await new Promise(resolve=>server.close(resolve));}
});
test("imports require a fresh local approval at the provider boundary; sensitive material is caught locally",async()=>{
  let sent=0;
  const server=buildServer({ask:()=>{sent++;throw Error("Unexpected provider dispatch");}});
  server.listen(0,"127.0.0.1");await once(server,"listening");const root="http://127.0.0.1:"+server.address().port;
  const post=(path,data,preview=false)=>fetch(root+path,{method:"POST",headers:{Origin:root,"Content-Type":"application/json",...(preview?{"X-OwnIt-Preview":"1"}:{})},body:JSON.stringify(data)});
  try{
    const input={name:"Draft",source:"The desk requires two approvals.",goal:"Explain the rule"};
    assert.equal((await post("/api/sessions",{...input,shareConfirmed:true,offlineReplay:true})).status,428);
    const warning=await post("/api/sessions",{...input,source:"A synthetic placeholder: "+"sk-"+"z".repeat(22)},true);
    assert.equal(warning.status,400);
    const res=await post("/api/sessions",input,true);const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer="";while(!buffer.includes("\n"))buffer+=(await reader.read()).value;
    const preview=JSON.parse(buffer.split("\n")[0]).preview;
    assert.match(preview.data.numberedSource,/two approvals/);assert.equal(sent,0);
    assert.equal((await post("/api/sharing/"+preview.id,{allow:false})).status,200);
    assert.equal((await post("/api/sharing/"+preview.id,{allow:true})).status,409);
    await reader.cancel();
    assert.equal(sent,0);assert.equal((await (await fetch(root+"/api/workspace")).json()).sessions.length,0);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

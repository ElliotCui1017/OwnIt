import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {once} from "node:events";
import {buildServer} from "../src/server.js";
import {complete} from "../src/agentaus.js";

const live=process.argv.includes("--live");
const file="experiments/basis17/receipts.json";
const cases=JSON.parse(readFileSync("experiments/basis17/cases.json","utf8"));
const trace=existsSync(file)?JSON.parse(readFileSync(file,"utf8")):{synthetic:true,calls:[],outcomes:[]};
const save=()=>{if(live)writeFileSync(file,JSON.stringify(trace,null,2)+"\n");};
let stage;
const server=buildServer({ask:async (...args)=>{
  const hash=createHash("sha256").update(JSON.stringify(args)).digest("hex");
  const saved=trace.calls.find(r=>r.stage===stage && r.hash===hash);
  if(saved){
    assert.equal(saved.status,"returned","A dispatch is unresolved or failed; inspect the receipt.");
    return saved.response;
  }
  assert.ok(live,"Missing frozen reply for "+stage);
  assert.ok(trace.calls.length<12,"Dispatch limit");
  const receipt={stage,hash,status:"dispatched",chars:JSON.stringify(args[1]).length};
  trace.calls.push(receipt);save();
  const start=performance.now();
  try{
    receipt.response=await complete(...args,m=>Object.assign(receipt,m));
    receipt.status="returned";return receipt.response;
  }catch(e){receipt.status="failed";receipt.error=e.message;throw e;}
  finally{receipt.ms=Math.round(performance.now()-start);save();}
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
const post=(path,data)=>fetch(root+path,{method:"POST",headers:{Origin:root,"Content-Type":"application/json","X-OwnIt-Preview":"1"},body:JSON.stringify(data)});
async function action(name,path,input){
  stage=name;
  const res=await post(path,input);
  if(!res.headers.get("content-type")?.includes("ndjson")){
    const body=await res.json();assert.ok(res.ok,body.error);return body;
  }
  let buffer="",last;
  for await(const chunk of res.body.pipeThrough(new TextDecoderStream())){
    buffer+=chunk;
    const records=buffer.split("\n");buffer=records.pop();
    for(const record of records){
      const msg=JSON.parse(record);
      if(msg.preview){
        assert.ok(!JSON.stringify(msg.preview.data).includes("src/returning"));
        const r=await post("/api/sharing/"+msg.preview.id,{allow:true});assert.equal(r.status,200);
      }else last=msg;
    }
  }
  assert.ok(last?.status<400,last?.body?.error);return last.body;
}
const outcomes=[];
try{
  for (const f of cases.filter(c=>!process.argv.includes("--ferry") || c.id==="ferry")){
    try{
      let s=await action(f.id+" map","/api/sessions",{name:f.name,source:f.source,goal:f.goal,related:f.related});
      const path="/api/sessions/"+s.id, index=0;
      const n=s.concepts[index],out={id:f.id,title:n.title,basis:n.basis,first:n.nextTask};
      outcomes.push(out);
      if(f.id==="ferry"){
        s=await action("ferry depth",path,{action:"depth",index,revision:s.revision,target:"adapt"});
        s=await action("ferry own contrast",path,{action:"fresh",index,revision:s.revision});
        out.changed=s.concepts[index].nextTask;
      }
      const opened=s;
      s=await action(f.id+" answer",path+"/answers",{revision:s.revision,index,answer:f.id==="ferry"?f.own:f.answer});
      const h=s.concepts[index].history.at(-1);
      out.answer={signal:h.signal,grounded:h.review?.grounded,lines:h.review?.basisLines,coached:h.coached,rationale:h.rationale};
      if(f.id==="kiln"){
        // Independent in-memory session for the counterclaim; reuse exactly matching map receipts.
        const copy=await action("kiln map","/api/sessions",{name:f.name,source:f.source,goal:f.goal,related:f.related});
        assert.deepEqual(copy.concepts,opened.concepts);
        const wrong=await action("kiln wrong","/api/sessions/"+copy.id+"/answers",{revision:copy.revision,index,answer:f.wrong});
        out.wrong=wrong.concepts[index].history.at(-1).signal;
        s=await action("kiln tutor",path,{revision:s.revision,index,action:"coach",request:f.tutor});
        out.teaching=s.concepts[index].coaching.at(-1);
      }
    }catch(e){outcomes.push({id:f.id,error:e.message});}
  }
}finally{
  if(live){trace.outcomes.push(outcomes);save();}
  console.log(JSON.stringify(outcomes,null,2));await new Promise(r=>server.close(r));
}
if(outcomes.some(o=>o.error || o.answer?.signal!=="reasoned" || !o.answer.grounded || o.wrong==="reasoned"))process.exitCode=1;

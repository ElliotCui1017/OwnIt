import { randomUUID } from "node:crypto";
import { AppError } from "./agentaus.js";

function purpose(schema) {
  const p=schema.properties;
  if(p.paths)return "Locate relevant project sources";
  if(p.steps)return "Explain the project using the selected sources";
  if(p.phrases)return "Suggest search terms from the learning goal alone";
  if(p.status)return "Check whether the chosen sources resolve the goal or leave a material gap";
  if(p.concepts)return "Map decisions and their source basis";
  if(p.decisions)return "Compare these versions or artifacts and relevant earlier evidence";
  if(p.signal)return "Assess this answer against the task and source";
  if(p.firstFacts)return "Prepare two unsolved case inputs under the original rule";
  if(p.firstDecision)return "Check the proposed inputs for missing facts, repetition and answer leakage";
  if(p.quality)return "Check the evidence and source independently";
  if(p.foundation)return "Answer the tutor question using the source and recent discussion";
  if(p.plans)return "Adapt the learning plan to the changed goal";
  return "Prepare a new learning question";
}

// The held call already contains the exact serialized user-data envelope. Only a same-origin decision on its one-time ID releases it.
export function sharingGate() {
  const pending=new Map(), grants=new Map();
  function revoke(id){
    const grant=grants.get(id);
    if(!grant)return false;
    grant.stopped=true;
    return true;
  }
  return {
    revoke,
    decide(id,allow,includeMap){
      const finish=pending.get(id);
      if(!finish)throw new AppError(409,"This preview has expired or already been used.");
      finish(allow===true,includeMap===true);
    },
    async authorize(res,data,schema,headers,importScope,learningLanguage){
      if(res.destroyed)throw new AppError(409,"The preview was closed.");
      const serialized=JSON.stringify(data);
      if(/-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|\b(?:sk-[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{24,})|\b(?:password|api[_-]?key|secret[_-]?key)\s*[:=]\s*[\\"']+[A-Za-z0-9_+/=-]{12,}/i.test(serialized))
        throw new AppError(400,"The local check found a credential-like value. Remove it from the material and try again.");
      const warnings=[];
      if(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/.test(serialized))warnings.push("Possible email address");
      // One grant is confined to this POST and its exact user-data envelope.
      if(importScope?.id){
        const grant=grants.get(importScope.id);
        grants.delete(importScope.id);
        if(grant?.stopped)throw new AppError(409,"Sharing stopped before mapping.");
        if(grant && grant.until>Date.now() && schema.properties.concepts && grant.serialized===serialized && !warnings.length)return;
      }
      const canIncludeMap=Boolean(importScope && schema.properties.status && !warnings.length);
      const id=randomUUID();
      await new Promise((resolve,reject)=>{
        const close=()=>finish(false);
        const timer=setTimeout(close,180000);
        function finish(allow,includeMap=false){
          pending.delete(id);clearTimeout(timer);res.off("close",close);
          if(allow && includeMap && canIncludeMap){
            importScope.id=id;
            grants.set(id,{serialized,until:Date.now()+180000,stopped:false});
            res.once("close",()=>grants.delete(id));
          }
          if(allow)resolve();else reject(new AppError(409,"Sharing stopped. This preview was not sent."));
        }
        pending.set(id,finish);res.once("close",close);
        if(!res.headersSent)res.writeHead(200,{...headers,"Content-Type":"application/x-ndjson; charset=utf-8"});
        res.write(JSON.stringify({preview:{id,purpose:purpose(schema),canIncludeMap,warnings,data,
          ...(learningLanguage ? {learningLanguage} : {})}})+"\n");
      });
    }
  };
}

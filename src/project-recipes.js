import { randomUUID } from "node:crypto";
import { AppError } from "./agentaus.js";
import { assemble } from "./materials.js";
import { allowedPath, credentialText, fileLabel } from "../public/project-scan.js";

const bad = () => { throw new AppError(400,"Review the selected project excerpts and prerequisites."); };
const short = (v,max) => typeof v==="string" && v.trim() && v.length<=max && !v.includes("\0");
export function prerequisites(keys,earlier) {
  if(!Array.isArray(keys) || new Set(keys).size!==keys.length || keys.some(key=>!earlier.some(u=>u.key===key)))bad();
  return [...keys];
}
function part(p) {
  if(!p || !allowedPath(p.path) || !/^[a-f0-9]{64}$/.test(p.hash) || !Number.isSafeInteger(p.start) || p.start<1 ||
    !Number.isSafeInteger(p.end) || !short(p.text,12000) || p.text.includes("\r") ||
    p.end-p.start+1!==p.text.split("\n").length || credentialText.test(p.text))bad();
  return {path:p.path,hash:p.hash,start:p.start,end:p.end,text:p.text};
}
export function materialInput(parts,goal) {
  const [first,...related]=parts.map((p,i)=>{
    const repeated=parts.some((other,j)=>j!==i && other.path===p.path);
    return {label:fileLabel(p.path+(repeated?" (part "+(i+1)+")":""),i),text:p.text};
  });
  return {name:first.label,source:first.text,related,goal};
}
function bundle(parts,goal) {
  const data=materialInput(parts,goal);
  return assemble(data.name,data.source,data.related);
}
function checkedParts(parts) {
  if(!Array.isArray(parts) || !parts.length || parts.length>4)bad();
  const checked=parts.map(part);
  if(checked.some((p,i)=>checked.slice(0,i).some(o=>o.path===p.path &&
    (o.hash!==p.hash || (o.start<=p.end && p.start<=o.end)))))bad();
  return checked;
}
export function confirmedPlan(input) {
  if(!Array.isArray(input) || !input.length || input.length>12)bad();
  const units=[];
  for(const u of input) {
    if(!u || !short(u.key,60) || !/^[a-zA-Z0-9_-]+$/.test(u.key) || units.some(x=>x.key===u.key) ||
        !short(u.title,100) || !short(u.goal,240))bad();
    if(u.responsibility!==undefined && !short(u.responsibility,240))bad();
    if(u.foundation && !short(u.foundation,240))bad();
    const parts=checkedParts(u.parts);
    bundle(parts,u.goal);
    const missing=u.missing??[];
    if(!Array.isArray(missing) || missing.length>20 || missing.some(p=>!short(p,500)))bad();
    units.push({key:u.key,title:u.title.trim(),requires:prerequisites(u.requires,units),
      recipe:{parts,goal:u.goal.trim(),...(u.foundation?{foundation:u.foundation.trim()}:{}),...(u.responsibility?{responsibility:u.responsibility.trim()}:{}),missing,requestId:randomUUID()}});
  }
  return units;
}

// A partial selection cannot establish deletion. Missing material keeps its old session inspectable.
export function observeFiles(units, rows) {
  const tracked=units.filter(u=>u.recipe);
  if(!Array.isArray(rows) || rows.length!==tracked.length || new Set(rows.map(r=>r?.key)).size!==rows.length)bad();
  const affected=new Set();
  for(const u of units) {
    if(u.requires.some(key=>affected.has(key))){u.dependencyReview=true;affected.add(u.key);}
    if(!u.recipe)continue;
    const row=rows.find(r=>r.key===u.key), old=u.recipe.parts;
    if(!Array.isArray(row?.parts) || row.parts.length!==old.length)bad();
    const parts=row.parts.map((p,i)=>{
      if(p===null)return null;
      if(p.path!==old[i].path)bad();
      return part(p);
    });
    const changed=parts.some((p,i)=>!p || p.hash!==old[i].hash || p.start!==old[i].start || p.text!==old[i].text);
    if(!changed){delete u.observation;continue;}
    if(parts.every(Boolean))bundle(checkedParts(parts),u.recipe.goal);
    if(JSON.stringify(u.observation?.parts)!==JSON.stringify(parts))
      u.observation={parts,requestId:randomUUID()};
    affected.add(u.key);
  }
}
export const sameExcerpts = unit => unit.observation?.parts.length===unit.recipe?.parts.length &&
  unit.observation?.parts.every((p,i)=>p && p.path===unit.recipe.parts[i].path && p.text===unit.recipe.parts[i].text);
export function adoptFiles(unit) {
  if(!unit?.observation || !unit.observation.parts.every(Boolean))bad();
  unit.recipe.parts=unit.observation.parts;
  if(unit.observation.missing)unit.recipe.missing=unit.observation.missing;
  unit.recipe.requestId=unit.observation.requestId;
  delete unit.observation;
}
export function selectedInput(unit) {
  if(!unit?.recipe || (unit.observation && !unit.observation.parts.every(Boolean)))bad();
  const active=unit.observation??unit.recipe;
  // The stable request ID resumes this unit. Identical filenames, text and goals
  // in another project do not authorize importing that project's answer history.
  return {...materialInput(active.parts,unit.recipe.goal),requestId:active.requestId,
    ...(unit.session?{previousId:unit.session,relationship:"version"}:{})};
}
export function matchesSession(unit,s) {
  if(!s || s.goal!==unit.recipe.goal)return false;
  const {name,source,related}=selectedInput(unit);
  const b=assemble(name,source,related);
  return s.name===name && s.source===b.source && JSON.stringify(s.materials)===JSON.stringify(b.materials);
}

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readdirSync,readFileSync,writeFileSync} from "node:fs";
import {basename,join,relative} from "node:path";
import * as current from "../public/project-scan.js";
import {confirmedPlan,selectedInput} from "../src/project-recipes.js";

const fixtures=JSON.parse(readFileSync(new URL("../experiments/intent/cases.json",import.meta.url)));
const args=process.argv.slice(2);
function option(name){return args.includes(name)?args[args.indexOf(name)+1]:null;}
const baseline=option("--baseline");
async function historicalPlanner(root){
  const checked=(name,digest)=>{
    const source=readFileSync(join(root,"public",name+".js"),"utf8").replaceAll("\r\n","\n");
    assert.equal(createHash("sha256").update(source).digest("hex"),digest,"Expected the released V1.12.0 evaluator");
    return source;
  };
  const moduleURL=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
  const ranker=checked("responsibility","6c36d294d8c0544baa9327c6d54fb686e60986f767747c75c7e766402e03f17f");
  const scanner=checked("project-scan","ee9af71864d09ef494ddbf3932e39f6a59ab68e1456b9df9f0321eef4b5fc3fa");
  return import(moduleURL(scanner.replace("./responsibility.js",moduleURL(ranker))));
}
const planner=baseline?await historicalPlanner(baseline):current;
const hints=option("--hints")?JSON.parse(readFileSync(option("--hints"))):[];
function file(path,data,folder){
  return {name:basename(path),webkitRelativePath:folder+"/"+path,size:data.length,arrayBuffer:()=>data};
}
async function directory(root){
  const files=[];
  for(const entry of readdirSync(root,{recursive:true,withFileTypes:true})){
    if(!entry.isFile())continue;
    const absolute=join(entry.parentPath,entry.name),path=relative(root,absolute).replaceAll("\\","/");
    if(current.allowedPath(path))files.push(file(path,readFileSync(absolute),basename(root)));
  }
  return (await planner.inventory(files,true)).records;
}
const rows=[];
function measure(records,{id,goal,required,absent},groups,expectedFile){
  const receipt=hints.find(h=>h.id===id);
  if(receipt && receipt.status!=="returned"){rows.push({id,error:receipt.status});return;}
  const clue=receipt?.response.phrases.join(" · ");
  const t=performance.now();
  const plan=planner.suggest(records,goal,{clue});
  const ms=Math.round(performance.now()-t);
  const units=plan.filter(u=>baseline || !u.weak);
  // Exercise the exact saved recipe -> study input used by the project screen.
  for(const u of units)selectedInput(confirmedPlan([{...u,requires:[]}])[0]);
  const parts=units.flatMap(u=>u.parts),choices=units.flatMap(u=>u.choices);
  const covered=(name,material)=>{
    const [path,...need]=groups[name];
    return need.every(fragment=>material.some(p=>p.path===path && p.text.includes(fragment)));
  };
  const contributes=p=>required.some(name=>groups[name][0]===p.path && groups[name].slice(1).some(q=>p.text.includes(q)));
  const coveredGroups=required.filter(g=>covered(g,parts));
  const ranks=Object.fromEntries(required.map(g=>[g,choices.findIndex(c=>covered(g,c.parts))+1||null]));
  const gap=Boolean(absent && units.some(u=>u.gaps?.some(path=>path.endsWith(absent))));
  rows.push({id,goal,ms,first:units[0]?.symbol??null,choices:choices.length,
    parts:parts.map(p=>[p.path,p.start,p.end]),guide:units.some(u=>u.guide),covered:coveredGroups,required,ranks,
    extra:parts.filter(p=>!contributes(p)).map(p=>[p.path,p.start]),gap,
    ...(expectedFile?{expectedFile,fileHit:parts[0]?.path===expectedFile}:{}),
    needsCorrection:absent?!gap:coveredGroups.length!==required.length || parts.some(p=>!contributes(p))});
}
if(!args.includes("--regression")){
  for(const trial of fixtures.cases){
    const records=(await planner.inventory(Object.entries(fixtures.folders[trial.folder])
      .map(([path,s])=>file(path,Buffer.from(s),trial.folder)),true)).records;
    measure(records,trial,fixtures.groups);
  }
}else{
  const email=await directory(option("--email")), own=await directory(option("--own"));
  assert.equal(email.find(f=>f.path==="encoders.py").hash,"cc09bd113246fd8084162298948bdf64c3684ed2c8780f03814c7897ce32dca3");
  const groups={
    encoding:["encoders.py","if orig is None:","orig.decode('ascii')","except UnicodeError:","= '7bit'","= '8bit'"],
    form:["public/app.js","name: draft.name.trim()","clearImportDraft();"],
    store:["src/server.js","const session = await analyze(","INSERT INTO sessions","return json(201, session)"],
    preferences:["public/i18n.js","let language = preference","let learn = preference"],
    header:["public/app.js","[learningLanguageHeader]: learningLanguage()"]
  };
  for(const [i,goal] of ["Explain how the message encoder chooses a 7bit or 8bit transfer label.",
    "Explain the transfer encoding label when the payload has non-ASCII bytes.","邮件正文里有非 ASCII 字节时，为什么传输标记会变？"].entries())
    measure(email,{id:"email-"+(i+1),goal,required:["encoding"]},groups);
  measure(own,{id:"architecture",goal:"Trace a project import from browser to local storage",required:["form","store"]},groups);
  measure(own,{id:"languages",goal:"Choose the interface and learning languages",required:["preferences","header"]},groups);
}
if(option("--out"))writeFileSync(option("--out"),JSON.stringify(rows,null,2)+"\n",{flag:"wx"});
console.table(rows.map(({id,first,covered,required,ranks,extra,gap,needsCorrection,ms})=>({
  id,first,groups:covered?.length+"/"+required?.length,ranks:JSON.stringify(ranks),extra:extra?.length,gap,needsCorrection,ms})));

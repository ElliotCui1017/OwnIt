import {readFileSync} from "node:fs";
import {inventory,excerpt} from "../public/project-scan.js";
import {AppError} from "./agentaus.js";

// Every selector is authored here. A request can select a role, never a filesystem path.
// Refuse stale or ambiguous anchors so a changed implementation cannot inherit the old exercise.
const roles={
  architecture:{
    title:"Trace an import",
    foundation:"Follow the selected form fields into the local request and locate the write to SQLite.",
    goal:"Explain which selected material reaches analysis and when a new session can be reopened after import.",
    ranges:[
      ["public/app.js","name: draft.name.trim()", "clearImportDraft();"],
      ["src/server.js","const session = await analyze(", "return json(201, session);"],
    ]},
  privacy:{
    title:"Review sharing consent",
    foundation:"Locate the held request and distinguish its identifier from the temporary grant for a map.",
    goal:"Predict whether a canceled preview or a changed data envelope can reach the provider under a previous map grant.",
    ranges:[
      ["src/sharing.js","async authorize(res,data", "learningLanguage} : {})}})"],
      ["src/server.js","const ask=async(...args)=>", "finally {measurement.ms"],
    ]},
  provider:{
    title:"Maintain the Agentaus adapter",
    foundation:"Distinguish the HTTP response, the model completion status and the JSON inside the message.",
    goal:"Predict when an HTTP-success response will still be withheld before the adapter returns a learning result.",
    ranges:[["src/agentaus.js","stream: false,", 'tool_choice: "none"'],["src/agentaus.js","const envelope = await response.json()", "return wire ? wire.restore(result)"]]},
  assessment:{
    title:"Decide what an answer supports",
    foundation:"Locate the task kind, help flag and review attached to a single answer.",
    goal:"Decide whether practice with help or a disputed judgment can satisfy an independent transfer target.",
    ranges:[
      ["src/learning.js","const coached = currentHelp", ": (signalState[signal]"],
      ["public/targets.js","export function targetOf", "return { state, last, transfer"],
    ]},
  history:{
    title:"Maintain evidence across revisions",
    foundation:"Find the earlier answer, its goal and the decision in the newer version that refers to it.",
    goal:"Predict whether an earlier explanation can carry across a changed rule, a disputed answer or a changed dependency.",
    ranges:[
      ["src/continuity.js","function independent(h)", '["supported","demonstrated"].includes(h.state)'],
      ["src/continuity.js","export function interpret(report", 'action = report.kind ==='],
    ]},
  languages:{
    title:"Choose a supported learning language",
    foundation:"Locate both language preferences and the learning-language header sent to the server.",
    goal:"Explain which setting controls new lessons, and why a Chinese interface can be used with English learning while Chinese generation is experimental.",
    ranges:[
      ["public/i18n.js","let language = preference", "export const learningLanguage ="],
      ["public/app.js","async function api(path, body)", "body: JSON.stringify(body)"],
      ["src/agentaus.js","if (wire && !matchesContract", "return wire ? wire.restore(result)"],
      ["docs/BILINGUAL-VALIDATION.md","| OwnIt scope request with", "| Plain Chinese question with explicit"],
    ]},
};

export function currentRoles(){return Object.entries(roles).map(([key,{title}])=>({key,title}));}
function selectedLines(file,first,last){
  const lines=file.text.split("\n");
  const hits=needle=>lines.flatMap((line,i)=>line.includes(needle)?[i]:[]);
  const a=hits(first),ends=hits(last).filter(i=>i>=a[0]);
  if(a.length!==1 || ends.length!==1)throw new AppError(409,"The source anchor changed. Select the current folder to review this responsibility.");
  return excerpt(file,a[0]+1,ends[0]+1);
}
export async function currentRole(key){
  if(!Object.hasOwn(roles,key))throw new AppError(404,"Project unavailable.");
  const {ranges,title,goal,foundation}=roles[key];
  const files=Array.from(new Set(ranges.map(([path])=>path)),path=>{
    const buffer=readFileSync(new URL("../"+path,import.meta.url));
    return {name:path,webkitRelativePath:"OwnIt/"+path,size:buffer.length,arrayBuffer:()=>buffer};
  });
  const {records}=await inventory(files,true);
  const parts=ranges.map(([path,a,b])=>{
    const file=records.find(f=>f.path===path);
    return file && selectedLines(file,a,b);
  });
  if(parts.some(p=>!p))throw new AppError(409,"The source anchor changed. Select the current folder to review this responsibility.");
  return {records,title,goal,foundation,key,parts,release:process.env.OWNIT_RELEASE??null};
}

import {readFileSync} from "node:fs";
import {inventory,excerpt} from "../public/project-scan.js";
import {AppError} from "./agentaus.js";

import {roles,selectedLines} from "../public/source-guides.js";
export {currentRoles} from "../public/source-guides.js";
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
    return file && selectedLines(file,a,b,excerpt);
  });
  if(parts.some(p=>!p))throw new AppError(409,"The source anchor changed. Select the current folder to review this responsibility.");
  return {records,title,goal,foundation,key,parts,release:process.env.OWNIT_RELEASE??null};
}

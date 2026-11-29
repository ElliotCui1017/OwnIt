import {AppError} from "./agentaus.js";
import {obj,str,matchesContract} from "./contracts.js";

const schema=obj({phrases:{type:"array",items:str,minItems:1,maxItems:6}});
const instruction="Help a beginner find the rule behind their goal in an unseen project. Return up to six short English search phrases that could occur in code or business documents. Translate the goal's concrete inputs, observable outcomes, decision conditions and effects. Prefer ordinary domain terms and synonyms. Do not guess a file, function, numeric threshold, policy or answer. The phrases are search hypotheses. No project files have been provided. Search phrases should be in English regardless of the interface or lesson language.";

export async function searchHints(input,ask){
  if(Object.keys(input).length!==1 || typeof input.goal!=="string" || !input.goal.trim() || input.goal.length>240 || input.goal.includes("\0"))
    throw new AppError(400,"Enter a short learning goal.");
  const response=await ask(instruction,{goal:input.goal.trim()},schema);
  if(!matchesContract(response,schema) || response.phrases.some(s=>!s.trim() || s.length>80 || /[\r\n\0]/.test(s)))
    throw new AppError(502,"Agentaus returned unusable search terms. Your local choices are still available.");
  return {phrases:[...new Set(response.phrases.map(s=>s.trim()))]};
}

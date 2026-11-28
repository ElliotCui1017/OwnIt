import { decisionContext } from "./basis.js";
import { randomUUID } from "node:crypto";
import { AppError, complete } from "./agentaus.js";
import { enumeration, obj, str } from "./contracts.js";
import { targetOf } from "../public/targets.js";
import { promptFor } from "../public/checks.js";

const integer = { type: "integer" };
const draftSchema = obj({ sourceLine:integer, variable:str, firstFacts:str, secondFacts:str });
const auditSchema = obj({ quality:enumeration("sound","off_target","same_reasoning","leaks_answer","missing_context","faulty_premise"),
  sourceLine:integer, firstDecision:str, secondDecision:str, basis:str });
const pairQuestion = "What decision would you make in each case? Trace the facts that change the result.";
const textOK = (s,max=1000) => typeof s==="string" && s.trim() && s.length<=max;
const normal = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();

function statesDecision(facts, decision) {
  if (!textOK(decision)) return false;
  // Readers see facts verbatim. Reject an action label copied into that text even if the model approved it.
  const label=normal(decision.split(/[(:;—（：；]/u)[0]).trim();
  if (label.length<=1) return false;
  if (!label.includes(" ")) {
    // A verb can also name the process ("ready for release"). A standalone verdict is stronger evidence.
    return facts.split(/[.!?;:,。！？；：，]/u).some(clause=>normal(clause).trim()===label);
  }
  return (" "+normal(facts)+" ").includes(" "+label+" ");
}

export const constructionPrompt = {
  context:"Use the selected rule in this artifact and state any hypothetical inputs you choose.",
  question:"Give two new, concrete cases for this decision. Change one relevant fact, state what you would do in each case, and explain why. If the source leaves something open, say what information you need."
};

async function qualifyPair(session,node,prior,exposure,ask) {
  const target={ ...decisionContext(node,exposure ? {application:true} : {mode:"prepared"}),decision:node.title, line:node.sourceLine, rule:node.sourceQuote, goal:session.goal,
    prerequisites:node.requires.map(i=>session.concepts[i].sourceQuote), principle:exposure?.principle, boundary:exposure?.boundary };
  if(node.basisLines)target.support=node.basisLines.map(line=>({line,text:session.source.split("\n")[line-1]}));
  const seen=[...(exposure?.previousTasks??[]),...node.history.map(h=>({...h.task,answer:h.answer,lesson:h.lesson})),
    ...(node.replacedTasks??[]),prior].filter(Boolean);
  const recentTeaching=(node.coaching??[]).slice(-3).map(t=>[t.explanation,t.example]);
  const draft=await ask("Design a small contrast for only the supplied target rule. Give two self-contained sets of input facts from the new artifact's setting. Hold other conditions fixed and change one decisive variable so the required actions differ. Mention all needed quantities and units. Give raw input facts. If the rule involves a calculation, leave all intermediate quantities to the learner. Supply observations only; omit conclusions, questions, hints and worked calculations. The user will be asked both decisions and why. Avoid repeating a solved trace, including with renamed people. sourceLine must be the target line.",{target,
    solvedExamples:seen.slice(-8).map(t=>({question:t.question,context:t.context,answer:t.answer})),recentTeaching},draftSchema);
  if (draft?.sourceLine!==target.line || ![draft.firstFacts,draft.secondFacts,draft.variable].every(v=>textOK(v)) ||
      normal(draft.firstFacts)===normal(draft.secondFacts)) throw new AppError(422,"invalid_pair");
  const proposed="A. "+draft.firstFacts+"\n\nB. "+draft.secondFacts;
  if (seen.some(t=>t.context && normal(t.context)===normal(proposed))) throw new AppError(422,"same_reasoning");
  const judge=await ask("Blindly solve each case using the actual artifact. Test the specified decision only. Reject a case requiring missing facts, a case on another decision, a supplied solution or a worked intermediate which performs the deciding step, or a previously solved example that only swaps names or counts. Reject unless the pair calls for distinct decisions by varying a material condition. Equivalent underlying principles are expected across artifacts. A new decision boundary that needs an additional reasoning step is legitimate. Cite the target line if it actually controls both decisions. Check for answer leakage before deciding quality: an explicit action or verdict in either facts field disqualifies the pair even if both calculations are correct. Return firstDecision and secondDecision as short action labels only. Keep the derivation in basis.",{
    artifact:session.source,target,first:draft.firstFacts,second:draft.secondFacts,earlierExplanation:exposure?.comparison,priorExamples:seen,recentTeaching
  },auditSchema);
  if (statesDecision(draft.firstFacts,judge?.firstDecision) || statesDecision(draft.secondFacts,judge?.secondDecision))
    throw new AppError(422,"leaks_answer");
  if (judge?.quality!=="sound" || judge.sourceLine!==target.line || ![judge.firstDecision,judge.secondDecision,judge.basis].every(v=>textOK(v)) ||
      normal(judge.firstDecision)===normal(judge.secondDecision)) throw new AppError(422,
        ["off_target","same_reasoning","leaks_answer","missing_context","faulty_premise"].includes(judge?.quality)?judge.quality:"unconfirmed_pair");
  return {first:draft.firstFacts,context:proposed};
}

// Both kinds of check use the same source and quality gate. Only comparisons carry earlier evidence.
export async function prepareSuppliedCase(session,index,ask=complete){
  const node=session.concepts[index];
  if(!Number.isInteger(index) || !session.materials || !node)throw new AppError(400,"Choose a decision from your imported work.");
  if(node.history.length>=20 || (node.replacedTasks?.length??0)>=20)throw new AppError(409,"The saved check limit has been reached.");
  const target=targetOf(node), key=JSON.stringify([session.goal,target,node.history.length]);
  const old=promptFor(node);
  let saved=node.preparedCase;
  if(saved?.scope!==key){
    try{
      const pair=await qualifyPair(session,node,old,undefined,ask);
      const contrast=target==="adapt";
      const task={key:randomUUID(),kind:contrast?"Transfer":"Independent",mode:"prepared",
        context:contrast?pair.context:pair.first,question:contrast?pairQuestion:"What would you do in this case, and why?"};
      saved={scope:key,task};
    }catch(error){
      if(!(error instanceof AppError) || error.status!==422)throw error;
      saved={scope:key,issue:error.message};
    }
    node.preparedCase=saved;
  }
  if(!saved.task || old?.key===saved.task.key)return;
  if(old)(node.replacedTasks??=[]).push({context:old.context,question:old.question});
  node.nextTask=saved.task;
  node.pendingChange=target==="adapt"?"Compare supplied inputs under the original rule.":"Apply the original rule to supplied inputs.";
  delete node.pendingUnavailable;
}

export async function applicationCheck(session,index,exposure,ask=complete,ownCase=false) {
  const node=session.concepts[index];
  if (!node || !Number.isInteger(index)) throw new AppError(400,"Choose a decision.");
  const prior=promptFor(node);
  const signature=JSON.stringify([exposure.link,session.goal,node.targetChoice??node.plan?.target,node.history.length]);
  if (node.nextTask?.application?.signature===signature && (!ownCase || node.nextTask.application.mode==="construct") &&
      !(node.coaching??[]).some(t=>t.taskKey===node.nextTask.key)) return;
  if (node.history.length>=20 || (node.replacedTasks?.length??0)>=20)
    throw new AppError(409,"This decision reached its check limit.");
  let mode="construct", reason=ownCase?"chosen":"", context=constructionPrompt.context;
  let question=constructionPrompt.question;
  const last=node.history.at(-1);
  const held=last?.task.application && last.goal===session.goal &&
    JSON.stringify(last.task.application.link)===JSON.stringify(exposure.link) &&
    ["unscorable","unconfirmed"].includes(last.signal);
  if (held && !ownCase) reason="previous_check_withheld";
  if (!ownCase && !held) {
    try {
      const pair=await qualifyPair(session,node,prior,exposure,ask);
      context=pair.context; question=pairQuestion; mode="pair";
    } catch(error) {
      if (!(error instanceof AppError) || ![422,502,503].includes(error.status)) throw error;
      reason=error.status===422?error.message:"provider_unavailable";
    }
  }
  // A failed regeneration must not clear assistance on the same construction prompt.
  if (mode==="construct" && prior?.application?.mode==="construct" && prior.application.signature===signature) return;
  if (prior) (node.replacedTasks??=[]).push({question:prior.question,context:prior.context});
  node.nextTask={key:randomUUID(),kind:"Transfer",context,question,
    application:{signature,mode,reason,link:exposure.link,line:node.sourceLine}};
  node.pendingChange="Apply the selected rule in two independently reasoned situations.";
  delete node.pendingUnavailable;
}

import { decisionContext } from "./basis.js";
import { located,sameSupportingContext } from "./materials.js";
import { AppError, complete } from "./agentaus.js";
import { array, enumeration, obj, str } from "./contracts.js";
import { goalEvidence, targetOf } from "../public/targets.js";
import { learningActions, orderActions } from "../public/priority.js";

const lineText = text => text?.replace(/\r$/u,"");
const linesOf = session => session.source.split(/\r?\n/u);
const relations = ["same", "related", "changed", "different", "new"];
const integer = { type: "integer" };
const schema = obj({ decisions: array(obj({ index: integer, previous: integer,
  relation: enumeration(...relations), oldLine: integer, newLine: integer,
  principle: str, boundary: str, covers: { type: "boolean" }, reason: str })) });
const instruction = `Compare two artifacts as data. Return one row per current decision, in index order. Compare causal mechanisms, actual inputs, dependencies, exceptions and responsibility across both FULL sources. Match a prior decision only when there is a substantive connection or a plausible false friend. Match independently of titles. In principle give the transferable decision logic, or say no reusable principle when incompatible. In boundary identify the variable, eligibility condition, or unit that restricts this specific reuse. Use related for a shared mechanism with an additional material condition in the new artifact. Set covers false when the old answer covers only part. For each side cite its decisive 1-based line. Use -1 for previous and 0 for oldLine only when new. "same" requires equivalent operative rules and scope, "related" is a reusable principle in a different setting, "changed" is a modified rule, "different" is a superficially similar rule with incompatible reasoning. Pay special attention to changed definitions elsewhere even if the anchor text is identical. In reason discuss only the rules in the two sources. The app separately reports what the learner answered. Say which conditions and effects agree or differ, and what this means for the current goal, in at most two sentences. In another artifact a similar principle never certifies its use. Set covers only if the supplied historical independent answer actually reasons about this exact current decision under the applicable conditions. Hypothetical transfer answers may use a rule different from the real artifact. Never infer ability from a concept name, an unanswered question or assisted practice. Do not solve the current study question or quote the learner.`;

function lastReading(session, node) {
  const latest=goalEvidence(node,session.goal).last;
  if (!latest?.task.revisit || !independent(latest)) return latest;
  // A successful return check adds a dated observation. Compare the actual source-setting answer when available.
  const original=goalEvidence({...node,history:node.history.filter(h=>!h.task.revisit || !independent(h))},session.goal).last;
  return original && independent(original) ? original : latest;
}
function describe(session, includeEvidence, priorDiff) {
  return { name: session.name, goal: session.goal, lines: linesOf(session).map((s,i)=> (i+1)+" | "+s),
    decisions: session.concepts.map((node, index) => {
      const h = includeEvidence && lastReading(session,node);
      const earlier = !h && includeEvidence && priorDiff?.decisions[index]?.origin;
      const original = earlier && {
        origin:earlier.name, sourceRule:earlier.rule, goal:earlier.goal,
        question:earlier.question, answer:earlier.answer, at:earlier.at, intermediateStatus:priorDiff.decisions[index].action
      };
      return { ...decisionContext(node,h?.task),index, title: node.title, anchor: node.sourceQuote, requires: node.requires,
        evidence: h ? { question: {kind:h.task.kind,question:h.task.question,context:h.task.context}, answer: h.answer, signal:h.signal, helped:!!h.coached, basis:h.basisQuote, goal:h.goal ?? session.goal } : original || null };
    }) };
}
function independent(h) {
  return h?.signal === "reasoned" && h.coached === false && !h.dispute &&
    ["supported","demonstrated"].includes(h.state);
}
export async function compare(previous, current, kind, ask = complete, priorDiff) {
  const response = await ask(instruction, { kind, previous:describe(previous,true,priorDiff), current:describe(current,false) },schema);
  const oldLines = linesOf(previous), newLines = linesOf(current);
  const rows = response?.decisions;
  const invalid = () => { throw new AppError(502,"Agentaus returned an incomplete comparison or an unusable source reference. Your sessions are saved."); };
  if (!Array.isArray(rows) || rows.length !== current.concepts.length) invalid();
  const decisions = rows.map((r,i) => {
    if (r?.index !== i || !relations.includes(r.relation) || !Number.isInteger(r.newLine) || !newLines[r.newLine-1]?.trim() ||
        !Number.isInteger(r.previous) || !Number.isInteger(r.oldLine) || typeof r.covers !== "boolean" ||
        typeof r.reason !== "string" || !r.reason.trim() || r.reason.length > 1600) invalid();
    const old = previous.concepts[r.previous];
    if (r.relation === "new" ? r.previous !== -1 || r.oldLine !== 0 :
        !old || !oldLines[r.oldLine-1]?.trim()) invalid();
    if ((current.materials && !located(current.materials,r.newLine)) || (old && previous.materials && !located(previous.materials,r.oldLine))) invalid();
    const h = old && lastReading(previous,old);
    const original=!h && priorDiff?.decisions[r.previous]?.origin;
    return { index:i, previous:r.previous, relation:r.relation, oldLine:r.oldLine, newLine:r.newLine, reason:r.reason,
      principle:typeof r.principle==="string" ? r.principle.slice(0,800) : undefined,
      boundary:typeof r.boundary==="string" ? r.boundary.slice(0,800) : undefined,
      ...(original ? {examinedOrigin:{id:original.id,index:original.index,attempt:original.attempt,at:original.at}} : {}),
      covers:r.covers, attempt:h ? old.history.indexOf(h) : -1 };
  });
  return { kind, previousId:previous.id, currentId:current.id, previousGoal:previous.goal, currentGoal:current.goal,
    decisions, at:new Date().toISOString() };
}

// Match exact nonblank lines with multiplicity. Retained lines in a different order need review too.
function unmatched(lines, other) {
  const counts = new Map();
  for (const line of other) counts.set(line,(counts.get(line) ?? 0)+1);
  return lines.flatMap((text,i) => {
    if (!text.trim()) return [];
    const left = counts.get(text) ?? 0;
    if (!left) return [{line:i+1,text}];
    counts.set(text,left-1);
    return [];
  });
}

export function interpret(report, previous, current) {
  const stale = previous.goal !== report.previousGoal || current.goal !== report.currentGoal;
  const oldLines = linesOf(previous), newLines = linesOf(current);
  const removed = unmatched(oldLines,newLines), added = unmatched(newLines,oldLines);
  const retained = (lines,delta) => {
    const omitted = new Set(delta.map(d=>d.line));
    return lines.filter((line,i)=>line.trim() && !omitted.has(i+1));
  };
  const reordered = JSON.stringify(retained(oldLines,removed)) !== JSON.stringify(retained(newLines,added));
  const explained = !reordered && removed.every(d=>report.decisions.some(r=>r.oldLine===d.line && r.relation!=="same")) &&
    added.every(d=>report.decisions.some(r=>r.newLine===d.line && r.relation!=="same"));
  function sameDependencies(index) {
    const row = report.decisions[index], old = previous.concepts[row.previous], node = current.concepts[index];
    return row.relation === "same" && old && lineText(node.sourceQuote) === lineText(old.sourceQuote) &&
      node.requires.length === old.requires.length &&
      node.requires.every(j=>old.requires.includes(report.decisions[j].previous) && sameDependencies(j));
  }
  const decisions = report.decisions.map(r => {
    const node = current.concepts[r.index], old = previous.concepts[r.previous];
    const h = old?.history[r.attempt];
    const laterConflict = old?.history.slice(r.attempt+1).some(entry =>
      !entry.dispute && entry.goal === previous.goal && ["conflicting","prediction_mismatch"].includes(entry.signal));
    const valid = !stale && !laterConflict && independent(h) &&
      lastReading(previous,old) === h && h.goal === previous.goal;
    const sameContext=old && sameSupportingContext(old,node,previous,current);
    const exact = sameContext && r.relation === "same" && oldLines[r.oldLine-1] === newLines[r.newLine-1] &&
      lineText(old.sourceQuote) === oldLines[r.oldLine-1] && lineText(node.sourceQuote) === lineText(old.sourceQuote) && h?.basisSource === "Artifact" &&
      lineText(h.basisQuote) === oldLines[r.oldLine-1] && (!h.task.context || (h.task.mode==="source" && h.review?.grounded));
    const depthSupported = targetOf(node)==="explain" || (old && targetOf(old)==="adapt" &&
      previous.source===current.source && goalEvidence(old,previous.goal).transfer && h?.task.kind==="Transfer");
    let action = "study";
    if (stale) action = "review";
    else if (r.relation === "different") action = "separate";
    else if (r.relation === "changed") action = "recheck";
    else if (valid && !r.covers && report.kind==="artifact" && h.basisSource==="Artifact" &&
        lineText(h.basisQuote)===oldLines[r.oldLine-1] && lineText(old.sourceQuote)===oldLines[r.oldLine-1]) {
      if (r.relation==="same") action="verify";
      if (r.relation==="related") action="partial";
    }
    else if (valid && r.covers && ["same","related"].includes(r.relation))
      action = report.kind === "version" && explained && sameDependencies(r.index) && exact && previous.goal === current.goal && depthSupported ? "carry" : "verify";
    const unchangedScope = sameContext && !stale && report.kind==="version" && r.relation==="same" &&
      explained && sameDependencies(r.index) && oldLines[r.oldLine-1]===newLines[r.newLine-1] &&
      lineText(node.sourceQuote)===newLines[r.newLine-1] && previous.goal===current.goal && targetOf(node)==="explain";
    const origin = valid && report.kind==="version" && h.basisSource==="Artifact" && (!h.task.context || (h.task.mode==="source" && h.review?.grounded)) &&
      lineText(old.sourceQuote)===lineText(h.basisQuote) ? {
        id:previous.id, name:previous.name, index:r.previous, attempt:r.attempt, goal:h.goal,
        rule:old.sourceQuote, question:h.task.question, answer:h.answer, at:h.at, path:[previous.id,current.id]
      } : undefined;
    const noReading=!h && !r.examinedOrigin;
    const sourceOnly = r.previous<0 ? "This decision has no matched earlier decision." :
      "Compare line "+r.oldLine+" of the earlier work with line "+r.newLine+" here. The proposed rule relationship is "+r.relation+".";
    return {...r, reason:noReading ? sourceOnly : r.reason, action, unchangedScope,origin, oldQuote:oldLines[r.oldLine-1], newQuote:newLines[r.newLine-1], oldTitle:old?.title,
      oldAnswer:h?.answer, oldQuestion:h?.task.question, oldAt:h?.at, oldStatus:h ? readingLabel(h) : null };
  });
  return {...report, previousName:previous.name, stale, decisions, removed, added, reordered,
    unmatchedEarlier:previous.concepts.filter((_,i)=>!report.decisions.some(r=>r.previous===i)).map(n=>n.title) };
}

// Rebuild references from surviving sessions on every read. Never put a derived answer in a version's history.
export function resolveComparison(report, readSession, reportFor, cache) {
  const chain=[], visited=new Set();
  let parent;
  for(let r=report; r && !visited.has(r.currentId); r=r.kind==="version" ? reportFor(r.previousId) : null) {
    if(cache?.has(r.currentId)){parent=cache.get(r.currentId);break;}
    visited.add(r.currentId);
    chain.push(r);
  }
  for(const r of chain.reverse()) {
    const old=readSession(r.previousId), current=readSession(r.currentId);
    if(!old || !current) { parent=undefined; continue; }
    const diff=interpret(r,old,current);
    if(parent?.kind==="version" && diff.kind==="version" && !parent.stale && !diff.stale) {
      for(const row of diff.decisions) {
        const predecessor=parent.decisions[row.previous], origin=predecessor?.origin;
        const oldNode=old.concepts[row.previous], node=current.concepts[row.index];
        if(!origin || row.origin || oldNode.history.length || oldNode.override ||
            origin.goal!==current.goal || origin.goal!==old.goal || ["different","new"].includes(row.relation)) continue;
        row.origin={...origin,path:[...origin.path,current.id]};
        const matches=lineText(node.sourceQuote)===lineText(origin.rule);
        const examined=row.examinedOrigin;
        const bound=examined?.id===origin.id && examined.index===origin.index && examined.attempt===origin.attempt && examined.at===origin.at;
        if(matches && bound && row.covers && row.unchangedScope && predecessor.action==="carry") row.action="carry";
        else if(matches) row.action="verify";
      }
    }
    for (const row of diff.decisions) {
      if (row.examinedOrigin && !row.origin) row.reason="The original answer reviewed for this comparison is no longer available in this version chain. Recheck this decision.";
    }
    parent=diff;
    cache?.set(r.currentId,diff);
  }
  return parent;
}

export function readingLabel(h) {
  if (h.dispute) return "Judgment set aside";
  if (h.coached) return "Practice with help";
  if (["unconfirmed","unscorable"].includes(h.signal)) return "Judgment withheld";
  if (independent(h) && h.crossApplication) return "Applied independently in this artifact";
  if (independent(h)) return h.task.kind === "Transfer" ? "Supported on a changed task" : "Supported on this task";
  return "Recorded attempt · " + (h.signal ?? h.state);
}

export function earlierWorks(current, sessions) {
  // This shortlist is local navigation. Only the selected pair goes to the provider.
  const terms = s => new Set((s.name+" "+s.concepts.map(n=>n.title+" "+n.sourceQuote).join(" "))
    .toLowerCase().match(/[\p{L}\p{N}_]{3,}/gu) ?? []);
  const wanted = terms(current);
  const earlier = sessions.filter(s=>s.created<current.created || (s.created===current.created && s.id<current.id));
  const candidates = earlier.map(s=>({s,words:terms(s)}));
  const frequency = new Map();
  for (const {words} of candidates) for (const word of words) frequency.set(word,(frequency.get(word) ?? 0)+1);
  return candidates.map(({s,words})=>{
    const overlap=[...words].filter(w=>wanted.has(w));
    const score=overlap.reduce((sum,w)=>sum+1/frequency.get(w),0)/Math.sqrt(Math.max(1,words.size));
    return { id:s.id,name:s.name,created:s.created,score };
  }).sort((a,b)=>b.score-a.score || b.created.localeCompare(a.created));
}

export function profile(sessions, reports, includeJournal=true, diffs=new Map()) {
  const byId = new Map(sessions.map(s => [s.id,s]));
  const links=new Map(reports.map(r=>[r.currentId,r]));
  const superseded = new Set();
  for (const r of reports) {
    const previous = byId.get(r.previousId), current = byId.get(r.currentId);
    if (!previous || !current) continue;
    resolveComparison(r,id=>byId.get(id),id=>links.get(id),diffs);
    if (r.kind === "version") superseded.add(previous.id);
  }
  const actions = [], journal = [];
  for (const s of sessions) {
    const diff = diffs.get(s.id);
    if(!superseded.has(s.id)){
      for(const action of learningActions(s.concepts,s.goal,diff?.decisions.map(d=>d.action)))
        actions.push({...action,id:s.id,name:s.name,goal:s.goal,created:s.created});
    }
    s.concepts.forEach((n,i) => {
      if(includeJournal) for (const [attempt,h] of n.history.entries()) journal.push({ id:s.id, name:s.name, index:i, attempt, title:n.title,
        from:h.crossApplication && byId.has(h.task.application?.link.id) ? {id:h.task.application.link.id,index:h.task.application.link.index,name:byId.get(h.task.application.link.id).name} : undefined,
        at:h.at, goal:h.goal ?? "Original goal not recorded", question:h.task.question, context:h.task.context, answer:h.answer,
        anchor:n.sourceQuote, basisQuote:h.basisQuote, rationale:h.rationale, status:readingLabel(h) });
    });
  }
  actions.sort(orderActions);
  journal.sort((a,b)=>(b.at??"").localeCompare(a.at??""));
  return { actions, journal };
}

import { randomUUID } from "node:crypto";
import { AppError } from "./agentaus.js";
import { goalEvidence } from "../public/targets.js";
import { promptFor } from "../public/checks.js";
import { constructionPrompt } from "./application.js";

export const dayMs = 24 * 60 * 60 * 1000;

export function baseline(session, index, diff) {
  const node = session.concepts[index];
  if (!node) return null;
  const entry = goalEvidence(node,session.goal).last;
  const grounded=entry && ((entry.basisSource==="Artifact" && entry.basisQuote===node.sourceQuote && (!entry.task.context || (entry.task.mode==="source" && entry.review?.grounded))) ||
    (entry.task.application && entry.review?.quality==="sound" && entry.review.sourceLine===node.sourceLine));
  if (grounded && !entry.dispute && entry.coached===false && entry.signal==="reasoned" &&
      entry.goal===session.goal && Number.isFinite(Date.parse(entry.at)) &&
      !node.history.slice(node.history.indexOf(entry)+1).some(h=>!h.dispute && ["conflicting","prediction_mismatch"].includes(h.signal))) {
    return {id:session.id,index,attempt:node.history.indexOf(entry),at:entry.at};
  }
  const row=diff?.decisions[index];
  if (!node.history.length && row?.action==="carry" && row.origin) {
    const {id,index:sourceIndex,attempt,at}=row.origin;
    return {id,index:sourceIndex,attempt,at};
  }
  return null;
}

export function lastExposure(node,sourceNode,reference) {
  return Math.max(...[reference.at,...[node,sourceNode].flatMap(n=>[
    ...n.history.map(h=>h.at),...(n.coaching??[]).map(t=>t.at),n.comparisonExposure?.at,n.lastReuseAt
  ])].map(Date.parse).filter(Number.isFinite));
}

export function openRevisit(session,index,reference,source,now=new Date()) {
  const node=session.concepts[index];
  if (!reference || !source || !node) throw new AppError(409,"This decision needs an independent baseline for the current goal first.");
  const pending=promptFor(node);
  if (pending?.revisit && sameReference(pending.revisit.reference,reference)) return;
  if (node.history.length>=20 || (node.replacedTasks?.length??0)>=20)
    throw new AppError(409,"This decision has reached its saved check limit.");
  const exposed=lastExposure(node,source.concepts[reference.index],reference);
  if (pending) (node.replacedTasks??=[]).push({context:pending.context,question:pending.question});
  node.nextTask={key:randomUUID(),kind:"Independent",...constructionPrompt,
    application:{mode:"construct",reason:"chosen",line:node.sourceLine},
    revisit:{reference,started:now.toISOString(),gapMs:Math.max(0,now.getTime()-exposed)}};
  node.pendingChange="Make a fresh pair using the rule in your current work.";
  delete node.pendingUnavailable;
}

export function sameReference(a,b) {
  return !!a && !!b && a.id===b.id && a.index===b.index && a.attempt===b.attempt && a.at===b.at;
}

// Reevaluate the paired evidence locally; removing the earlier source or disputing either answer withdraws the claim.
export function revisitResult(session,index,attempt,read,diff) {
  const node=session.concepts[index], h=node.history[attempt], visit=h?.task?.revisit;
  if (!visit) return null;
  const ref=visit.reference, source=read(ref.id), original=source?.concepts[ref.index]?.history[ref.attempt];
  const linked=ref.id===session.id || (diff?.decisions[index]?.action==="carry" &&
    sameReference(diff.decisions[index].origin,ref));
  const eligible=linked && original?.at===ref.at && original.signal==="reasoned" && original.coached===false &&
    !original.dispute && original.goal===h.goal && session.goal===h.goal && source.goal===h.goal;
  let status="Result withheld or incomplete";
  if (!eligible || h.dispute) status="Evidence pair no longer in scope";
  else if (h.coached || h.independence!=="own") status="Practice with assistance";
  else if (h.signal==="reasoned" && h.review?.quality==="sound" && h.review.sourceLine===node.sourceLine)
    status=visit.gapMs>=dayMs ? "Independent delayed application" : "Independent immediate application";
  return {status,at:h.at,baselineAt:ref.at,gapMs:visit.gapMs};
}

export function initActivity(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS activity (
    session TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    id TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, idx INTEGER,
    calls INTEGER NOT NULL DEFAULT 0, waitMs INTEGER NOT NULL DEFAULT 0, focusMs INTEGER NOT NULL DEFAULT 0,
    goal TEXT, detail TEXT NOT NULL DEFAULT '', PRIMARY KEY(session,id))`);
}

export function recordAction(db,id,kind,index,measurement,detail,goal) {
  db.prepare("INSERT INTO activity(session,id,at,kind,idx,calls,waitMs,detail,goal) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(id,randomUUID(),new Date().toISOString(),kind,Number.isInteger(index)?index:null,measurement.calls,Math.round(measurement.ms),detail,goal);
}

export function saveFocus(db,session,input) {
  if (!session.tracking || typeof input.visit!=="string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.visit) ||
      !Number.isSafeInteger(input.ms) || input.ms<0 || input.ms>dayMs)
    throw new AppError(400,"Invalid timed visit.");
  db.prepare(`INSERT INTO activity(session,id,at,kind,focusMs,goal) VALUES(?,?,?,'timer',?,?)
    ON CONFLICT(session,id) DO UPDATE SET focusMs=max(focusMs,excluded.focusMs) WHERE kind='timer'`)
    .run(session.id,input.visit,new Date().toISOString(),input.ms,session.goal);
}

export function visitRecord(db,s) {
  const rows=db.prepare("SELECT at,kind,idx,calls,waitMs,focusMs,detail,goal FROM activity WHERE session=? ORDER BY at").all(s.id);
  return {rows,notes:s.visitNotes??[],tracking:!!s.tracking,
    focusedMs:rows.reduce((a,r)=>a+r.focusMs,0),waitMs:rows.reduce((a,r)=>a+r.waitMs,0),
    calls:rows.reduce((a,r)=>a+r.calls,0)};
}

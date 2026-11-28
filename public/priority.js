import { goalEvidence } from "./targets.js";
import { ui } from "./i18n.js";
export const stateLabel = {
  assisted: "Practised with help",
  unverified: "Unverified",
  misconception: "Misconception",
  partial: "Partial understanding",
  demonstrated: "Transfer supported",
  supported: "Explanation supported",
};
export function assessedState(entry) {
  if (entry?.coached && entry.signal === "reasoned") return "assisted";
  if (entry?.state === "demonstrated" && entry.task?.kind !== "Transfer")
    return "supported";
  return entry?.state ?? "unverified";
}
export const currentState = (n) => assessedState(
  n.history.findLast((h) => !h.dispute && !["unscorable", "unconfirmed"].includes(h.signal)),
);
export const treatmentLabels = {
  essential: "Essential to understand",
  learn: "Worth learning",
  defer: "Safe to defer",
  delegate: "Reasonably delegatable",
};
export const evidenceLabels = {
  reasoned: "Reasoned application",
  partial: "Incomplete reasoning",
  conflicting: "Conflicting explanation",
  outcome_only: "Outcome without reasoning",
  restatement: "Lesson repeated",
  insufficient: "Insufficient evidence",
  unscorable: "Task needs clarification",
  unconfirmed: "Evidence needs another check",
  prediction_mismatch: "Prediction needs revision",
};
export const treatmentOf = (n) =>
  n.override?.treatment ??
  n.plan?.treatment ??
  (n.importance === "core" ? "essential" : "learn");
const stateRank={misconception:0,partial:1,unverified:2,assisted:2,supported:3,demonstrated:4};

export function briefVisit(){
  try{return globalThis.sessionStorage?.getItem("ownit-brief-visit")==="yes";}catch{return false;}
}
export function visitChoice(){
  return '<label class="hint"><input type="checkbox" id="briefVisit" '+(briefVisit()?'checked':'')+'> '+ui("I have about 10 minutes · suggest one manageable step")+'</label>';
}
export function bindVisitChoice(refresh){
  const choice=document.getElementById("briefVisit");
  if(choice)choice.onchange=()=>{
    try{sessionStorage.setItem("ownit-brief-visit",choice.checked?"yes":"no");}catch{return;}
    refresh();
    document.getElementById("briefVisit")?.focus();
  };
}
export function orderActions(a,b,brief=false) {
  return Number(b.core)-Number(a.core) || Number(b.changed)-Number(a.changed) ||
    (brief ? Number(a.prerequisite)-Number(b.prerequisite) || Number(b.small)-Number(a.small) : 0) ||
    (stateRank[a.state]??2)-(stateRank[b.state]??2) || Number(a.prerequisite)-Number(b.prerequisite) || b.unlocks-a.unlocks ||
    Number(b.small)-Number(a.small) || (b.created??"").localeCompare(a.created??"") || a.index-b.index;
}

export function learningActions(nodes,goal,continuity=[]) {
  const evidence=nodes.map(n=>goalEvidence(n,goal));
  const open=nodes.map((n,i)=>!evidence[i].met && ["essential","learn"].includes(treatmentOf(n)) &&
    !(continuity[i]==="carry" && !n.history.length && !n.override));
  return nodes.flatMap((n,i)=>{
    if(!open[i]) return [];
    const treatment=treatmentOf(n), change=continuity[i];
    const dependents=nodes.filter((_,j)=>open[j] && dependsOn(nodes,j,i));
    return [{index:i,title:n.title,treatment,change,state:evidence[i].state,
      prerequisite:open.some((pending,j)=>pending && dependsOn(nodes,i,j)),core:treatment==="essential" || dependents.some(d=>treatmentOf(d)==="essential"),
      changed:["recheck","separate"].includes(change),unlocks:dependents.length,small:n.plan?.effort==="small",
      reason:n.override?.reason??n.plan?.impact??n.why}];
  });
}
export function recommend(nodes,goal,continuity,brief=briefVisit()) {
  return learningActions(nodes,goal,continuity).sort((a,b)=>orderActions(a,b,brief))[0]?.index??-1;
}
function dependsOn(nodes, index, ancestor) {
  return nodes[index].requires.some(
    (i) => i === ancestor || dependsOn(nodes, i, ancestor),
  );
}

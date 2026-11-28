import { goalEvidence } from "./targets.js";
import {
  evidenceLabels,
  treatmentLabels,
  treatmentOf,
  assessedState,
  stateLabel,
} from "./priority.js";

export function debtPanel(node, escape) {
  const plan = node.plan;
  return `<div class="debt-panel">
    <div class="row"><span class="eyebrow">Your debt plan</span><button id="adjust" class="minor">Adjust priority</button></div>
    <h3>${treatmentLabels[treatmentOf(node)]}</h3>
    <p>${escape(node.override?.reason ?? plan?.why ?? node.why)}</p>
    <details><summary>Why this priority?</summary>
      ${plan ? `<dl class="plan-facts"><dt>Consequence</dt><dd>${escape(plan.impact)}</dd><dt>Learning effort · ${plan.effort}</dt><dd>${escape(plan.effortReason)}</dd></dl>` : "<p>This earlier session has a core/supporting estimate. Update the goal to generate a new plan.</p>"}
      ${node.override ? "<p><b>Earlier suggestion</b> · " + treatmentLabels[plan?.treatment ?? (node.importance === "core" ? "essential" : "learn")] + ". " + escape(plan?.why ?? node.why) + "</p>" : ""}
    </details></div>`;
}
export function reference(h, escape) {
  if (!h.rubric) return "<small>Earlier assessment · original rubric</small>";
  return `<details class="basis"><summary>Inspect judgment basis</summary>
    ${h.task.context && !["Changed situation", "Check scenario"].includes(h.basisSource) ? "<p><b>Tested situation</b></p><pre class=\"anchor\">" + escape(h.task.context) + "</pre>" : ""}
    <p><b>${escape(h.basisSource) + (h.basisLine ? " · line " + h.basisLine : "")}</b></p><pre class="anchor">${escape(h.basisQuote)}</pre><p>${escape(h.basis)}</p>
    ${h.comparedQuote ? "<p><b>Original comparison · line " + escape(h.comparedLine) + "</b></p><pre class=\"anchor\">" + escape(h.comparedQuote) + "</pre>" : ""}
    ${h.firstRationale && (h.review || h.predictionCheck?.status === "mismatch") ? "<p><b>First assessment</b> · " + escape(evidenceLabels[h.firstSignal]) + "</p><p>" + escape(h.firstRationale) + "</p>" : ""}
    ${h.review ? "<p><b>Second check · same Agentaus model</b></p><p>Task: " + escape(h.review.quality.replaceAll("_", " ")) + " · Answer: " + escape(h.review.evidence) + "</p><p>" + escape(h.review.quote) + "</p><p>" + escape(h.review.sourceLine ? "Original artifact · line " + h.review.sourceLine : "Changed situation") + '</p><pre class="anchor">' + escape(h.review.excerpt) + "</pre><p>" + escape(h.review.basis) + "</p>" : ""}
    <small>${escape(h.goal)} · ${escape(h.rubric)}</small></details>`;
}
export function outcome(h, escape) {
  const check = h.predictionCheck;
  if (!check) return '<p class="hint">Explanation assessed by Agentaus.</p>';
  return `<div class="prediction-result"><strong>${check.status === "match" ? "Prediction matches the checked result" : "Prediction differs from the checked result"}</strong>
    <p>You chose ${escape(check.selected)}. Checked result: ${escape(check.expected)}.</p>
    <p>${escape(check.witness)} The local check covers this outcome. Agentaus assesses reasoning separately when needed.</p></div>`;
}
export function evidenceName(h) {
  if (h?.coached && h.signal === "reasoned") return "Supported with tutor help";
  return h
    ? assessedState(h) === "supported"
      ? stateLabel.supported
      : (evidenceLabels[h.signal] ?? stateLabel[h.state])
    : "Not assessed";
}
export function nodeCard(node, i, selected, next, nodes, escape, goal, continuity) {
  const { last, state } = goalEvidence(node, goal);
  const carried=continuity==="carry" && !node.history.length && !node.override;
  return `<button class="node ${i === selected ? "selected" : ""}" aria-pressed="${i === selected}" data-node="${i}">
    <span class="state ${state}">${escape(carried ? "Earlier answer applies" : last ? stateLabel[state] : "Not assessed")}</span>
    <strong>${i + 1}. ${escape(node.title)}</strong><small>${treatmentLabels[treatmentOf(node)]}${i === next ? " · Suggested next" : ""}</small>
    ${node.requires.length ? "<small>↳ Needs " + node.requires.map((k) => escape(nodes[k].title)).join(", ") + "</small>" : ""}</button>`;
}

import { ui } from "./i18n.js";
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
    <div class="row"><span class="eyebrow">${ui("Your debt plan")}</span><button id="adjust" class="minor">${ui("Adjust priority")}</button></div>
    <h3>${ui(treatmentLabels[treatmentOf(node)])}</h3>
    <p>${escape(node.override?.reason ?? plan?.why ?? node.why)}</p>
    <details><summary>${ui("Why this priority?")}</summary>
      ${plan ? `<dl class="plan-facts"><dt>${ui("Consequence")}</dt><dd>${escape(plan.impact)}</dd><dt>${ui("Learning effort ·")} ${ui(plan.effort)}</dt><dd>${escape(plan.effortReason)}</dd></dl>` : ("<p>" + ui("This earlier session has a core/supporting estimate. Update the goal to generate a new plan.") + "</p>")}
      ${node.override ? ("<p><b>" + ui("Earlier suggestion") + "</b> · ") + ui(treatmentLabels[plan?.treatment ?? (node.importance === "core" ? "essential" : "learn")]) + ". " + escape(plan?.why ?? node.why) + "</p>" : ""}
    </details></div>`;
}
export function reference(h, escape) {
  if (!h.rubric) return ("<small>" + ui("Earlier assessment · original rubric") + "</small>");
  return `<details class="basis"><summary>${ui("Inspect judgment basis")}</summary>
    ${h.task.context && !["Changed situation", "Check scenario"].includes(h.basisSource) ? ("<p><b>" + ui("Tested situation") + "</b></p><pre class=\"anchor\">") + escape(h.task.context) + "</pre>" : ""}
    <p><b>${escape(ui(h.basisSource)) + (h.basisLine ? (" " + ui("· line") + " ") + h.basisLine : "")}</b></p><pre class="anchor">${escape(h.basisQuote)}</pre><p>${escape(h.basis)}</p>
    ${h.comparedQuote ? ("<p><b>" + ui("Original comparison · line") + " ") + escape(h.comparedLine) + "</b></p><pre class=\"anchor\">" + escape(h.comparedQuote) + "</pre>" : ""}
    ${h.firstRationale && (h.review || h.predictionCheck?.status === "mismatch") ? ("<p><b>" + ui("First assessment") + "</b> · ") + escape(ui(evidenceLabels[h.firstSignal])) + "</p><p>" + escape(h.firstRationale) + "</p>" : ""}
    ${h.review ? ("<p><b>" + ui("Second check · same Agentaus model") + "</b></p><p>" + ui("Task:") + " ") + escape(ui(h.review.quality.replaceAll("_", " "))) + (" " + ui("· Answer:") + " ") + escape(ui(h.review.evidence)) + "</p><p>" + escape(h.review.quote) + "</p><p>" + escape(h.review.sourceLine ? (ui("Original artifact · line") + " ") + h.review.sourceLine : ui("Changed situation")) + '</p><pre class="anchor">' + escape(h.review.excerpt) + "</pre><p>" + escape(h.review.basis) + "</p>" : ""}
    <small>${escape(h.goal)} · ${escape(h.rubric)}</small></details>`;
}
export function outcome(h, escape) {
  const check = h.predictionCheck;
  if (!check) return ("<p class=\"hint\">" + ui("Explanation assessed by Agentaus.") + "</p>");
  return `<div class="prediction-result"><strong>${check.status === "match" ? ui("Prediction matches the checked result") : ui("Prediction differs from the checked result")}</strong>
    <p>${ui("You chose")} ${escape(ui(check.selected))}${ui(". Checked result:")} ${escape(ui(check.expected))}.</p>
    <p>${escape(check.witness)} ${ui("The local check covers this outcome. Agentaus assesses reasoning separately when needed.")}</p></div>`;
}
export function evidenceName(h) {
  if (h?.coached && h.signal === "reasoned") return ui("Supported with tutor help");
  return h
    ? assessedState(h) === "supported"
      ? stateLabel.supported
      : (evidenceLabels[h.signal] ?? stateLabel[h.state])
    : ui("Not assessed");
}
export function nodeCard(node, i, selected, next, nodes, escape, goal, continuity) {
  const { last, state } = goalEvidence(node, goal);
  const carried=continuity==="carry" && !node.history.length && !node.override;
  return `<button class="node ${i === selected ? "selected" : ""}" aria-pressed="${i === selected}" data-node="${i}">
    <span class="state ${state}">${escape(carried ? ui("Earlier answer applies") : last ? ui(stateLabel[state]) : ui("Not assessed"))}</span>
    <strong>${i + 1}. ${escape(node.title)}</strong><small>${ui(treatmentLabels[treatmentOf(node)])}${i === next ? (" " + ui("· Suggested next")) : ""}</small>
    ${node.requires.length ? ("<small>" + ui("↳ Needs") + " ") + node.requires.map((k) => escape(nodes[k].title)).join(", ") + "</small>" : ""}</button>`;
}

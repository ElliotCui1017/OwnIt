import { goalEvidence, targetOf, targets } from "./targets.js";
import { recommend, treatmentOf } from "./priority.js";
import { evidenceName } from "./study-panels.js";

export function focusPanel(node, goal, e, continuity) {
  const { met, last } = goalEvidence(node, goal);
  const carried=continuity==="carry" && !node.history.length && !node.override;
  const parked = ["defer", "delegate"].includes(treatmentOf(node));
  return `<section class="focus-panel"><div class="row"><span class="eyebrow">Enough for your goal</span><button id="depth" class="minor">Change depth</button></div>
    <h3>${parked ? "A check you can leave for later" : e(targets[targetOf(node)])}</h3>
    ${!node.basis || node.history.length ? "<p>"+e(node.override?.reason ?? node.plan?.why ?? node.why)+"</p>" : ""}
    <small>${parked ? "Outside your current learning queue." : carried ? "Your earlier answer covers this unchanged rule. You can stop here." : met ? "Target supported on the recorded task." : last ? e(evidenceName(last)) + " · target still open." : "No assessed answer for this goal yet."}</small></section>`;
}

export function tutorPanel(node, e, checking) {
  const turns = node.coaching ?? [];
  const last = turns.at(-1);
  const turn = t => `<blockquote>${e(t.request)}</blockquote><p>${e(t.explanation)}</p><p class="worked">${e(t.example)}</p>${t.sourceQuote ? '<details><summary>Source used by the tutor</summary><blockquote>' + e(t.sourceQuote) + '</blockquote></details>' : ""}`;
  return `<section class="tutor"><div class="row"><h3>Work it through</h3><button id="askTutor" class="secondary">${last ? "Ask a follow-up" : "Help me understand"}</button></div>
    ${checking ? "<p>"+(last?"Earlier explanations are saved.":"You can start with an explanation or a worked example.")+"</p>" : last ? turn(last) : "<p>Ask about an unfamiliar word or work through a smaller example before answering.</p>"}
    ${!checking && turns.length > 1 ? '<details><summary>Earlier explanations (' + (turns.length - 1) + ')</summary>' + turns.slice(0,-1).map(turn).join("") + '</details>' : ""}</section>`;
}

export function learningSummary(session, e, interactive = true) {
  const next = recommend(session.concepts, session.goal, session.continuity);
  const decision = session.concepts[next];
  const evidence = decision && goalEvidence(decision, session.goal).last;
  let action = "You can stop here. Revisit a decision from memory on another day.";
  if (decision) {
    const step = decision.pendingUnavailable ? "Open a fresh check for this goal." :
      !evidence ? "Explain the decision using the source facts." :
      evidence.signal === "reasoned" ? "Try a changed situation in your own words." :
      "Compare your original reasoning with the source, then work through a smaller example.";
    action = decision.title + " · " + step;
  }
  return `<p>${e(session.goal)}</p><div class="focus-panel"><strong>${e(action)}</strong>
    ${next < 0 || !interactive ? "" : '<button class="minor" id="summaryNext">Open this decision →</button>'}</div>` +
    session.concepts.map((n,i) => {
      const { met, last } = goalEvidence(n, session.goal);
      const treatment = treatmentOf(n);
      const first = n.history[0];
      const recent = n.history.at(-1);
      const mode = last?.coached ? "Practice with help" : last?.task.kind === "Transfer" ? "Changed situation" :
        last ? "Answered without in-app help on this question" : "";
      const scope = treatment === "delegate" ? "Can delegate with a check" : treatment === "defer" ? "Deferred" :
        session.continuity?.[i] === "carry" && !n.history.length && !n.override ? "Earlier answer applies to this decision" : met ? "Enough for this target" : "Target still open";
      return `<article class="summary-item"><small>${e(scope)}</small><h3>${e(n.title)}</h3>
        <p>${e(targets[targetOf(n)])}. ${e(n.override?.reason ?? n.plan?.why ?? n.why)}</p>
        ${n.coaching?.length ? '<p>First question you brought: “' + e(n.coaching[0].request) + '”</p>' : ""}
        ${first ? '<p>First answer · ' + e(evidenceName(first)) + (first.dispute ? " · set aside" : "") + '</p><blockquote>' + e(first.answer) + '</blockquote>' : '<p>No answer recorded.</p>'}
        ${last ? '<p><b>' + e(mode) + '</b> · ' + e(evidenceName(last)) + '</p>' : ''}
        ${recent && recent !== last ? '<p>Latest saved response · ' + e(evidenceName(recent)) + (recent.goal !== session.goal ? ' · earlier goal' : recent.dispute ? ' · set aside' : recent.coached ? ' · practice with help' : '') + '</p>' : ''}
        ${n.history.length ? '<details><summary>Answers and judgment basis</summary>' + n.history.map(h => '<p><b>' + e(h.task.question) + '</b></p><p>' + e(h.task.context) + '</p><blockquote>' + e(h.answer) + '</blockquote><p>' + e(h.rationale) + '</p><p>' + e(h.basisQuote) + ' ' + e(h.basis) + '</p>' + (h.dispute ? '<p>Set aside · ' + e(h.dispute.reason) + '</p>' : '')).join("") + '</details>' : ''}
        </article>`;
    }).join("") + (session.revisits?.some(x=>x.results.length)
      ? "<p class='hint'>Open Evidence over time on the decision to inspect the dates, interval and current status of its return check.</p>"
      : "<p class='hint'>These answers cover the tasks you tried. A later independent attempt can provide evidence about retention.</p>");
}

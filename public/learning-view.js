import { ui } from "./i18n.js";
import { goalEvidence, targetOf, targets } from "./targets.js";
import { recommend, treatmentOf } from "./priority.js";
import { evidenceName } from "./study-panels.js";

export function focusPanel(node, goal, e, continuity) {
  const { met, last } = goalEvidence(node, goal);
  const carried=continuity==="carry" && !node.history.length && !node.override;
  const parked = ["defer", "delegate"].includes(treatmentOf(node));
  return `<section class="focus-panel"><div class="row"><span class="eyebrow">${ui("Enough for your goal")}</span><button id="depth" class="minor">${ui("Change depth")}</button></div>
    <h3>${parked ? ui("A check you can leave for later") : e(ui(targets[targetOf(node)]))}</h3>
    ${!node.basis || node.history.length ? "<p>"+e(node.override?.reason ?? node.plan?.why ?? node.why)+"</p>" : ""}
    <small>${parked ? ui("Outside your current learning queue.") : carried ? ui("Your earlier answer covers this unchanged rule. You can stop here.") : met ? ui("Target supported on the recorded task.") : last ? e(ui(evidenceName(last))) + (" " + ui("· target still open.")) : ui("No assessed answer for this goal yet.")}</small></section>`;
}

export function tutorPanel(node, e, checking) {
  const turns = node.coaching ?? [];
  const last = turns.at(-1);
  const turn = t => `<blockquote>${e(t.request)}</blockquote><p>${e(t.explanation)}</p><p class="worked">${e(t.example)}</p>${t.boundary?`<section class="block"><strong>${ui("Check a case where the first condition passes")}</strong><p>${e(t.boundary.situation)} ${e(t.boundary.consequence)}</p><small>${ui("Source line")} ${t.boundary.line}</small><pre class="anchor">${e(t.boundary.quote)}</pre></section>`:""}${t.sourceQuote ? ("<details><summary>" + ui("Source used by the tutor") + "</summary><blockquote>") + e(t.sourceQuote) + '</blockquote></details>' : ""}`;
  return `<section class="tutor"><div class="row"><h3>${ui("Work it through")}</h3><button id="askTutor" class="secondary">${last ? ui("Ask a follow-up") : ui("Help me understand")}</button></div>
    ${checking ? "<p>"+(last?ui("Earlier explanations are saved."):ui("You can start with an explanation or a worked example."))+"</p>" : last ? turn(last) : ("<p>" + ui("Ask about an unfamiliar word or work through a smaller example before answering.") + "</p>")}
    ${!checking && turns.length > 1 ? ("<details><summary>" + ui("Earlier explanations (")) + (turns.length - 1) + ')</summary>' + turns.slice(0,-1).map(turn).join("") + '</details>' : ""}</section>`;
}

export function learningSummary(session, e, interactive = true) {
  const next = recommend(session.concepts, session.goal, session.continuity);
  const decision = session.concepts[next];
  const evidence = decision && goalEvidence(decision, session.goal).last;
  let action = ui("You can stop here. Revisit a decision from memory on another day.");
  if (decision) {
    const step = decision.pendingUnavailable ? ui("Open a fresh check for this goal.") :
      !evidence ? ui("Explain the decision using the source facts.") :
      evidence.signal === "reasoned" ? ui("Try a changed situation in your own words.") :
      ui("Compare your original reasoning with the source, then work through a smaller example.");
    action = decision.title + " · " + step;
  }
  return `<p>${e(session.goal)}</p><div class="focus-panel"><strong>${e(action)}</strong>
    ${next < 0 || !interactive ? "" : ("<button class=\"minor\" id=\"summaryNext\">" + ui("Open this decision →") + "</button>")}</div>` +
    session.concepts.map((n,i) => {
      const { met, last } = goalEvidence(n, session.goal);
      const treatment = treatmentOf(n);
      const first = n.history[0];
      const recent = n.history.at(-1);
      const mode = last?.coached ? ui("Practice with help") : last?.task.kind === "Transfer" ? ui("Changed situation") :
        last ? ui("Answered without in-app help on this question") : "";
      const scope = treatment === "delegate" ? ui("Can delegate with a check") : treatment === "defer" ? ui("Deferred") :
        session.continuity?.[i] === "carry" && !n.history.length && !n.override ? ui("Earlier answer applies to this decision") : met ? ui("Enough for this target") : ui("Target still open");
      return `<article class="summary-item"><small>${e(scope)}</small><h3>${e(n.title)}</h3>
        <p>${e(ui(targets[targetOf(n)]))}. ${e(n.override?.reason ?? n.plan?.why ?? n.why)}</p>
        ${n.coaching?.length ? ("<p>" + ui("First question you brought: “")) + e(n.coaching[0].request) + '”</p>' : ""}
        ${first ? ("<p>" + ui("First answer ·") + " ") + e(ui(evidenceName(first))) + (first.dispute ? (" " + ui("· set aside")) : "") + '</p><blockquote>' + e(first.answer) + '</blockquote>' : ("<p>" + ui("No answer recorded.") + "</p>")}
        ${last ? '<p><b>' + e(mode) + '</b> · ' + e(ui(evidenceName(last))) + '</p>' : ''}
        ${recent && recent !== last ? ("<p>" + ui("Latest saved response ·") + " ") + e(ui(evidenceName(recent))) + (recent.goal !== session.goal ? (" " + ui("· earlier goal")) : recent.dispute ? (" " + ui("· set aside")) : recent.coached ? (" " + ui("· practice with help")) : '') + '</p>' : ''}
        ${n.history.length ? ("<details><summary>" + ui("Answers and judgment basis") + "</summary>") + n.history.map(h => '<p><b>' + e(h.task.question) + '</b></p><p>' + e(h.task.context) + '</p><blockquote>' + e(h.answer) + '</blockquote><p>' + e(h.rationale) + '</p><p>' + e(h.basisQuote) + ' ' + e(h.basis) + '</p>' + (h.dispute ? ("<p>" + ui("Set aside ·") + " ") + e(h.dispute.reason) + '</p>' : '')).join("") + '</details>' : ''}
        </article>`;
    }).join("") + (session.revisits?.some(x=>x.results.length)
      ? ("<p class='hint'>" + ui("Open Evidence over time on the decision to inspect the dates, interval and current status of its return check.") + "</p>")
      : ("<p class='hint'>" + ui("These answers cover the tasks you tried. A later independent attempt can provide evidence about retention.") + "</p>"));
}

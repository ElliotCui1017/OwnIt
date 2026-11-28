import { ui } from "./i18n.js";
import { evidenceName, outcome, reference } from "./study-panels.js";
import { treatmentLabels } from "./priority.js";

// Read only the public, committed demonstration. No session creation or model call.
export async function showRecording(main, escape) {
  const response = await fetch("/api/example");
  if (!response.ok) throw Error(ui("The bundled case could not be opened."));
  const { caseStudy, comparison, disagreement } = await response.json();
  const s = caseStudy.session,
    n = s.concepts[caseStudy.index];
  const [first, last] = n.history;
  const pageNames = [ui("Debt decision"), ui("First answer"), ui("Transfer check"), ui("Disputed answer")];
  function draw(step) {
    document.title = pageNames[step] + (" " + ui("· Recorded OwnIt case"));
    const buttons = pageNames
      .map(
        (label, i) =>
          `<button class="${i === step ? "primary" : "secondary"}" data-step="${i}" aria-pressed="${i === step}">${label}</button>`,
      )
      .join("");
    let content;
    if (step === 0) {
      content = `<span class="eyebrow">${ui("Maintenance goal")}</span><h2>${escape(n.title)}</h2>
        <pre class="anchor">${escape(n.sourceQuote)}</pre><h3>${ui(treatmentLabels[n.plan.treatment])}</h3><p>${escape(n.plan.why)}</p>
        <h3>${ui("What could go wrong?")}</h3><p>${escape(n.plan.impact)}</p>
        <h3>${ui("What if my role changes?")}</h3><p>${ui("In a separate saved Agentaus run, a maintainer became a customer-facing presenter. One decision changed as follows.")}</p><p>${escape(comparison.updated)}</p>
        <div class="case-plans">${comparison.concepts.filter((c) => c.previous === "essential" && c.updated.treatment === "delegate").map((c) => `<article><strong>${escape(c.title)}</strong><p>${ui(treatmentLabels[c.previous])} → ${ui(treatmentLabels[c.updated.treatment])}</p><p class="subtle">${escape(c.updated.why)}</p></article>`).join("")}</div>`;
    } else if (step === 3) {
      const { task, result } = disagreement;
      content = `<span class="eyebrow">${ui("Saved RC experiment · synthetic answer")}</span><h2>${ui("When the checks disagree")}</h2>
        <p>${escape(task.context)}</p><h3>${escape(task.question)}</h3><blockquote>${escape(task.answer)}</blockquote>
        <h3>${ui("First assessment · incomplete reasoning")}</h3><p>${escape(result.firstRationale)}</p>
        <h3>${ui("Second assessment · explanation supported")}</h3><p>${escape(result.review.basis)}</p>
        <h3>${ui("What OwnIt saved")}</h3><p>${escape(result.rationale)} ${ui("The case was labelled as a valid explanation before either call. It missed that target.")}</p>`;
    } else {
      const check = step === 1 ? first : last;
      content = `<span class="eyebrow">${escape(ui(check.task.kind))} ${ui("· Synthetic learner")}</span><h2>${escape(ui(evidenceName(check)))}</h2>
        ${check.task.context ? '<p class="anchor">' + escape(check.task.context) + "</p>" : ""}
        <h3>${ui("Question")}</h3><p>${escape(check.task.question)}</p>
        <h3>${ui("Submitted answer")}</h3><blockquote>${escape(check.answer)}</blockquote>
        <h3>${ui("Judgment")}</h3><p>${escape(check.rationale)}</p>
        ${outcome(check, escape)}
        ${reference(check, escape)}
        <h3>${step === 1 ? ui("Worked lesson") : ui("Evidence on these two tasks")}</h3><p>${step === 1 ? escape(check.lesson) : escape(evidenceName(first)) + " → " + escape(evidenceName(last))}</p>`;
    }
    main.innerHTML = `<section class="record-head"><span class="eyebrow">${ui("Recorded Agentaus run · synthetic answers")}</span><h1>${ui("Who owns the cache decision?")}</h1><p>${ui("A shipping quote can look right even when its builder misunderstands when it expires.")}</p></section>
      <div class="actions case-steps" aria-label="${ui("Recorded case steps")}">${buttons}</div>
      <div class="case-layout"><section class="panel study-content case-content">${content}</section>
      <aside class="case-notes"><h3>${ui("Why OwnIt exists")}</h3><p>${ui("After a business degree, the builder began studying computing at ANU. Coding agents made it possible to ship more complex software than the builder could confidently explain.")}</p>
      <h3>${ui("Understanding debt")}</h3><p>${ui("Which decisions should the builder personally own? A change in responsibility can change that answer even when the code stays identical.")}</p>
      <h3>${ui("Where Agentaus comes in")}</h3><p>${ui("These screens read saved API responses and make zero live calls. The starter supplies the first plan and question. Agentaus judged the synthetic answers, generated the lesson and transfer task, and checked the changed answer again. Both judgments came from the same model and can share an error. A separate Agentaus run compared priorities across goals. Human learning and retention still need a participant trial.")}</p></aside></div>
      <div class="actions"><a class="secondary" href="/">${ui("Open your workspace")}</a><a class="secondary" href="/?self=1">${ui("Learn OwnIt with OwnIt")}</a></div>`;
    main.querySelectorAll("[data-step]").forEach(
      (button) =>
        (button.onclick = () => {
          draw(Number(button.dataset.step));
          main.querySelector('[aria-pressed="true"]').focus();
        }),
    );
  }
  draw(0);
}

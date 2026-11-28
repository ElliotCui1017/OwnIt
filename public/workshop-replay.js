import { briefView } from "./workshop-brief.js";
import { learningSummary } from "./learning-view.js";

export async function showWorkshopReplay(main, e) {
  const res = await fetch("/api/workshop-replay");
  if (!res.ok) throw Error("Could not open the saved workshop.");
  const { assessment, teaching } = await res.json();
  const n = assessment.concepts[0];
  const [first, transfer] = n.history;
  const names = ["The decision", "Getting unstuck", "A changed room", "Where to stop"];
  function draw(i) {
    let body;
    if (i === 0) {
      body = `<span class="eyebrow">Original room · 12 places</span><h2>Is the fuller class the better choice?</h2>
        <p>${e(assessment.goal)}.</p>${briefView(assessment.source,e)}
        <h3>The first synthetic answer</h3><blockquote>${e(first.answer)}</blockquote>
        <p>${e(first.predictionCheck.witness)}</p><p>The answer used demand alone. Choosing next week’s workshop also requires accounting for the money each seat brings in and the charge paid once.</p>`;
    } else if (i === 1) {
      body = `<span class="eyebrow">Two saved tutor exchanges · revised context</span><h2>Ask about the step that lost you</h2>
        ${teaching.map(t => `<blockquote>${e(t.request)}</blockquote><p>${e(t.explanation)}</p><div class="worked"><b>A different example</b><p>${e(t.example)}</p></div><details><summary>Source used by the tutor</summary><p>${e(t.sourceQuote)}</p></details>`).join("")}
        <p class="hint">These replies come from a separate rerun of the same two questions after a grounding fix. The earlier tutor confused setup with a per-item cost. Asking for help creates no assessed answer.</p>`;
    } else if (i === 2) {
      body = `<span class="eyebrow">Same principle · a new constraint</span><h2>Only Print can use the extra room</h2><p>${e(transfer.task.context)}</p>
        <h3>${e(transfer.task.question)}</h3><blockquote>${e(transfer.answer)}</blockquote>
        <p><strong>Local result.</strong> ${e(transfer.predictionCheck.witness)}</p>
        <p><strong>Agentaus on the reasoning.</strong> ${e(transfer.rationale)}</p>
        <details><summary>Second reading from the same model</summary><p>${e(transfer.review.basis)}</p></details>`;
    } else {
      body = `<span class="eyebrow">Evidence for the stated goal</span><h2>What would be worth doing next?</h2>` + learningSummary(assessment, e, false);
    }
    main.innerHTML = `<section class="record-head"><span class="eyebrow">OwnIt V1.1 · saved Agentaus responses</span><h1>One room, two workshops</h1><p>A fictional decision and scripted answers. You can try the same steps on a piece of your own work.</p></section>
      <nav class="actions case-steps" aria-label="Replay steps">${names.map((name,j) => '<button data-step="' + j + '" aria-pressed="' + (i===j) + '" class="' + (i===j?'primary':'secondary') + '">' + e(name) + '</button>').join("")}</nav>
      <section class="panel study-content replay-panel">${body}</section>
      <div class="actions">${i<3 ? '<button id="forward" class="primary">Next · ' + e(names[i+1]) + ' →</button>' : '<a href="/?workshop=1" class="primary">Try the workshop yourself</a>'}
      <a class="secondary" href="/?example=1">See the code case</a><a class="secondary" href="/?import=1">Use your own work</a></div>`;
    document.title = names[i] + " · OwnIt workshop replay";
    function go(j) { draw(j); main.querySelector('button[aria-pressed="true"]').focus(); }
    for (const b of main.querySelectorAll("[data-step]")) b.onclick = () => go(Number(b.dataset.step));
    const next = main.querySelector("#forward");
    if (next) next.onclick = () => go(i+1);
  }
  draw(0);
}

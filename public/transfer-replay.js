import { ui } from "./i18n.js";
export async function showTransferReplay(main,esc) {
  const response=await fetch("/api/transfer-demo");
  if(!response.ok) throw Error(ui("The recorded application is unavailable."));
  const {original,paired,restricted,incompatible,lineage}=await response.json();
  const quote=s=>'<blockquote class="verbatim">'+esc(s)+'</blockquote>';
  const reading=h=>`<details><summary>${ui("Read the scripted answer and review")}</summary>${quote(h.answer)}<p>${esc(h.review.basis)}</p></details>`;
  main.innerHTML=`<article class="panel replay-panel study-content"><p class="hint">${ui("Recorded Agentaus checks · synthetic learner")}</p>
    <h1>${ui("From field kits to rehearsal time")}</h1><p>${ui("A learner could allocate stock after allowing for earlier promises. Could the same reasoning help them schedule a rehearsal?")}</p>
    <details><summary>${ui("Original field kit evidence")}</summary><p>${esc(original.task.question)}</p>${quote(original.answer)}</details>
    <section class="summary-item"><h2>${ui("Try the principle in a new setting")}</h2><p>${esc(paired.task.question)}</p>${quote(paired.task.context)}${reading(paired)}</section>
    <section class="summary-item"><h2>${ui("When enough time still isn't enough")}</h2><p>${ui("The restricted theatre also has a noise curfew. The learner constructed two cases, held the scene and booking fixed, and moved the curfew.")}</p>${reading(restricted)}</section>
    <section class="summary-item"><h2>${ui("Where the old rule breaks")}</h2><p>${esc(incompatible.reason)}</p>${quote(incompatible.newQuote)}</section>
    <section class="summary-item"><h2>${ui("Follow the evidence through three versions")}</h2><p>${ui("The field kit allocation rule stayed in scope while pickup records changed. The third version points back to the original answer.")}</p>${quote(lineage.origin.answer)}</section>
    <p class="hint">${ui("These immediate checks record reasoning on the displayed cases. Retention has not been tested.")}</p>
    <div class="actions"><a class="primary" href="/?import=1">${ui("Try your own work →")}</a><a class="secondary" href="/?changes=1">${ui("Explore the earlier version demo")}</a></div></article>`;
  document.title=ui("Cross-artifact application · OwnIt");
}

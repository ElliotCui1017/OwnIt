export async function showTransferReplay(main,esc) {
  const response=await fetch("/api/transfer-demo");
  if(!response.ok) throw Error("The recorded application is unavailable.");
  const {original,paired,restricted,incompatible,lineage}=await response.json();
  const quote=s=>'<blockquote class="verbatim">'+esc(s)+'</blockquote>';
  const reading=h=>`<details><summary>Read the scripted answer and review</summary>${quote(h.answer)}<p>${esc(h.review.basis)}</p></details>`;
  main.innerHTML=`<article class="panel replay-panel study-content"><p class="hint">Recorded Agentaus checks · synthetic learner</p>
    <h1>From field kits to rehearsal time</h1><p>A learner could allocate stock after allowing for earlier promises. Could the same reasoning help them schedule a rehearsal?</p>
    <details><summary>Original field kit evidence</summary><p>${esc(original.task.question)}</p>${quote(original.answer)}</details>
    <section class="summary-item"><h2>Try the principle in a new setting</h2><p>${esc(paired.task.question)}</p>${quote(paired.task.context)}${reading(paired)}</section>
    <section class="summary-item"><h2>When enough time still isn't enough</h2><p>The restricted theatre also has a noise curfew. The learner constructed two cases, held the scene and booking fixed, and moved the curfew.</p>${reading(restricted)}</section>
    <section class="summary-item"><h2>Where the old rule breaks</h2><p>${esc(incompatible.reason)}</p>${quote(incompatible.newQuote)}</section>
    <section class="summary-item"><h2>Follow the evidence through three versions</h2><p>The field kit allocation rule stayed in scope while pickup records changed. The third version points back to the original answer.</p>${quote(lineage.origin.answer)}</section>
    <p class="hint">These immediate checks record reasoning on the displayed cases. Retention has not been tested.</p>
    <div class="actions"><a class="primary" href="/?import=1">Try your own work →</a><a class="secondary" href="/?changes=1">Explore the earlier version demo</a></div></article>`;
  document.title="Cross-artifact application · OwnIt";
}

export async function showChangeReplay(main, esc) {
  const response=await fetch("/api/continuity-demo");
  if(!response.ok) throw Error("The recorded comparison is unavailable.");
  const {baseline,version,caption,stamp,held,next}=await response.json();
  const quote=s=>"<blockquote class='verbatim'>"+esc(s)+"</blockquote>";
  const diff=(r,old,current)=>`<div class="pair"><section><small>${esc(old)} · line ${r.oldLine}</small>${quote(r.oldQuote)}</section>
    <section><small>${esc(current)} · line ${r.newLine}</small>${quote(r.newQuote)}</section></div><p>${esc(r.reason)}</p>`;
  const pages=[
    ["The original desk","What did the learner actually show?",()=>baseline.map(n=>`<article class="summary-item"><h3>${esc(n.title)}</h3><p>${esc(n.history[0].task.question)}</p>${quote(n.history[0].answer)}<small>${esc(n.history[0].rationale)}</small></article>`).join("")],
    ["A revised rule","What needs attention after the edit?",()=>`<section class="focus-panel"><small>Next learning action</small><h3>${esc(next.title)}</h3><p>${esc(next.reason)}</p></section>`+
      version.decisions.map(r=>`<article class="summary-item"><h3>${r.action==="carry"?"Keep the earlier answer in scope":"Check the revised decision"}</h3>${diff(r,"Earlier version","New version")}
      <details><summary>Earlier evidence</summary>${quote(r.oldAnswer)}</details></article>`).join("")],
    ["A different artifact","Would the old answer count for caption approval?",()=>diff(caption,"Original desk","Caption desk")+
      `<h3>What happened on a fresh check</h3><p>${esc(held.task.question)}</p>${quote(held.answer)}<p>${esc(held.rationale)}</p>`],
    ["A misleading match","What if one reviewer signs twice?",()=>diff(stamp,"Original desk","Stamp desk")+
      `<p>The original answer stays with the original desk. The stamp decision stays open for a check.</p>
      <a class="primary" href="/?import=1">Try with your own work →</a>`]
  ];
  function render(i){
    const [label,title,body]=pages[i];
    main.innerHTML=`<section class="panel replay-panel study-content"><p class="hint">Recorded Agentaus responses · scripted learner · read-only</p>
    <small>${i+1} / ${pages.length} · ${esc(label)}</small><h1>${esc(title)}</h1>${body()}
    <div class="actions"><button class="secondary" id="back" ${i===0?"disabled":""}>Back</button>
    ${i<pages.length-1?'<button class="primary" id="forward">'+esc(pages[i+1][0])+' →</button>': '<a class="secondary" href="/?changes=1">Replay</a>'}</div></section>`;
    main.querySelector("#back").onclick=()=>render(i-1);
    if(main.querySelector("#forward"))main.querySelector("#forward").onclick=()=>render(i+1);
    main.focus();window.scrollTo(0,0);
  }
  document.title="Understanding debt across revisions · OwnIt";render(0);
}

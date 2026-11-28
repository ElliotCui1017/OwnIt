import { recommend, treatmentLabels, treatmentOf } from "./priority.js";
import {briefVisit,orderActions} from "./priority.js";
import { goalEvidence } from "./targets.js";

const labels = {
  partial:"Earlier reasoning covers part · check the new condition", carry:"Earlier evidence still applies", verify:"Try one check here", separate:"Similar wording, different rule",
  recheck:"Changed decision · check again", study:"Open learning decision", review:"Goal changed · review comparison"
};
const sessionLink = (id,index=0) => "/?session="+encodeURIComponent(id)+"&concept="+index;
const date = value => value ? new Date(value).toLocaleString() : "Time unavailable";

export function profileView(p, esc) {
  const actions = p.actions.toSorted((a,b)=>orderActions(a,b,briefVisit())).map(a=>`<section class="guide-item"><small>${esc(a.name)} · ${esc(a.treatment)}</small>
    <h3><a href="${sessionLink(a.id,a.index)}">${esc(a.title)} ↗</a></h3><p>${esc(a.reason)}</p>
    <p class="hint">Goal · ${esc(a.goal)}${a.change ? " · "+labels[a.change] : ""}${a.unlocks ? " · Helps with "+a.unlocks+" later decision(s)" : ""}</p></section>`);
  return `<p>Choose what to work on across your current artifacts. You can adjust any decision under Priority and delegation in its session.</p>
    <h3>Next learning action</h3>${actions.shift() ?? "<p>No open learn-now decisions. Import work or revisit a saved priority.</p>"}
    ${actions.length ? "<details><summary>Other open actions ("+actions.length+")</summary>"+actions.join("")+"</details>" : ""}
    <h3>Evidence from your sessions</h3><p class="hint">Each answer applies to its own task and date. Open a decision to inspect any later return checks and the interval they covered.</p>
    ${p.journal.map(e=>`<details class="block"><summary>${esc(e.name)} · ${esc(e.title)} · ${esc(e.status)}</summary><small>${esc(date(e.at))}</small>
    <p>Goal · ${esc(e.goal)}</p><blockquote>${esc(e.anchor)}</blockquote><p>${esc(e.context)} ${esc(e.question)}</p>
    <strong>Your answer</strong><p class="verbatim">${esc(e.answer)}</p><p>${esc(e.rationale)}</p>
    <blockquote>${esc(e.basisQuote)}</blockquote>${e.from ? `<p>Earlier reasoning from <a href="${sessionLink(e.from.id,e.from.index)}">${esc(e.from.name)}</a>. This answer was assessed on the new facts above.</p>` : ""}<a href="${sessionLink(e.id,e.index)}">Open original decision ↗</a></details>`).join("") ||
    "<p>Your first saved answer will appear here.</p>"}`;
}

export function bindContinuity({session, api, html, modal, submit, openSession, suggested, suggestedKind, dialog, errorbox, refresh}) {
  const $ = s=>dialog.querySelector(s);
  async function show() {
    const path="/api/continuity/"+session.id;
    const report=await api(path);
    const earlier=report ? [] : await api(path+"/sources");
    const version = '<a class="secondary" href="/?import=1&amp;previous='+session.id+'">Import a new version of this work →</a> <a class="minor" href="/?import=1&amp;kind=artifact&amp;previous='+session.id+'">Use this learning on different work →</a>';
    if (!report) {
      modal("Connect earlier work", `<p>${html(session.name)}</p>${earlier.length ? `<label class="field-label" for="earlier">Earlier artifact · ordered by shared wording</label>
        <select id="earlier" class="text-input">${earlier.map(s=>'<option value="'+html(s.id)+'" '+(s.id===suggested ? "selected":"")+'>'+html(s.name)+" · "+html(date(s.created))+'</option>').join("")}</select>
        <label class="field-label" for="relationship">How are they related?</label><select class="text-input" id="relationship">
        <option value="artifact">Different artifacts</option><option value="version" ${suggestedKind==="version" && earlier.some(s=>s.id===suggested)?"selected":""}>New version of the earlier artifact</option></select>
        <p class="hint">Agentaus receives these two excerpts and goals, their decisions and up to one past answer per earlier decision. For version chains this can be the original answer from an older revision. Later fresh checks can use up to three earlier attempts on the matched decision to avoid repeating a solved case.</p>
        <button class="primary" id="compare">Compare decisions</button>`:"<p>After importing another artifact you can compare its decisions with this one.</p>"}<p>${version}</p>`);
      if ($("#compare")) $("#compare").onclick = e=>submit(e.currentTarget,"Comparing decisions…",async()=>{
        await api("/api/sessions/"+session.id,{action:"compare",revision:session.revision,previousId:$("#earlier").value,kind:$("#relationship").value});
        session=await api("/api/sessions/"+session.id); refresh(session); await show();
      });
      return;
    }
    const actions=report.decisions.map(row=>row.action);
    const next=recommend(session.concepts,session.goal,actions);
    const nextApplication=report.kind==="artifact" && ["partial","verify"].includes(actions[next]);
    modal(report.kind==="version"?"What changed in this version?":"Which reasoning might transfer?",`
      <p>${html(report.previousName)} → ${html(session.name)}</p><p class="hint">These are model comparisons of the mapped decisions. Open a source or check a decision yourself.</p>
      ${next>=0 ? `<div class="focus-panel"><small>Next for this goal</small><h3>${html(session.concepts[next].title)}</h3><p>${html(session.concepts[next].override?.reason ?? session.concepts[next].plan?.impact ?? session.concepts[next].why)}</p><button class="minor" data-next>${nextApplication ? "Try the idea on this work" : "Open decision"} →</button></div>` : "<p>No further learn-now action for this goal.</p>"}
      ${report.decisions.map((r,i)=>`<section class="guide-item"><small>${labels[r.action]}</small><h3>${html(session.concepts[i].title)}</h3>
      <p>${html(r.reason)}</p>${r.action==="partial" ? '<p class="hint">Use the earlier idea and check the added condition here.</p>' : ""}${r.principle ? `<details><summary>What may carry across?</summary><p>${html(r.principle)}</p><p>${html(r.boundary)}</p></details>` : ""}<p class="hint">${html(treatmentLabels[treatmentOf(session.concepts[i])])}${goalEvidence(session.concepts[i],session.goal).met ? " · Supported by an answer in this session" : ""}</p><details><summary>Compare sources and earlier answer</summary>
      ${r.previous>=0?`<b>Earlier · line ${r.oldLine}</b><blockquote>${html(r.oldQuote)}</blockquote>`:"<p>No corresponding earlier decision.</p>"}
      <b>Current · line ${r.newLine}</b><blockquote>${html(r.newQuote)}</blockquote>
      ${r.origin ? `<p>Original evidence · <a href="${sessionLink(r.origin.id,r.origin.index)}">${html(r.origin.name)} ↗</a> · ${r.origin.path.length} versions</p><blockquote>${html(r.origin.rule)}</blockquote><p>${html(r.origin.question)}</p><p class="verbatim">${html(r.origin.answer)}</p><small>${html(date(r.origin.at))} · ${html(r.origin.goal)}</small>` : ""}
      ${r.origin?"":r.oldAnswer?`<p>${html(r.oldStatus)} · ${html(date(r.oldAt))}</p><p>${html(r.oldQuestion)}</p><p class="verbatim">${html(r.oldAnswer)}</p>`:"<p>No earlier answer used.</p>"}</details>
      ${report.kind==="artifact" && r.previous>=0 && !goalEvidence(session.concepts[i],session.goal).met ? `<div class="actions"><button class="secondary" data-construct="${i}">Make my own example</button><button class="minor" data-apply="${i}">${session.concepts[i].nextTask?.application ? "Continue saved check" : "Give me two cases"}</button></div>` : ""}
      ${session.tracking && r.action==="carry"?`<button class="secondary" data-use="${i}">I used the earlier answer here</button>`:""}
      <button class="minor" data-open-decision="${i}">${r.action==="carry"?"Inspect current decision":"Open current check"} →</button></section>`).join("")}
      ${report.kind==="version" ? `<details class="block"><summary>Inspect the source changes</summary>
      <p class="hint">Exact nonblank lines added or removed. ${report.reordered?"The order of retained lines also changed.":""}</p>
      ${report.removed.map(d=>"<p>− Earlier line "+d.line+"</p><blockquote>"+html(d.text)+"</blockquote>").join("")}
      ${report.added.map(d=>"<p>+ Current line "+d.line+"</p><blockquote>"+html(d.text)+"</blockquote>").join("")}
      ${!report.added.length && !report.removed.length ? "<p>No nonblank line was added or removed.</p>" : ""}
      ${report.unmatchedEarlier.length ? "<p>Earlier decisions without a match in this map · "+html(report.unmatchedEarlier.join(", "))+"</p>":""}</details>` : ""}
      <p>${version}</p><button class="minor" id="unlink">Remove comparison</button>`);
    for (const b of dialog.querySelectorAll("[data-apply],[data-construct]")) {
      b.onclick=()=>submit(b,"Opening your check…",async()=>{
        const own=b.hasAttribute("data-construct"), index=Number(own?b.dataset.construct:b.dataset.apply);
        const updated=await api("/api/sessions/"+session.id,{revision:session.revision,index,action:own?"construct":"fresh"});
        dialog.close();openSession(updated,index,true);
      });
    }
    for(const b of dialog.querySelectorAll("[data-use]")) b.onclick=()=>submit(b,"Saving…",async()=>{
      session=await api("/api/sessions/"+session.id,{revision:session.revision,action:"useEarlier",index:Number(b.dataset.use)});
      refresh(session);await show();$("[data-use='"+b.dataset.use+"']").textContent="Use recorded in visit record";
    });
    if ($("[data-next]")) $("[data-next]").onclick=()=>{
      if (nextApplication) {
        const action=session.concepts[next].nextTask?.application ? "apply" : "construct";
        const button=$("[data-"+action+"='"+next+"']");
        if (button) {button.click();return;}
      }
      dialog.close();openSession(session,next,true);
    };
    for(const b of dialog.querySelectorAll("[data-open-decision]")) b.onclick=()=>{dialog.close();openSession(session,Number(b.dataset.openDecision),true);};
    $("#unlink").onclick=e=>submit(e.currentTarget,"Removing comparison…",async()=>{
      await api("/api/sessions/"+session.id,{action:"unlink",revision:session.revision}); session=await api("/api/sessions/"+session.id); refresh(session); await show();
    });
  }
  document.querySelector("#continuity").onclick=()=>show().catch(e=>errorbox(e.message));
}

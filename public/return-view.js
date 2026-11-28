import {briefVisit,visitChoice} from "./priority.js";
const day = 86400000;
const when = value => new Date(value).toLocaleString();
const elapsed = ms => ms<60000 ? (ms/1000).toFixed(1)+" s" : (ms/60000).toFixed(1)+" min";
const link=(id,index=0)=>"/?session="+encodeURIComponent(id)+"&concept="+index;

export function returnView(data,esc,trial=false,last={}) {
  const work=data.current.find(s=>s.id===last.id)??data.current[0];
  if(!work) return `<section class="panel study-content"><h1>Follow your own work over a few days</h1>
    <p>Choose a short AI-assisted artifact and a decision you actually need to make. Save one answer today. Come back when the work changes or you use the decision again.</p>
    <p class="hint">This trial keeps a private local visit record: learning actions, provider wait and optional timed work. You choose when to check again or leave feedback.</p>
    <a class="primary" href="/?import=1&amp;track=1">Bring my own work →</a></section>`;
  const selected=last.id===work.id && work.decisions[last.index] ? last.index : 0;
  const next=briefVisit()?data.shortNext:data.next;
  const revisits=data.current.flatMap(s=>s.decisions.filter(d=>d.baselineAt).map(d=>({...d,id:s.id,name:s.name})))
    .sort((a,b)=>a.baselineAt.localeCompare(b.baselineAt));
  const optional=revisits.find(d=>Date.now()-Date.parse(d.lastExposureAt??d.baselineAt)>=day);
  return `<section class="panel study-content"><h1>Pick up your work</h1><p>${esc(work.goal)}</p>
    <div class="actions"><a class="primary" href="${link(work.id,selected)}">Continue ${esc(work.name)} →</a>
    <a class="secondary" href="/?import=1&amp;previous=${work.id}">Add a revision</a><a class="minor" href="/?import=1&amp;kind=artifact&amp;previous=${work.id}">Apply this to other work</a>${trial?"":'<a class="minor" href="/?import=1">Import different work</a>'}</div>
    ${next ? visitChoice() : ""}
    ${next ? `<h3>Next for your goal</h3><p><a href="${link(next.id,next.index)}">${esc(next.name)} · ${esc(next.title)}</a></p><p>${esc(next.reason)}</p>${next.change ? "<small>"+esc(({recheck:"Rule changed · check the new decision",separate:"Different rule",partial:"Earlier reasoning covers part",verify:"Earlier reasoning may apply",study:"Open decision",review:"Review the changed goal"})[next.change]??next.change)+"</small>" : ""}` : "<p>You can stop here. Your current work has no open learning priority.</p>"}
    ${optional ? `<p>Optional return check · ${esc(optional.title)}. Last independent evidence ${esc(when(optional.baselineAt))}. <a href="${link(optional.id,optional.index)}&amp;revisit=1">Try a fresh example</a></p>` : ""}
    ${data.current.length>1 ? `<details><summary>Other current work</summary>${data.current.filter(s=>s.id!==work.id).map(s=>`<p><a href="${link(s.id)}">${esc(s.name)}</a> · ${esc(s.goal)}</p>`).join("")}</details>` : ""}
    ${trial ? '<p>Open Visit record in a session to time a visit or leave feedback. Only try a return check when the decision matters to you.</p><a class="minor" href="/?import=1&amp;track=1">Follow another artifact</a>' : ""}</section>`;
}

export function evidenceSummary(info,esc) {
  if(!info?.reference && !info?.results.length) return "";
  const r=info.results.at(-1);
  return `<section class="block"><h3>Evidence over time</h3>
    ${info.reference ? "<p>Last applicable independent answer · "+esc(when(info.reference.at))+"</p>" : ""}
    ${r ? "<p>"+esc(r.status)+" · "+esc(when(r.at))+". Interval before opening the check: "+(r.gapMs/day).toFixed(2)+" days.</p>" : ""}
    <p class="hint">Each result applies to its task and date. Retention beyond the observed interval is open.</p>
    ${info.reference ? '<button id="revisit" class="secondary">Try a return check</button>' : ""}</section>`;
}

// An explicit stopwatch measures attended-tab time. Submissions, blur and leaving the page end the interval.
export function visitTimer(){
  let run;
  const key="ownit-pending-time-v14";
  function savePending(item) {
    try {
      const entries=JSON.parse(sessionStorage.getItem(key)||"{}");
      entries[item.visit]=item;
      sessionStorage.setItem(key,JSON.stringify(entries));
    } catch {}
  }
  async function flush(item) {
    try {
      const r=await fetch("/api/visits/"+item.id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(item),keepalive:true});
      if(!r.ok && ![400,404].includes(r.status)) return;
      const entries=JSON.parse(sessionStorage.getItem(key)||"{}");
      if(entries[item.visit]?.ms===item.ms){delete entries[item.visit];sessionStorage.setItem(key,JSON.stringify(entries));}
    }catch{}
  }
  function snapshot(){
    if(!run)return;
    const item={id:run.id,visit:run.visit,ms:Math.min(day,Math.round(performance.now()-run.start))};
    savePending(item);return flush(item);
  }
  function stop(){
    if(!run)return;
    clearInterval(run.interval);const saved=snapshot();run=undefined;
    if(document.querySelector("#timeVisit"))document.querySelector("#timeVisit").textContent="Start focus timer";
    return saved;
  }
  addEventListener("blur",stop);addEventListener("pagehide",stop);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
  try{for(const item of Object.values(JSON.parse(sessionStorage.getItem(key)||"{}")))void flush(item);}catch{}
  return {stop,active:()=>!!run,start(id){
    stop();run={id,visit:crypto.randomUUID(),start:performance.now(),interval:setInterval(snapshot,15000)};
  }};
}

export function visitView(log,s,esc){
  const timed=log.rows.some(r=>r.kind==="timer");
  const assessments=log.rows.filter(r=>r.kind==="answer" && r.detail!=="request failed");
  const decisions=new Set(assessments.map(r=>r.idx)).size;
  const help=log.rows.filter(r=>r.kind==="coach" && r.detail!=="request failed").length;
  return `<p>${esc(s.name)} · ${esc(s.goal)}</p>
    <p>Recording is ${log.tracking?"on":"off"}. Action dates, model wait and optional timer intervals stay in this local workspace.</p>
    <button class="secondary" id="toggleTracking">${log.tracking?"Pause recording":"Start recording visits"}</button>
    <p>Timed focus · ${timed?elapsed(log.focusedMs):"unmeasured"}<br>Agentaus wait · ${elapsed(log.waitMs)} across ${log.calls} call(s)</p>
    <p class="hint">Focus is an estimate from intervals you start. It ends when the tab loses focus or you submit an action. Model wait is measured on the server. Skipped steps have no measured time saving.</p>
    <p>${assessments.length} recorded answer(s) across ${decisions} decision(s), including ${assessments.length-decisions} later attempt(s) on the same decision. ${help} tutor request(s) received a reply.</p>
    <details><summary>Recorded actions (${log.rows.length})</summary>
    ${log.rows.map(r=>`<p>${esc(when(r.at))} · ${esc(r.kind)}${s.concepts[r.idx]?.title?" · "+esc(s.concepts[r.idx].title):""}<br>${esc(r.detail)} ${r.goal?" · "+esc(r.goal):""} ${r.kind==="timer"?elapsed(r.focusMs):r.calls+" calls · "+elapsed(r.waitMs)}</p>`).join("")}</details>
    ${log.notes.map(n=>`<article><small>${esc(when(n.at))} · ${esc(n.route)}</small><p class="verbatim">${esc(n.text)}</p></article>`).join("")}
    ${log.tracking?`<label class="field-label" for="visitRoute">How did you approach this visit?</label><select id="visitRoute" class="text-input"><option>used earlier reasoning</option><option>started from scratch</option><option selected>not applicable</option></select>
    <label class="field-label" for="visitText">What helped, took effort or felt wrong?</label><textarea id="visitText" class="answer" maxlength="800"></textarea>
    <button id="saveVisit" class="primary">Save private feedback</button>`:""}`;
}

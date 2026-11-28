import { ui, translate } from "./i18n.js";
import { bindVisitChoice, briefVisit, visitChoice, treatmentLabels, stateLabel, orderActions } from "./priority.js";
import { targets } from "./targets.js";

export function pathUnits(units, focus) {
  if (!focus || !units.some(u => u.key === focus)) return units;
  const needed = new Set([focus]);
  for (const unit of [...units].reverse()) {
    if (needed.has(unit.key)) for (const key of unit.requires) needed.add(key);
  }
  return units.filter(u => needed.has(u.key));
}

export function affectedUnits(units, file) {
  const affected = new Set(), direct = [];
  for (const unit of units) {
    if (unit.files.includes(file)) direct.push(unit.key);
    else if (!unit.requires.some(key => affected.has(key))) continue;
    affected.add(unit.key);
  }
  return {direct, dependent:[...affected].filter(key => !direct.includes(key))};
}

export function nextProjectUnit(path, brief) {
  const blocked = new Set(), ready = [];
  for (const unit of path) {
    const waiting = unit.requires.some(key=>blocked.has(key));
    const action = unit.priorities[Number(brief)];
    const pending = unit.missing || unit.changedGoal || !unit.session || action;
    if (waiting || pending) blocked.add(unit.key);
    if (!waiting && pending) ready.push(unit);
  }
  // Unopened excerpts have no learner evidence. Keep authored order among equal priorities.
  const initial = {index:0,core:true,changed:false,prerequisite:false,small:true,state:"unverified",unlocks:0};
  const priority = unit => unit.priorities[Number(brief)] ?? initial;
  return ready.sort((a,b) => Number(a.missing || a.changedGoal)-Number(b.missing || b.changedGoal) ||
    orderActions(priority(a),priority(b),brief))[0];
}

export const projectLink = (id, focus) => "/?" + new URLSearchParams({project:id, ...(focus ? {focus} : {})});
const diffLabels = {carry:"Earlier answer applies", recheck:"Rule changed · check the new decision", verify:"Earlier reasoning may apply",
  partial:"Earlier reasoning covers part", separate:"Different rule", study:"Open decision", review:"Review the changed goal"};

export async function projectView({main, api, html, submit, params}) {
  const id = params.get("project");
  const route = "/api/projects" + (id ? "/" + encodeURIComponent(id) : "");
  const on = (el, fn) => { if (el) el.onclick = () => submit(el, ui("Saving…"), fn); };
  if (!id) {
    const list = await api(route);
    main.innerHTML = `<section class="panel study-content"><h1>${ui("Project paths")}</h1><p>${ui("Choose a responsibility and follow the decisions it depends on.")}</p>
      ${list.map(p => `<p><a class="secondary" href="${html(projectLink(p.id))}">${html(p.id === "ownit" ? ui(p.name) : p.name)} →</a></p>`).join("")}
      <form id="newProject"><label>${ui("New local project")}<input name="name" class="text-input" required maxlength="100"></label>
      <button class="minor">${ui("Create project")}</button></form></section>`;
    const form = main.querySelector("form");
    form.onsubmit = e => { e.preventDefault(); submit(form.querySelector("button"), ui("Saving…"), async () => {
      const p = await api(route, {name:form.elements.name.value});
      location.assign(projectLink(p.id));
    }); };
    return;
  }

  let project = await api(route);
  const builtin = id === "ownit";
  const workspace = builtin ? [] : (await api("/api/workspace")).sessions;
  let focus = params.get("focus") ?? "", file = "";
  const text = value => html(builtin ? ui(value) : value);
  const change = async input => { project = await api(route,input); draw(); };
  const study = (sid,index) => "/?" + new URLSearchParams({session:sid, concept:String(index), path:id, focus});
  const openButton = (u,index,label,primary=false) => u.missing ? "" : u.session
    ? `<a class="${primary?"primary":"secondary"}" href="${html(study(u.session,index))}">${label} →</a>`
    : `<button class="${primary?"primary":"secondary"}" data-open="${html(u.chapter)}" data-index="${index}">${label} →</button>`;
  function draw() {
    const units = project.units;
    if (!units.some(u=>u.key===focus)) focus="";
    history.replaceState(null,"",projectLink(id,focus));
    const path = pathUnits(units,focus);
    const outside = units.filter(u=>!path.includes(u));
    const next = nextProjectUnit(path,briefVisit());
    const nextIndex = Math.max(0,next?.next[Number(briefVisit())] ?? 0);
    const unitName = key => text(units.find(u=>u.key===key)?.title ?? "");
    const files = [...new Set(units.flatMap(u=>u.files))];
    const affected = affectedUnits(units,file);
    const options = list => list.map(u=>`<option value="${html(u.key)}">${text(u.title)}</option>`).join("");
    const management = !builtin ? `<details class="block" ${units.length?"":"open"}><summary>${ui("Organize sessions")}</summary>
      <p>${ui("Import one local file or excerpt using the usual sharing preview, then add its saved session here. Give related units a prerequisite.")} <a href="/?import=1&amp;path=${html(id)}">${ui("Bring your work")}</a></p>
      <label>${ui("Saved session")}<select class="text-input" id="addSession"><option value="">—</option>${workspace.filter(s=>!units.some(u=>u.session===s.id)).map(s=>`<option value="${html(s.id)}">${html(s.name)}</option>`).join("")}</select></label>
      <label>${ui("Builds on")}<select class="text-input" id="after"><option value="">${ui("No prerequisite")}</option>${options(units)}</select></label>
      <button class="secondary" id="addUnit">${ui("Add unit")}</button>
      <button class="minor" id="deletePath">${ui("Delete project links")}</button></details>` : "";
    const unitCard = u => {
      const decision = d => `<li><a href="${html(study(u.session,d.index))}">${u.isSnapshot ? text(d.title) : html(d.title)}</a>
        · ${ui(targets[d.target])} · ${ui(treatmentLabels[d.treatment])}${["delegate","defer"].includes(d.treatment) ? " · "+html(d.reason) : ""}<br>
        ${d.met ? ui("Evidence for this decision") : ui(stateLabel[d.state] ?? "Unverified")}
        ${d.action ? " · "+ui(diffLabels[d.action]) : ""}
        ${d.ref ? ` · <a href="${html(study(d.ref.id,d.ref.index)+"#attempt-"+d.ref.attempt)}">${ui(d.ref.status)} · ${html(new Date(d.ref.at).toLocaleDateString())}</a>` : ""}</li>`;
      return `<section class="block" data-unit="${html(u.key)}"><h3>${text(u.title)}</h3>
        ${u.changedGoal ? `<p>${ui("A decision uses a different session goal. Review its scope before continuing.")} ${html(u.goal)} ${builtin ? "" : `<button class="minor" data-goal>${ui("Use the current session goal")}</button>`}</p>` : ""}
        ${u.requires.length ? `<small>${ui("Builds on")} · ${u.requires.map(unitName).join(", ")}</small>` : ""}
        <p>${u.isSnapshot ? text(u.intro) : html(u.goal ?? "")}</p>
        ${u.isSnapshot ? `<p class="hint">${u.parts.map(p=>`<a href="https://github.com/ElliotCui1017/OwnIt/blob/${project.commit}/${html(p.file)}#L${p.start}-L${p.end}">${html(p.file)} L${p.start}–${p.end}</a>`).join(" · ")}</p>` : `<p class="hint">${u.files.map(html).join(" · ")}</p>`}
        ${u.missing ? ui("This linked session was removed. Its evidence is unavailable.") : openButton(u,Math.max(0,u.next[Number(briefVisit())]),ui("Open unit"))}
        ${u.decisions.length ? `<details><summary>${ui("Decision evidence and scope")}</summary><ul>${u.decisions.map(decision).join("")}</ul></details>` : !u.missing ? `<p class="hint">${ui("No answer recorded.")}</p>` : ""}
        ${u.session && !u.missing ? `<a class="minor" href="/?import=1&amp;previous=${html(u.session)}&amp;path=${html(id)}&amp;focus=${html(focus)}">${ui("Add a revision")}</a>` : ""}
        ${u.successors.map(s=>`<p><a href="${html(study(s.id,0))}">${html(s.name)}</a> <button class="minor" data-revision="${html(s.id)}" data-previous="${html(u.session)}">${ui("Use this compared revision")}</button></p>`).join("")}
        ${builtin && u.selected ? `<button class="minor" data-restore>${ui("Return to the pinned source")}</button>` : ""}
        ${!builtin && !units.some(v=>v.requires.includes(u.key)) ? `<button class="minor" data-remove>${ui("Remove unit link")}</button>` : ""}</section>`;
    };
    main.innerHTML = `<section class="panel study-content project-path"><a href="/?projects=1">${ui("Project paths")}</a>
      <h1>${text(project.name)}</h1>${builtin ? `<p>${ui("Trace one import, then choose the responsibility you need. Each unit opens an original source excerpt and two unsolved decisions locally.")}</p><p>${ui("The browser collects selected text. A local Node service holds each AI request for preview, calls Agentaus after approval and saves the resulting session in SQLite. Later checks refer back to that stored work.")}</p><small>OwnIt V1.9.1 · ba56367</small>` : ""}
      ${management}
      ${units.length ? `<label>${ui("What do you need to do?")}<select class="text-input" id="pathGoal"><option value="">${ui("Trace the whole project")}</option>${options(units)}</select></label>
        ${visitChoice()}<p>${path.map(u=>text(u.title)).join(" · ")}</p>
        ${next ? `<div class="focus-panel"><h3>${ui("Next for your goal")}</h3><p>${text(next.title)}${next.decisions[nextIndex] ? " · "+(next.isSnapshot ? text(next.decisions[nextIndex].title) : html(next.decisions[nextIndex].title)) : ""}</p>
          ${next.changedGoal ? ui("A decision uses a different session goal. Review its scope before continuing.") : ""}
          ${next.missing ? ui("This linked session was removed. Its evidence is unavailable.") : openButton(next,nextIndex,briefVisit()?ui("Work on this one decision"):ui("Open unit"),true)}</div>` : `<p>${ui("You can stop for this path. Each included decision has evidence for its target or is delegated or deferred.")}</p>`}
        ${outside.length ? `<p><strong>${ui("Outside this goal")}</strong> · ${outside.map(u=>text(u.title)).join(", ")}</p>` : ""}
        ${path.map(unitCard).join("")}
        <details class="block" ${file?"open":""}><summary>${ui("A project file changed")}</summary><p>${ui("Select a source to locate its units and downstream dependencies. Open a revision on the affected unit to compare the actual changes.")}</p>
          <select id="changedFile" class="text-input" aria-label="${ui("Changed source")}"><option value="">—</option>${files.map(f=>`<option value="${html(f)}">${html(f)}</option>`).join("")}</select>
          ${file ? `<p>${ui("Uses this source")} · ${affected.direct.map(unitName).join(", ")}</p><p>${ui("Check dependent units if their assumptions changed")} · ${affected.dependent.map(unitName).join(", ") || "—"}</p>` : ""}</details>` : ""}</section>`;
    const $ = s=>main.querySelector(s);
    if ($("#pathGoal")) {
      $("#pathGoal").value=focus;
      $("#pathGoal").onchange=e=>{focus=e.target.value;draw();};
      $("#changedFile").value=file;
      $("#changedFile").onchange=e=>{file=e.target.value;draw();};
      bindVisitChoice(draw);
    }
    for (const b of main.querySelectorAll("[data-open]")) on(b,async()=>{
      const s = await api("/api/sessions",{codeStudy:b.dataset.open});
      location.assign(study(s.id,Number(b.dataset.index)));
    });
    for (const b of main.querySelectorAll("[data-goal]")) on(b,()=>{
      const unit=units.find(u=>u.key===b.closest("[data-unit]").dataset.unit);
      return change({action:"goal",unit:unit.key,previous:unit.session,goal:unit.goal});
    });
    for (const b of main.querySelectorAll("[data-revision],[data-remove],[data-restore]")) on(b,()=>change({
      action:b.hasAttribute("data-remove")?"remove":b.hasAttribute("data-restore")?"restore":"revision",
      unit:b.closest("[data-unit]").dataset.unit, session:b.dataset.revision, previous:b.dataset.previous
    }));
    on($("#addUnit"),()=>change({action:"add",session:$("#addSession").value,after:$("#after").value}));
    on($("#deletePath"),async()=>{
      if (!confirm(translate("Delete this project’s links? Saved sessions remain available."))) return;
      await api(route,{action:"delete"}); location.assign("/?projects=1");
    });
  }
  draw();
}

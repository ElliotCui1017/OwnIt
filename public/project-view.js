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
    const pending = unit.missing || unit.changedGoal || unit.sourceReview || !unit.session || action;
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
      <p><a class="primary" href="/?scan=1">${ui("Build a path from local files")} →</a></p>
      <p><a class="secondary" href="/?scan=ownit">${ui("Study the running OwnIt source")} →</a></p>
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
  const change = async input => { project = await api(route,{stamp:project.stamp,...input}); draw(); };
  const study = (sid,index) => "/?" + new URLSearchParams({session:sid, concept:String(index), path:id, focus});
  const openButton = (u,index,label,primary=false) => u.missing ? "" : u.recipe && !u.session ? `<button class="${primary?"primary":"secondary"}" data-map="${html(u.key)}" ${u.observation?"disabled":""}>${ui("Preview and study this unit")} →</button>` : u.session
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
    const dependencies = (list,selected,attr)=>list.map(v=>`<label><input type="checkbox" ${attr} value="${html(v.key)}" ${selected.includes(v.key)?"checked":""}> ${text(v.title)}</label>`).join("");
    const management = !builtin ? `<details class="block" ${units.length?"":"open"}><summary>${ui("Organize sessions")}</summary>
      <p>${ui("Import one local file or excerpt using the usual sharing preview, then add its saved session here. Give related units a prerequisite.")} <a href="/?import=1&amp;path=${html(id)}">${ui("Bring your work")}</a></p>
      <label>${ui("Saved session")}<select class="text-input" id="addSession"><option value="">—</option>${workspace.filter(s=>!units.some(u=>u.session===s.id)).map(s=>`<option value="${html(s.id)}">${html(s.name)}</option>`).join("")}</select></label>
      <fieldset id="after"><legend>${ui("Builds on")}</legend>${dependencies(units,[],"")||ui("No prerequisite")}</fieldset>
      <button class="secondary" id="addUnit">${ui("Add unit")}</button>
      <button class="minor" id="deletePath">${ui("Delete project links")}</button></details>` : "";
    const unitCard = u => {
      const decision = d => `<li><a href="${html(study(u.session,d.index))}">${u.isSnapshot ? text(d.title) : html(d.title)}</a>
        · ${ui(targets[d.target])} · ${ui(treatmentLabels[d.treatment])}${["delegate","defer"].includes(d.treatment) ? " · "+html(d.reason) : ""}<br>
        ${u.sourceReview ? ui("Historical evidence · current scope under review") : d.met ? ui("Evidence for this decision") : ui(stateLabel[d.state] ?? "Unverified")}
        ${d.action && !u.sourceReview ? " · "+ui(diffLabels[d.action]) : ""}
        ${d.ref ? ` · <a href="${html(study(d.ref.id,d.ref.index)+"#attempt-"+d.ref.attempt)}">${ui(d.ref.status)} · ${html(new Date(d.ref.at).toLocaleDateString())}</a>` : ""}</li>`;
      return `<section class="block" id="unit-${html(u.key)}" data-unit="${html(u.key)}"><h3>${text(u.title)}</h3>
        ${u.changedGoal ? `<p>${ui("A decision uses a different session goal. Review its scope before continuing.")} ${html(u.goal)} ${builtin ? "" : `<button class="minor" data-goal>${ui("Use the current session goal")}</button>`}</p>` : ""}
        ${u.requires.length ? `<small>${ui("Builds on")} · ${u.requires.map(unitName).join(", ")}</small>` : ""}
        ${u.recipe?.responsibility?`<small>${ui("Responsibility")} · ${html(u.recipe.responsibility)}</small>`:""}
        <p>${u.isSnapshot ? text(u.intro) : html(u.goal ?? "")}</p>
        ${u.recipe?.foundation?`<p class="hint">${ui("Knowledge to bring")} · ${html(u.recipe.foundation)}</p>`:""}
        ${u.isSnapshot ? `<p class="hint">${u.parts.map(p=>`<a href="https://github.com/ElliotCui1017/OwnIt/blob/${project.commit}/${html(p.file)}#L${p.start}-L${p.end}">${html(p.file)} L${p.start}–${p.end}</a>`).join(" · ")}</p>` : `<p class="hint">${u.files.map(html).join(" · ")}</p>`}
        ${u.recipe ? `<p><a class="minor" href="/?scan=1&amp;editProject=${html(id)}&amp;unit=${html(u.key)}">${ui("Edit unit material")}</a></p><details class="block"><summary>${ui("Inspect selected excerpts")}</summary>${u.recipe.parts.map(p=>`<p>${html(p.path)} · L${p.start}–${p.end} · SHA-256 ${html(p.hash.slice(0,12))}</p><pre class="anchor">${html(p.text)}</pre>`).join("")}${u.recipe.missing.length?`<p>${ui("Referenced material to locate")} · ${html(u.recipe.missing.join(", "))}</p>`:""}</details>`:""}
        ${u.observation ? `<p>${ui("Source version requires review")} · ${u.observation.parts.map((p,i)=>html(p?.path??u.recipe.parts[i]?.path)+" · "+ui(!p?"Missing from selection":p.hash===u.recipe.parts[i]?.hash?"Identical file":p.text===u.recipe.parts[i]?.text?"File changed outside selected text":"Selected text changed")).join(" / ")}</p>${u.observation.parts.every(Boolean)?(!u.session || u.unchangedExcerpt?`<button class="secondary" data-accept>${ui("Use these reviewed excerpts")}</button>`:u.observation.candidate?`<a class="secondary" href="${html(study(u.observation.candidate,0)+"&compareRevision=1&previous="+u.session)}">${ui("Compare with earlier work")}</a>`:`<button class="secondary" data-map="${html(u.key)}">${ui("Map the revised excerpts")}</button>`):""}`:""}
        ${u.dependencyReview?`<p>${ui("An upstream source changed. Check whether this unit still uses the same assumptions.")}</p><button class="minor" data-reviewed ${u.requires.some(k=>units.find(v=>v.key===k)?.sourceReview)?"disabled":""}>${ui("I checked the dependency scope")}</button>`:""}
        ${u.missing ? ui("This linked session was removed. Its evidence is unavailable.") : openButton(u,Math.max(0,u.next[Number(briefVisit())]),ui("Open unit"))}
        ${u.decisions.length ? `<details><summary>${ui("Decision evidence and scope")}</summary><ul>${u.decisions.map(decision).join("")}</ul></details>` : !u.missing ? `<p class="hint">${ui("No answer recorded.")}</p>` : ""}
        ${u.session && !u.missing && !u.recipe ? `<a class="minor" href="/?import=1&amp;previous=${html(u.session)}&amp;path=${html(id)}&amp;focus=${html(focus)}">${ui("Add a revision")}</a>` : ""}
        ${u.successors.map(s=>`<p><a href="${html(study(s.id,0))}">${html(s.name)}</a> ${!u.recipe || u.observation?.candidate===s.id?`<button class="minor" data-revision="${html(s.id)}" data-previous="${html(u.session)}">${ui("Use this compared revision")}</button>`:""}</p>`).join("")}
        ${builtin && u.selected ? `<button class="minor" data-restore>${ui("Return to the pinned source")}</button>` : ""}
        ${!builtin && units.indexOf(u)>0 ? `<details><summary>${ui("Edit prerequisites")}</summary>${dependencies(units.slice(0,units.indexOf(u)),u.requires,"data-prerequisite")}<button class="minor" data-save-deps>${ui("Save prerequisites")}</button></details>`:""}
        ${!builtin && !units.some(v=>v.requires.includes(u.key)) ? `<button class="minor" data-remove>${ui("Remove unit link")}</button>` : ""}</section>`;
    };
    main.innerHTML = `<section class="panel study-content project-path"><a href="/?projects=1">${ui("Project paths")}</a>
      <h1>${text(project.name)}</h1>${builtin ? `<p>${ui("Trace one import, then choose the responsibility you need. Each unit opens an original source excerpt and two unsolved decisions locally.")}</p><p>${ui("The browser collects selected text. A local Node service holds each AI request for preview, calls Agentaus after approval and saves the resulting session in SQLite. Later checks refer back to that stored work.")}</p><small>OwnIt V1.9.1 · ba56367</small> · <a href="/?scan=ownit">${ui("Study the running OwnIt source")} →</a>` : ""}
      ${units.some(u=>u.recipe)?`<p><a class="secondary" href="/?rescan=${html(id)}">${ui("Check project files again")}</a></p>`:""}
      ${management}
      ${units.length ? `<label>${ui("What do you need to do?")}<select class="text-input" id="pathGoal"><option value="">${ui("Trace the whole project")}</option>${options(units)}</select></label>
        ${visitChoice()}<p>${path.map(u=>text(u.title)).join(" · ")}</p>
        ${next ? `<div class="focus-panel"><h3>${ui("Next for your goal")}</h3><p>${text(next.title)}${next.decisions[nextIndex] ? " · "+(next.isSnapshot ? text(next.decisions[nextIndex].title) : html(next.decisions[nextIndex].title)) : ""}</p>
          ${next.changedGoal ? ui("A decision uses a different session goal. Review its scope before continuing.") : ""}
          ${next.missing ? ui("This linked session was removed. Its evidence is unavailable.") : next.sourceReview ? `<a class="primary" href="#unit-${html(next.key)}">${ui("Review source changes")} →</a>` : openButton(next,nextIndex,briefVisit()?ui("Work on this one decision"):ui("Open unit"),true)}</div>` : `<p>${ui("You can stop for this path. Each included decision has evidence for its target or is delegated or deferred.")}</p>`}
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
    for(const b of main.querySelectorAll("[data-map]"))on(b,async()=>{
      const u=units.find(v=>v.key===b.dataset.map);
      const input=await api(route,{action:"prepare",stamp:project.stamp,unit:u.key});
      const s=await api("/api/sessions",input);
      await api(route,{action:"bind",session:s.id,requestId:input.requestId,unit:u.key});
      location.assign(study(s.id,0)+(u.session?"&compareRevision=1&previous="+u.session:""));
    });
    for(const b of main.querySelectorAll("[data-accept],[data-reviewed],[data-save-deps]"))on(b,()=>{
      const card=b.closest("[data-unit]");
      return change({unit:card.dataset.unit,action:b.hasAttribute("data-accept")?"acceptSources":b.hasAttribute("data-reviewed")?"reviewDependency":"dependencies",
        requires:[...card.querySelectorAll("[data-prerequisite]:checked")].map(input=>input.value)});
    });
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
    on($("#addUnit"),()=>change({action:"add",session:$("#addSession").value,requires:[...main.querySelectorAll("#after input:checked")].map(b=>b.value)}));
    on($("#deletePath"),async()=>{
      if (!confirm(translate("Delete this project’s links? Saved sessions remain available."))) return;
      await api(route,{action:"delete"}); location.assign("/?projects=1");
    });
  }
  draw();
}

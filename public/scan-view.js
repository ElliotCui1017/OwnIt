import { inventory, excerpt, suggest } from "./project-scan.js";
import { ui, translate, learningLanguage } from "./i18n.js";

function fileOnReturn(file,old) {
  if(!file)return null;
  if(file.hash===old.hash)return {...old};
  // A moved, unchanged block is identifiable only when it occurs exactly once on whole lines.
  const text="\n"+file.text+"\n", needle="\n"+old.text+"\n";
  const first=text.indexOf(needle);
  if(first>=0 && text.indexOf(needle,first+1)<0) {
    const start=1+(text.slice(0,first).match(/\n/g)?.length??0);
    return excerpt(file,start,start+old.end-old.start);
  }
  return excerpt(file,old.start,Math.min(old.end,file.text.split("\n").length));
}

export async function scanView({main,api,html,submit,params}) {
  const editId=params.get("editProject"), id=editId??params.get("rescan"),route=id?"/api/projects/"+encodeURIComponent(id):"/api/projects";
  const project=id?await api(route):null;
  const editing=editId && project.units.find(u=>u.key===params.get("unit") && u.recipe);
  if(editId && !editing)throw Error("Project unavailable.");
  let scan,plan=[],disabled=new Set(),serial=0,nextUnit=0;
  const $=s=>main.querySelector(s);
  main.innerHTML=`<section class="panel study-content project-path"><a href="/?projects=1">${ui("Project paths")}</a>
    <h1>${ui(editing?"Edit unit material":id?"Check project files again":"Build a path from local files")}</h1>
    <p>${ui("Choose a folder to preserve relative paths, or choose individual files. The browser reads text locally. Only excerpts you confirm are saved in your local workspace.")}</p>
    <div class="actions"><button class="primary" id="pickFolder">${ui("Choose folder")}</button><button class="secondary" id="pickFiles">${ui("Choose files")}</button>
    <input hidden id="folder" type="file" webkitdirectory multiple><input hidden id="files" type="file" multiple></div>
    <p role="status" id="scanStatus"></p><div id="inventory"></div>
    ${id?"":`<label>${ui("Project name")}<input class="text-input" id="scanName" maxlength="100"></label>
    <label>${ui("What are you responsible for?")}<textarea class="text-input" rows="2" id="scanGoal" maxlength="240" placeholder="${ui("One responsibility per line, for example decide which data may leave the device")}"></textarea></label>
    <button class="secondary" id="suggest" disabled>${ui("Suggest a short path")}</button>`}
    <div id="proposals"></div></section>`;
  $("#pickFolder").onclick=()=>$("#folder").click();
  $("#pickFiles").onclick=()=>$("#files").click();
  for(const input of [$("#folder"),$("#files")])input.onchange=async()=>{
    if(!input.files.length)return;
    const request=++serial;
    $("#scanStatus").textContent=ui("Reading selected files locally…");
    plan=[];scan=null;$("#proposals").replaceChildren();$("#inventory").replaceChildren();
    if(!id)$("#suggest").disabled=true;
    const result=await inventory([...input.files],input.id==="folder");
    if(request!==serial)return;
    scan=result;disabled=new Set();input.value="";
    $("#scanStatus").textContent=scan.records.length+" "+ui("eligible text files")+" · "+Object.values(scan.skipped).reduce((a,b)=>a+b,0)+" "+ui("skipped");
    $("#inventory").innerHTML=`<details class="block"><summary>${ui("Inspect local inventory")}</summary>
      <p>${ui("Excluded names or sensitive text")} · ${scan.skipped.excluded} · ${ui("Too large or over scan limit")} · ${scan.skipped.large+scan.skipped.limit} · ${ui("Unreadable")} · ${scan.skipped.unreadable} · ${ui("Ambiguous filenames")} · ${scan.skipped.duplicate}</p>
      ${scan.skipped.duplicate?`<p>${ui("Choose the containing folder to distinguish duplicate names.")}</p>`:""}
      ${scan.records.map((f,i)=>`<label>${id?"":`<input type="checkbox" data-file="${i}" checked>`}${html(f.path)} · ${ui(f.role)}</label>`).join("")}</details>`;
    $("#inventory").onchange=e=>{
      if(!e.target.hasAttribute("data-file"))return;
      const path=scan.records[Number(e.target.dataset.file)].path;
      if(e.target.checked)disabled.delete(path);else disabled.add(path);
      plan=[];$("#proposals").replaceChildren();
    };
    if(editing){
      const parts=editing.recipe.parts.map(old=>fileOnReturn(scan.records.find(f=>f.path===old.path),old)??old);
      plan=[{key:editing.key,title:editing.title,goal:editing.recipe.goal,responsibility:editing.recipe.responsibility,foundation:editing.recipe.foundation,parts,requires:[],purpose:"decision",missing:editing.recipe.missing}];
      render();
    } else if(id)rescan();
    else {
      if(!$("#scanName").value)$("#scanName").value=scan.folder||"";
      $("#suggest").disabled=!scan.records.length;
    }
  };
  function rescan(){
    const index=new Map(scan.records.map(f=>[f.path,f]));
    const rows=project.units.filter(u=>u.recipe).map(u=>({key:u.key,parts:u.recipe.parts.map(p=>fileOnReturn(index.get(p.path),p))}));
    $("#proposals").innerHTML=`<h2>${ui("Review file observations")}</h2>
      ${rows.map(row=>{const u=project.units.find(x=>x.key===row.key);return `<section class="block"><h3>${html(u.title)}</h3>
        ${row.parts.map((p,i)=>`<p>${html(u.recipe.parts[i].path)} · ${ui(!p?"Missing from selection":p.hash===u.recipe.parts[i].hash?"Identical file":p.text===u.recipe.parts[i].text?"File changed outside selected text":"Selected text changed")}</p>${p && p.hash!==u.recipe.parts[i].hash?`<details><summary>${ui("Inspect current excerpt")}</summary><pre class="anchor">${html(p.text)}</pre></details>`:""}`).join("")}</section>`;}).join("")}
      <button class="primary" id="saveScan">${ui("Save observations locally")}</button>`;
    $("#saveScan").onclick=e=>submit(e.currentTarget,ui("Saving…"),async()=>{
      await api(route,{action:"rescan",stamp:project.stamp,rows});location.assign("/?project="+encodeURIComponent(id));
    });
  }
  function available(){return scan.records.filter(f=>!disabled.has(f.path));}
  if(id)return;
  if(params.get("scan")==="ownit"){
    const roles=await api("/api/maintainer");
    main.innerHTML=`<section class="panel study-content project-path"><a href="/?projects=1">${ui("Project paths")}</a>
      <h1>${ui("Study the running OwnIt source")}</h1>
      <label>${ui("Responsibility")}<select class="text-input" id="role">${roles.map(r=>`<option value="${html(r.key)}">${ui(r.title)}</option>`).join("")}</select></label>
      <p id="release"></p><label>${ui("Project name")}<input class="text-input" id="scanName" maxlength="100"></label><div id="proposals"></div></section>`;
    async function choose(){
      const seq=++serial;
      $("#proposals").replaceChildren();
      const role=await api("/api/maintainer/"+encodeURIComponent($("#role").value));
      if(seq!==serial)return;
      scan={records:role.records};
      $("#release").textContent=ui("Running source")+" · "+(role.release?.slice(0,12)??ui("Development checkout"));
      const responsibility=translate(role.title,learningLanguage());
      $("#scanName").value="OwnIt · "+responsibility;
      plan=[{key:role.key,title:responsibility,responsibility,goal:translate(role.goal,learningLanguage()),foundation:translate(role.foundation,learningLanguage()),parts:role.parts,
        requires:[],purpose:"decision"}];
      render();
    }
    $("#role").onchange=()=>choose().catch(e=>{$("#release").textContent=ui(e.message);});
    await choose();return;
  }
  $("#scanGoal").oninput=()=>{plan=[];$("#proposals").replaceChildren();};
  $("#suggest").onclick=()=>{
    if(!$("#scanGoal").value.trim()){$("#scanGoal").focus();return;}
    const files=available(),goal=$("#scanGoal").value.trim();
    plan=suggest(files,goal,{chinese:learningLanguage()==="zh-CN"});
    nextUnit=plan.length;
    render();
  };
  function render(){
    const files=available(),index=new Map(files.map(f=>[f.path,f]));
    const opts=selected=>(index.has(selected)?"":`<option selected value="${html(selected)}">${html(selected)} · ${ui("Saved excerpt")}</option>`)+files.map(f=>`<option ${f.path===selected?"selected":""} value="${html(f.path)}">${html(f.path)}</option>`).join("");
    const purpose={overview:"Project overview",dependency:"Dependency to inspect",decision:"Decision for your goal"};
    $("#proposals").innerHTML=`<h2>${ui("Review the proposed path")}</h2><p>${ui("File references come from literal text. Learning order and excerpts are local suggestions. Confirm the units you want to keep.")} ${ui("Agentaus checks sufficiency and maps decisions when you study a unit and approve its sharing preview.")}</p>
      ${plan.map((u,i)=>`<section class="block" data-proposal="${i}"><h3>${ui(purpose[u.purpose])}</h3>
        ${u.responsibility?`<p><strong>${ui("Responsibility")}</strong> · ${html(u.responsibility)}</p>`:""}
        ${u.choices?.length>1?`<label>${ui("Which decision do you own?")}<select class="text-input" data-choice>${u.choices.map((c,n)=>`<option value="${n}" ${c.primary===u.primary && c.symbol===u.symbol?"selected":""}>${html(c.symbol)} · ${html(c.primary)} L${c.parts[0].start}</option>`).join("")}</select></label>`:""}
        ${u.choices?.length>1 && plan.length<12?`<button class="minor" data-add-decision>${ui("Include another decision for this responsibility")}</button>`:""}
        ${u.weak?`<p>${ui("No matching terms. Choose the source and decision before studying.")}</p>`:""}
        ${u.partial?`<p>${ui("Only part of this definition fits. Check the surrounding conditions before saving.")}</p>`:""}
        ${u.depth?`<p>${ui(u.depth==="adapt"?"Suggested evidence: independently predict and explain a changed outcome.":"Suggested evidence: independently explain this decision and its conditions.")}</p>`:""}
        <label>${ui("Unit title")}<input data-title class="text-input" maxlength="100" value="${html(u.title)}"></label>
        <label>${ui("Learning goal")}<input data-goal ${editing?.session?"readonly":""} class="text-input" maxlength="240" value="${html(u.goal)}"></label>
        <label>${ui("Knowledge to bring")}<input class="text-input" maxlength="240" data-foundation value="${html(u.foundation??"")}"></label>
        <p class="hint">${ui("Names used here with a matching imported definition")} · ${html(u.uses?.join(", ")||"—")}</p>
        <fieldset><legend>${ui("Earlier units you need to understand first")}</legend>${plan.slice(0,i).map(p=>`<label><input type="checkbox" data-req="${html(p.key)}" ${u.requires.includes(p.key)?"checked":""}> ${html(p.title)}</label>`).join("")||ui("No prerequisite")}</fieldset>
        ${u.parts.map((p,j)=>`<details class="block" data-part="${j}"><summary>${html(p.path)} · L${p.start}–${p.end}</summary>
          <label>${ui("Source file")}<select class="text-input" data-path>${opts(p.path)}</select></label>
          <label>${ui("First line")}<input data-start type="number" min="1" value="${p.start}"></label><label>${ui("Last line")}<input data-end type="number" min="1" value="${p.end}"></label>
          <pre class="anchor">${html(p.text)}</pre>${j?`<button class="minor" data-drop>${ui("Remove source")}</button>`:""}</details>`).join("")}
        ${u.parts.length<4 && files.some(f=>!u.parts.some(p=>p.path===f.path))?`<button class="minor" data-companion>${ui("Add a related source")}</button>`:""}
        <p class="hint">${ui("Literal references found")} · ${html((index.get(u.parts[0].path)?.refs??[]).join(", ")||"—")}</p>
        <p class="hint">${ui("Referenced material to locate")} · ${html(missing(u,index).join(", ")||"—")}</p>
        <button class="minor" ${editing?"hidden":""} data-remove-unit>${ui("Remove suggested unit")}</button></section>`).join("")}
      ${plan.length?`<button class="primary" id="confirmPlan">${ui("Save path locally")}</button>`:""}`;
    for(const section of main.querySelectorAll("[data-proposal]")){
      const i=Number(section.dataset.proposal),u=plan[i];
      const choice=section.querySelector("[data-choice]");
      if(choice)choice.onchange=()=>{Object.assign(u,u.choices[Number(choice.value)]);u.parts=[...u.parts];render();};
      const addDecision=section.querySelector("[data-add-decision]");
      if(addDecision)addDecision.onclick=()=>{
        const next=u.choices.find(c=>!plan.some(v=>v.primary===c.primary && v.symbol===c.symbol));
        if(!next)return;
        plan.push({...next,parts:[...next.parts],choices:u.choices,key:"unit-"+(++nextUnit),requires:[]});render();
      };
      if(addDecision)addDecision.disabled=u.choices.every(c=>plan.some(v=>v.primary===c.primary && v.symbol===c.symbol));
      section.querySelector("[data-title]").oninput=e=>{u.title=e.target.value;};
      section.querySelector("[data-foundation]").oninput=e=>{u.foundation=e.target.value;};
      section.querySelector("[data-goal]").oninput=e=>{u.goal=e.target.value;};
      for(const box of section.querySelectorAll("[data-req]"))box.onchange=()=>{
        u.requires=[...section.querySelectorAll("[data-req]:checked")].map(b=>b.dataset.req);
      };
      section.querySelector("[data-remove-unit]").onclick=()=>{
        plan=plan.filter(other=>other!==u);
        for(const other of plan)other.requires=other.requires.filter(k=>k!==u.key);
        render();
      };
      const add=section.querySelector("[data-companion]");
      if(add)add.onclick=()=>{
        const p=files.filter(f=>!u.parts.some(p=>p.path===f.path)).map(f=>excerpt(f)).find(Boolean);
        if(p){u.parts.push(p);render();}
      };
      for(const detail of section.querySelectorAll("[data-part]")){
        const j=Number(detail.dataset.part),path=detail.querySelector("[data-path]"),a=detail.querySelector("[data-start]"),b=detail.querySelector("[data-end]");
        function changeFile(switched){
          const f=index.get(path.value),p=f && (switched?excerpt(f):excerpt(f,a.valueAsNumber,b.valueAsNumber));
          const ok=p && !u.parts.some((old,k)=>k!==j && old.path===p.path && (old.hash!==p.hash || (old.start<=p.end && p.start<=old.end)));
          if(!ok){detail.dataset.invalid="1";detail.querySelector("pre").textContent=ui("Choose a distinct source and a valid line range.");return;}
          delete detail.dataset.invalid;
          u.parts[j]=p;a.value=p.start;b.value=p.end;
          detail.querySelector("pre").textContent=p.text;
          detail.querySelector("summary").textContent=p.path+" · L"+p.start+"–"+p.end;
          if(switched){u.uses=[];u.partial=false;render();main.querySelector(`[data-proposal="${i}"] [data-part="${j}"]`).open=true;}
        }
        path.onchange=()=>changeFile(true);a.oninput=b.oninput=()=>changeFile(false);
        const drop=detail.querySelector("[data-drop]");
        if(drop)drop.onclick=()=>{u.parts.splice(j,1);render();};
      }
    }
    if($("#confirmPlan"))$("#confirmPlan").onclick=e=>submit(e.currentTarget,ui("Saving…"),async()=>{
      if(main.querySelector("[data-invalid]"))throw Error("Choose a distinct source and a valid line range.");
      const proposals=plan.map(({key,title,goal,responsibility,foundation,requires,parts})=>({key,title,goal,responsibility,foundation,requires,parts,missing:missing({parts},index)}));
      const payload=editing?{action:"editMaterial",unit:editing.key,stamp:project.stamp,proposal:proposals[0]}:{name:$("#scanName").value,plan:proposals};
      if(new TextEncoder().encode(JSON.stringify(payload)).length>89000)throw Error("Shorten the selected excerpts before saving the path.");
      const p=await api(route,payload);location.assign("/?project="+encodeURIComponent(p.id));
    });
  }
  function missing(u,index) {
    return [...new Set(u.parts.flatMap(p=>{
      const f=index.get(p.path);
      return [...(f?.missing??[]),...(f?.refs??[]).filter(r=>!index.has(r))];
    }))].slice(0,20);
  }
}

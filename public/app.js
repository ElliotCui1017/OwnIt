import {
  debtPanel,
  evidenceName,
  nodeCard,
  outcome,
  reference,
} from "./study-panels.js";
import { scanView } from "./scan-view.js";
import { libraryRoom,libraryShelf } from "./library.js";
import { projectLink, projectView } from "./project-view.js";
import { comparisonHelp, currentHelp, promptFor } from "./checks.js";
import { focusPanel, learningSummary, tutorPanel } from "./learning-view.js";
import { goalEvidence, targetOf, targets } from "./targets.js";
import { briefView } from "./workshop-brief.js";
import { showWorkshopReplay } from "./workshop-replay.js";
import { showRecording } from "./recording.js";
import { sample } from "./sample.js";
import { dependencyDiagram } from "./map.js";
import {
  bindVisitChoice,visitChoice,briefVisit,
  assessedState,
  recommend,
  stateLabel,
  treatmentLabels,
  treatmentOf,
} from "./priority.js";

import { returnView, evidenceSummary, visitTimer, visitView } from "./return-view.js";
import { showTransferReplay } from "./transfer-replay.js";
import { showChangeReplay } from "./change-replay.js";
import { fileExcerpt,materialEditor,sourceReferences } from "./material-input.js";
import { readSharedResponse } from "./sharing.js";
import { bindContinuity, profileView } from "./continuity-view.js";
import { languageControls, learningLanguage, learningLanguageControl, localTaskText, startLocalization, translate, ui, uiError } from "./i18n.js";
import { chineseLearningUnavailable, learningLanguageHeader } from "./languages.js";
const $ = (selector) => document.querySelector(selector);
startLocalization();
$("#languageSettings").innerHTML = languageControls();
const main = $("#main"),
  dialog = $("#dialog"),
  dialogBody = $("#dialogBody");
const html = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const stateBadge = (state) =>
  '<span class="state ' +
  html(state) +
  '">' +
  html(ui(stateLabel[state])) +
  "</span>";
const goals = [
  "Maintain this code safely",
  "Explain it in an interview",
  "Defend a business decision",
  "Set my own goal",
];
const initialLocation = new URLSearchParams(location.search);
const evidenceAnchor = location.hash.match(/^#attempt-(\d+)$/);
const pathId = initialLocation.get("path");
const pathFocus = initialLocation.get("focus") ?? "";
const pathQuery = pathId ? "&" + new URLSearchParams({path:pathId, focus:pathFocus}) : "";
const priorKind = initialLocation.get("kind")==="artifact" ? "artifact" : "version";
let revisionSource = initialLocation.get("previous");
let importKey, draft;
const emptyDraft = () => ({ name: "", source: "", choice: goals.at(-1), custom: "", related: [] });
function loadImportDraft() {
  try { return JSON.parse(sessionStorage.getItem(importKey)); }
  catch { return null; }
}
let importAttempt;
function saveImportDraft() {
  try { sessionStorage.setItem(importKey, JSON.stringify(draft)); }
  catch {}
}
function clearImportDraft() {
  draft = emptyDraft();
  importAttempt = undefined;
  try { sessionStorage.removeItem(importKey); }
  catch {}
}
let session,
  index = 0,
  transferOpen = false,
  pending = false,
  connected = null;
// Keep an unsent answer through refresh in this tab; remove it after a saved check.
const answers = {
  get(key) {
    try {
      return sessionStorage.getItem("ownit-answer/" + key);
    } catch {
      return "";
    }
  },
  set(key, value) {
    try {
      sessionStorage.setItem("ownit-answer/" + key, value);
    } catch {}
  },
  delete(key) {
    try {
      sessionStorage.removeItem("ownit-answer/" + key);
    } catch {}
  },
  keys() {
    try {
      return Object.keys(sessionStorage)
        .filter((k) => k.startsWith("ownit-answer/"))
        .map((k) => k.slice(13));
    } catch {
      return [];
    }
  },
};
const timer=visitTimer();
let trackImport=initialLocation.get("track")==="1";
const notice = (message) => {
  $("#announce").textContent = message;
};
function errorbox(message, anchor) {
  const surface = dialog.open ? dialogBody : main;
  const box = surface.querySelector("#error") || document.createElement("div");
  box.id = "error";
  box.className = "error";
  box.setAttribute("role", "alert");
  box.textContent = uiError(message);
  if (message === chineseLearningUnavailable) {
    box.insertAdjacentHTML("beforeend", `<div class="language-recovery">
      ${learningLanguageControl()}<p>${ui("Choose English to continue with your draft. When you try again, review and confirm the new sharing preview.")}</p>
    </div>`);
  }
  if (!box.isConnected) {
    if (anchor?.isConnected) anchor.after(box);
    else surface.append(box);
  }
  box.scrollIntoView({ block: "nearest" });
}
async function api(path, body) {
  const options =
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-OwnIt-Preview":"1", [learningLanguageHeader]: learningLanguage() },
          body: JSON.stringify(body),
        };
  let r;
  try {
    r = await fetch(path, options);
  } catch {
    throw Error(
      ui("The local server is unavailable. Restart OwnIt and try again."),
    );
  }
  if(r.headers.get("content-type")?.startsWith("application/x-ndjson"))return readSharedResponse(r);
  const data = await r.json();
  if (!r.ok) throw Error(data.error || ui("Request failed."));
  return data;
}
function modal(title, content) {
  dialogBody.innerHTML =
    '<h2 class="dialog-title" id="dialogTitle">' +
    html(title) +
    "</h2>" +
    content;
  dialog.setAttribute("aria-labelledby", "dialogTitle");
  if (!dialog.open) dialog.showModal();
}
dialogBody.addEventListener("click", event => {
  const link = event.target.closest("a[href]");
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const target = new URL(link.href);
  if (target.origin === location.origin && target.pathname === location.pathname && target.search === location.search && /^#attempt-\d+$/.test(target.hash)) {
    const entry = document.getElementById(target.hash.slice(1));
    if (entry) {
      event.preventDefault();
      dialog.close();
      entry.closest("details").open = true;
      history.replaceState(null, "", target.hash);
      entry.focus();
    }
  }
});
$("#closeDialog").onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (!pending && e.target === dialog) dialog.close();
};
dialog.addEventListener("cancel", (e) => {
  if (pending) e.preventDefault();
});
$("#guideNav").onclick = () =>
  modal(
    ui("Field guide"),
    `<section class="guide-item"><h3>${ui("Understanding debt")}</h3><p>${ui("A gap between what your artifact can do and what you can explain, predict or safely change. Your goal determines which gaps deserve attention.")}</p></section>
<section class="guide-item"><h3>${ui("Read your evidence")}</h3><p><b>${ui("Unverified")}</b> ${ui("means there is too little evidence.")} <b>${ui("Partial understanding")}</b> ${ui("records correct reasoning with something missing. A")} <b>${ui("misconception")}</b> ${ui("needs an explicit conflicting claim. A correct outcome can still lack a mechanism. A task with missing information is held for clarification. A disputed check keeps your prior evidence. A second opinion from the same model can repeat the same mistake.")} <b>${ui("Transfer supported")}</b> ${ui("records a model judgment on one changed task. Use")} <b>${ui("Question this judgment")}</b> ${ui("to set a disputed record aside.")}</p></section>
<section class="guide-item"><h3>${ui("Study a decision, then transfer it")}</h3><p>${ui("Start with a core concept or its prerequisite. Explain your reasoning, inspect the quoted evidence and work through a short lesson. Try a new situation to see whether the reasoning transfers. Earlier judgments stay visible.")}</p></section>
<section class="guide-item"><h3>${ui("Your workspace")}</h3><p>${ui("Your local server saves sessions on this device. Creating a map or submitting an answer sends the relevant source and learning context to Agentaus. Import only material you can share. Remove a local session from its workspace.")}</p><div class="actions"><a class="secondary" href="/?return=1">${ui("Follow your work over several days")}</a><a class="minor" href="/?example=1">${ui("Recorded cache case")}</a><a class="minor" href="/?transfer=1">${ui("See a transfer example")}</a><a class="minor" href="/?workshop=1">${ui("Open the guided workshop")}</a><a class="secondary" href="/?self=1">${ui("Learn OwnIt with OwnIt")}</a></div></section>`,
  );
function showSetup() {
  modal(ui("Connect Agentaus"), `<ol>
    <li>${ui("Get an Agentaus API key through your account or the person who provides your access.")}</li>
    <li>${ui("In the OwnIt source folder, copy")} <code>.env.example</code> ${ui("to")} <code>.env</code>${ui(". Fill in the value after")} <code>AGENTAUS_API_KEY=</code> ${ui("in that file.")}</li>
    <li>${ui("Stop OwnIt in the terminal with")} <kbd>Ctrl</kbd>+<kbd>C</kbd>${ui(", then run")} <code>npm start</code> ${ui("in the same folder. If you use the Windows stable launcher, use the restart steps in the source README.")}</li>
    <li>${ui("Refresh this tab. Your import draft is kept here and you can inspect the sharing preview before sending.")}</li>
    </ol><p>${ui("Keep the key in the local configuration file.")} <a href="/?demo=1">${ui("Watch the three-minute demo")}</a> ${ui("while you set up.")}</p>`);
}
$("#profileNav").onclick = async () => {
  modal(ui("My understanding profile"),("<p>" + ui("Reading local evidence…") + "</p>"));
  const loading = dialogBody.firstElementChild;
  try {
    const profile = await api("/api/profile");
    if (dialog.open && loading.isConnected) modal(ui("My understanding profile"), profileView(profile,html));
  } catch (e) { if (dialog.open && loading.isConnected) errorbox(e.message); }
};
$("#savedNav").onclick = async () => {
  modal(ui("Saved sessions"), ("<p>" + ui("Loading local sessions…") + "</p>"));
  const loading = dialogBody.firstElementChild;
  try {
    const { sessions } = await api("/api/workspace");
    if (!dialog.open || !loading.isConnected) return;
    modal(
      ui("Saved sessions"),
      sessions.length
        ? sessions
            .map(
              (s) =>
                '<button class="session-link" data-id="' +
                html(s.id) +
                '"><strong>' +
                html(s.name) +
                "</strong><small>" +
                html(new Date(s.created).toLocaleDateString()) +
                " ↗</small></button>",
            )
            .join("")
        : ("<p>" + ui("Analyze an artifact to save your first session on this device.") + "</p>"),
    );
    dialogBody.querySelectorAll("[data-id]").forEach(
      (b) =>
        (b.onclick = async () => {
          try {
            if (pathId && b.dataset.id !== session?.id) {
              location.assign("/?session=" + encodeURIComponent(b.dataset.id));
              return;
            }
            openSession(await api("/api/sessions/" + b.dataset.id));
            dialog.close();
          } catch (e) {
            errorbox(e.message);
          }
        }),
    );
  } catch (e) {
    if (dialog.open && loading.isConnected) modal(ui("Saved sessions"), '<p class="error">' + html(uiError(e.message)) + "</p>");
  }
};
$("#homeNav").onclick = () => {
  if (!pending) location.assign("/");
};
document.addEventListener("click", event => {
  if (pending && event.target.closest?.("header a[href], main a[href]")) {
    event.preventDefault();
    notice(ui("This request is still open. Keep this tab open."));
  }
});
let lockedControls=[];
function lock(value) {
  if(value)timer.stop();
  pending = value;
  if(value){
    lockedControls=[...document.querySelectorAll("button:enabled,input:enabled,select:enabled,textarea:enabled")]
      .filter(control => !control.matches("[data-ownit-interface],[data-ownit-learning]"));
    for(const control of lockedControls)control.disabled=true;
  }else{
    for(const control of lockedControls)if(control.isConnected)control.disabled=false;
    lockedControls=[];
  }
  main.setAttribute("aria-busy", String(value));
}
async function submit(button, busyText, fn) {
  if (pending) return;
  const label = document.createElement("span");
  label.hidden = true;
  label.append(...button.childNodes);
  const waiting = document.createElement("span");
  waiting.innerHTML = '<i class="spin"></i> ' + busyText;
  button.append(label, waiting);
  const progress = document.createElement("p");
  progress.className = "hint request-status";
  progress.setAttribute("role", "status");
  progress.hidden = true;
  button.parentElement.after(progress);
  const timer = setTimeout(() => {
    progress.textContent = ui("This request is still open. Keep this tab open.");
    progress.hidden = false;
  }, 8000);
  $("#error")?.remove();
  lock(true);
  notice(busyText);
  try {
    await fn();
  } catch (e) {
    errorbox(e.message, progress);
  } finally {
    clearTimeout(timer);
    progress.remove();
    lock(false);
    if (button.isConnected) button.replaceChildren(...label.childNodes);
  }
}
function startWorkspace(projects = []) {
  importKey = "ownit-import/new";
  draft = loadImportDraft() ?? emptyDraft();
  const latest = projects.at(-1);
  if (latest) {
    main.innerHTML = `<section class="panel saved-project"><h1>${ui("Your saved project")}</h1>
      <div class="actions"><a class="primary" href="${html(projectLink(latest.id))}">${html(latest.name)} →</a>
      <a class="secondary" href="/?start=1">${ui("Start another question")}</a></div></section>`;
    return;
  }
  main.innerHTML = `<section class="hero start-hero"><div class="hero-copy">
    <h1>${ui("What do you need to decide?")}</h1>
    <p>${ui("Bring a question from your work. Find the rule behind it, try your reasoning, and stop when you have enough evidence.")}</p>
    </div><canvas class="terrain" aria-hidden="true"></canvas></section>
    <section class="panel starting-point"><label class="field-label" for="startQuestion">${ui("Your question or goal (optional)")}</label>
    <input class="text-input" id="startQuestion" maxlength="240" placeholder="${ui("What would change my decision if the inputs changed?")}">
    <div class="actions"><a class="primary" id="startExcerpt" href="/?import=1">${ui(draft.source ? "Continue your excerpt" : "Use an excerpt")} →</a>
    <a class="secondary" id="startFolder" href="/?scan=1">${ui("Find material in a folder")}</a></div>
    <p class="hint">${ui("You choose the material and review each request before it goes to Agentaus.")}</p></section>
    <p class="start-example"><a href="/?demo=1">${ui("See a worked example")}</a> · ${ui("Three minutes, no key needed.")}</p>`;
  terrain();
  const field = $("#startQuestion");
  const initialQuestion = draft.choice === goals.at(-1) ? draft.custom : translate(draft.choice);
  field.value = initialQuestion;
  $("#startExcerpt").onclick = () => {
    if (field.value !== initialQuestion) {
      draft.choice = goals.at(-1);
      draft.custom = field.value.trim();
      saveImportDraft();
    }
  };
  $("#startFolder").onclick = event => {
    event.currentTarget.href = "/?scan=1";
    if (field.value.trim()) {
      try {
        sessionStorage.setItem("ownit-folder-question", field.value.trim());
        event.currentTarget.href = "/?scan=1&question=1";
      } catch {}
    }
  };
}

function landing() {
  timer.stop();
  history.replaceState(
    null,
    "",
    initialLocation.get("trial") === "1" ? "/?trial=1" : initialLocation.get("import") === "1" ? "/?import=1"+(initialLocation.get("context")==="ownit"?"&context=ownit":"")+(trackImport?"&track=1":"")+(revisionSource ? "&previous="+encodeURIComponent(revisionSource)+"&kind="+priorKind : "") + pathQuery : "/",
  );
  const scope = revisionSource ? priorKind + "/" + revisionSource :
    initialLocation.get("trial")==="1" ? "trial" : initialLocation.get("context")==="ownit" ? "ownit-source" : "new";
  const key = "ownit-import/" + scope;
  if (importKey !== key) {
    importKey = key;
    draft = loadImportDraft() ?? emptyDraft();
    importAttempt = undefined;
  }
  session = undefined;
  document.title = ui("OwnIt · Understanding lab");
  const trial = initialLocation.get("trial") === "1";
  main.innerHTML = `<div class="section-title"><div><h2 id="import">${ui("Bring your work")}</h2><p>${ui("Paste a short decision memo, analysis or function you want to understand.")}</p></div></div>
<div class="keynote" id="keynote" hidden><p>${ui("Connect Agentaus to study your own work.")}</p><div class="actions"><button class="minor" type="button" id="showSetup">${ui("Setup instructions")}</button><a href="/?demo=1">${ui("Watch the demo")}</a></div></div>
<div class="import-grid"><section class="panel"><div class="panel-head"><h3><span class="glyph" aria-hidden="true">⌘</span> ${ui("Your excerpt")}</h3><div class="tools"><button class="minor" id="sample">${ui("Fill with an example")}</button><button class="minor" id="quickStart">${ui("Start guided code")}</button><button class="minor" id="fileBtn">${ui("↑ Open file")}</button><input type="file" id="file" hidden></div></div><div class="code-wrap"><div class="filebar"><span aria-hidden="true">◇</span><input id="filename" maxlength="100" aria-label="${ui("Name of your work")}" placeholder="${ui("A name for your work")}"></div><div class="codebox"><pre class="numbers" aria-hidden="true"></pre><textarea class="source" id="source" aria-label="${ui("Artifact excerpt")}" placeholder="${ui("Paste the work you want to understand…")}" spellcheck="false" wrap="off" maxlength="12000"></textarea></div></div><div class="code-foot"><span id="origin"></span><span id="chars"></span><button class="minor" type="button" id="clearImport">${ui("Clear draft")}</button></div><details id="materialEditor" class="block"><summary>${ui("Include related sources")}</summary><p>${ui("Choose only the rules or excerpts needed for your goal. Unchecked entries stay in this form. The total limit is 12,000 characters.")}</p><div data-rows></div><button class="secondary" data-add>${ui("Add a related source")}</button></details></section>
<section class="panel goal-card"><div class="panel-head"><h3><span class="glyph" aria-hidden="true">◎</span> ${ui("Learning goal")}</h3></div><div class="panel-body"><label class="field-label" for="custom">${ui("Your learning goal")}</label><input class="text-input" id="custom" list="goalExamples" maxlength="240" placeholder="${ui("e.g. Explain why we chose this option")}"><datalist id="goalExamples">${goals.slice(0,-1).map(g => "<option>" + ui(g) + "</option>").join("")}</datalist><div><p class="hint">${ui("Preview your goal and selected material before sharing. Your draft stays in this tab.")}</p><label class="share-check" id="trackChoice" ${trial?"hidden":""}><input id="trackImport" type="checkbox" ${trackImport?"checked":""}> ${ui("Keep a local visit record for this work.")}</label>${trial ? ("<label class=\"share-check\"><input id=\"shareTrial\" type=\"checkbox\"> " + ui("I have reviewed this excerpt and can send it to Agentaus.") + "</label>") : ""}<div class="actions"><button class="primary wide" id="analyze">${ui("Find my learning priorities")} <span>→</span></button></div></div></div></section></div>`;
  if (trial) {
    main.insertAdjacentHTML(
      "afterbegin",
      `<section class="trial-banner"><h2>${ui("Personal field trial")}</h2><p>${ui("Choose a short AI-assisted function you are allowed to share and one decision you feel unsure about. Answer in your own words, compare two checks and record your observations.")}</p></section>`,
    );
  }
  if ($("#quickStart"))
    $("#quickStart").onclick = (e) => {
      const requestId =
        importAttempt?.fingerprint === "guided"
          ? importAttempt.id
          : crypto.randomUUID();
      importAttempt = { fingerprint: "guided", id: requestId };
      submit(e.currentTarget, ui("Opening sample…"), async () => {
        const result = await api("/api/sessions", { guided: true, requestId });
        importAttempt = undefined;
        openSession(result, -1, true);
      });
    };
  const materials=materialEditor($("#materialEditor"), draft.related, related => {
    draft.related = related;
    saveImportDraft();
  }, errorbox);
  const code = $("#source"),
    filename = $("#filename"),
    custom = $("#custom");
  function sync() {
    if ($("#shareTrial")) $("#shareTrial").checked = false;
    draft.source = code.value;
    draft.name = filename.value;
    $(".numbers").textContent = Array.from(
      { length: code.value.split("\n").length },
      (_, i) => i + 1,
    ).join("\n");
    $("#chars").textContent =
      code.value.length.toLocaleString("en") + (" " + ui("/ 12,000 chars"));
    $("#origin").textContent =
      code.value === sample.source
        ? ui("Public sample · editable")
        : ui("Local excerpt · editable");
    $(".numbers").scrollTop = code.scrollTop;
  }
  code.value = draft.source;
  filename.value = draft.name;
  custom.value = draft.choice === goals.at(-1) ? draft.custom : draft.choice;
  code.oninput = filename.oninput = () => { sync(); saveImportDraft(); };
  code.addEventListener("ownit-revision",event=>{
    const old=event.detail,lines=old.source.split("\n");
    if(code.value || $("#materialEditor [data-rows]").children.length)return;
    const parts=old.materials.map(m=>({label:m.label,text:lines.slice(m.start-1,m.end).join("\n")}));
    code.value=parts[0].text;sync();
    for(const part of parts.slice(1))materials.append(part.label,part.text);
    if(parts.length>1)$("#materialEditor").open=true;
    saveImportDraft();
  });
  code.onscroll = () => ($(".numbers").scrollTop = code.scrollTop);
  sync();
  const goal = () => {
    draft.choice = goals.at(-1);
    draft.custom = custom.value;
    draft.goal = custom.value;
  };
  custom.oninput = () => { goal(); saveImportDraft(); };
  goal();
  const track = $("#trackImport");
  track.checked = draft.track ?? trackImport;
  track.onchange = () => { draft.track = track.checked; saveImportDraft(); };
  $("#clearImport").onclick = () => {
    clearImportDraft();
    code.value = filename.value = custom.value = "";
    materials.clear();
    $("#materialEditor").open = false;
    track.checked = trackImport;
    sync();
    goal();
    $("#error")?.remove();
    code.focus();
    notice(ui("Import draft cleared."));
  };
  if(initialLocation.get("context")==="ownit")api("/api/code-study/return-context").then(bundle=>{
    if(!code.isConnected || code.value || filename.value || custom.value)return;
    code.value=bundle.source;filename.value=bundle.name;custom.value=bundle.goal;sync();goal();
    for(const item of bundle.related)materials.append(item.label,item.text);
    $("#materialEditor").open=true;
    saveImportDraft();
  }).catch(e=>errorbox(e.message));
  $("#sample").onclick = () => {
    code.value = sample.source;
    filename.value = sample.name;
    sync();
    saveImportDraft();
    notice(ui("Public example loaded."));
  };
  $("#fileBtn").onclick = () => $("#file").click();
  $("#file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file || pending) return;
    lock(true);
    try {
      const content = await fileExcerpt(file);
      if (content === null) return;
      code.value = content;
      filename.value = file.name.slice(0, 100);
      sync();
      saveImportDraft();
      $("#error")?.remove();
      notice(ui("File loaded locally."));
    } catch (err) {
      errorbox(err.message);
    } finally {
      e.target.value = "";
      lock(false);
    }
  };
  $("#keynote").hidden = connected !== false;
  $("#showSetup").onclick = showSetup;
  $("#analyze").onclick = (e) => {
    if ($("#shareTrial") && !$("#shareTrial").checked)
      return errorbox(
        ui("Review the excerpt and confirm sharing before starting the trial."),
      );
    if (![draft.source, draft.goal].every(s => s.trim()))
      return errorbox(ui("Add some of your work and tell OwnIt what you want to be able to do."), e.currentTarget.parentElement);
    const input = {
      name: draft.name.trim() || "Untitled work",
      source: draft.source, related:materials.selected(),
      goal: draft.goal,
      trial: !!$("#shareTrial"),
      track:!!$("#trackImport")?.checked, resumeExact:!$("#shareTrial"), previousId:revisionSource, relationship:priorKind,
      shareConfirmed: $("#shareTrial")?.checked ?? false,
    };
    const fingerprint = JSON.stringify(input);
    if (importAttempt?.fingerprint !== fingerprint)
      importAttempt = { fingerprint, id: crypto.randomUUID() };
    submit(e.currentTarget, ui("Mapping decisions…"), async () => {
      const result = await api("/api/sessions", {
        ...input,
        requestId: importAttempt.id,
      });
      clearImportDraft();
      openSession(result, -1, true);
      if (revisionSource && result.id!==revisionSource) $("#continuity").click();
      revisionSource=null;
    });
  };
}
function terrain() {
  const c = $(".terrain");
  if (!c) return;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const draw = () => {
    if (!c.isConnected) return;
    const w = c.clientWidth,
      h = c.clientHeight,
      d = window.devicePixelRatio || 1;
    c.width = w * d;
    c.height = h * d;
    ctx.scale(d, d);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#637c5244";
    for (let x = 6; x < w; x += 17)
      for (let y = 7; y < h; y += 17) ctx.fillRect(x, y, 1.3, 1.3);
    const point = (u, v) => {
      const z =
        Math.exp(-((u - 0.19) ** 2 / 0.24 + (v + 0.07) ** 2 / 0.57)) * 0.83 +
        Math.exp(-((u + 0.54) ** 2 / 0.24 + (v - 0.26) ** 2 / 0.22)) * 0.39;
      return [
        (0.51 + u * 0.39 + v * 0.19) * w,
        (0.65 + v * 0.19 - u * 0.11 - z * 0.66) * h,
      ];
    };
    for (let j = 0; j <= 50; j++) {
      const v = -1 + j / 25;
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const p = point(-1 + i / 50, v);
        if (i === 0) ctx.moveTo(...p);
        else ctx.lineTo(...p);
      }
      ctx.strokeStyle = "rgba(180,226,137," + (0.3 + j * 0.009) + ")";
      ctx.lineWidth = 0.95;
      ctx.stroke();
    }
    for (let i = 0; i <= 22; i++) {
      ctx.beginPath();
      for (let j = 0; j <= 60; j++) {
        const p = point(-1 + i / 11, -1 + j / 30);
        if (j === 0) ctx.moveTo(...p);
        else ctx.lineTo(...p);
      }
      ctx.strokeStyle = "#a2d38339";
      ctx.stroke();
    }
  };
  draw();
  const observer = new ResizeObserver(() => {
    if (!c.isConnected) observer.disconnect();
    else draw();
  });
  observer.observe(c);
}
function openSession(s, selected = -1, focusTask = false) {
  if(session?.id!==s.id) timer.stop();
  session = s;
  index =
    Number.isInteger(selected) && selected >= 0 && selected < s.concepts.length
      ? selected
      : Math.max(0, recommend(s.concepts, s.goal, s.continuity));
  transferOpen = wasOpened(s, index);
  study();
  window.scrollTo(0, 0);
  if (focusTask) {
    const destination = answers.get(draftFor(s, index)) ? $("#answer") : $("#decisionTitle");
    destination?.focus();
  }
  notice(s.concepts[index].history.length ? ui("Saved decision opened.") : ui("Your first decision is ready."));
}
function bindPlanControls(node) {
  const save = (button, label, input, message) =>
    submit(button, label, async () => {
      session = await api("/api/sessions/" + session.id, {
        revision: session.revision,
        ...input,
      });
      dialog.close();
      study();
      notice(message);
    });
  main.querySelectorAll("[data-dispute]").forEach((button) => {
    button.onclick = () => {
      const attempt = Number(button.dataset.dispute);
      const entry = node.history[attempt];
      modal(ui("Review this judgment"),
        `<p>${html(entry.task.question)}</p><blockquote>${html(entry.answer)}</blockquote>
        <p>${ui("Set this assessment aside if the task, reference or judgment seems wrong. OwnIt keeps the original record and uses the remaining evidence for your plan.")}</p>
        <label class="field-label" for="reviewReason">${ui("Your reason · saved locally")}</label><textarea class="answer" id="reviewReason" maxlength="500"></textarea>
        <div class="actions"><button id="flagCheck" class="primary">${ui("Set aside")}</button>${entry.dispute ? ("<button id=\"restoreCheck\" class=\"secondary\">" + ui("Count this record again") + "</button>") : ""}</div>`);
      $("#reviewReason").value = entry.dispute?.reason ?? "";
      const selection = { action: "dispute", index, attempt };
      $("#flagCheck").onclick = (e) => save(e.currentTarget, "Saving…",
        { ...selection, reason: $("#reviewReason").value }, ui("Judgment set aside locally."));
      if ($("#restoreCheck")) $("#restoreCheck").onclick = (e) => save(e.currentTarget,
        "Restoring…", { ...selection, restore: true }, ui("Judgment restored."));
    };
  });
  $("#adjust").onclick = () => {
    modal(
      ui("Choose how to handle this debt"),
      `<p>${html(node.title)} · ${html(session.goal)}</p>
      <label class="field-label" for="treatment">${ui("Your decision")}</label><select class="text-input" id="treatment">
      <option value="suggested">${ui("Use suggested priority")}</option>${Object.entries(
        treatmentLabels,
      )
        .map(([k, v]) => '<option value="' + k + '">' + ui(v) + "</option>")
        .join("")}</select>
      <label class="field-label" for="reason">${ui("Why this fits your goal")}</label><textarea class="answer" id="reason" maxlength="500"></textarea>
      <div class="actions"><button id="savePolicy" class="primary">${ui("Save decision")}</button></div>`,
    );
    $("#treatment").value = node.override?.treatment ?? "suggested";
    $("#reason").value = node.override?.reason ?? "";
    $("#savePolicy").onclick = (e) =>
      save(
        e.currentTarget,
        "Saving…",
        {
          action: "treatment",
          index,
          treatment: $("#treatment").value,
          reason: $("#reason").value,
        },
        ui("Your decision is saved."),
      );
  };
  $("#changeGoal").onclick = () => {
    modal(
      ui("Review your learning goal"),
      `<p>${ui("Agentaus will reconsider the existing concepts using your excerpt and new goal. You will get a new plan for the same decisions. Previous answers stay in your history.")}</p>
      <label for="revisedGoal" class="field-label">${ui("Learning goal")}</label><input class="text-input" id="revisedGoal" maxlength="240">
      <div class="actions"><button class="primary" id="saveGoal">${ui("Update learning plan")}</button></div>`,
    );
    $("#revisedGoal").value = session.goal;
    $("#revisedGoal").oninput=()=>{$("#saveGoal").disabled=!$("#revisedGoal").value.trim() || $("#revisedGoal").value.trim()===session.goal;};
    $("#revisedGoal").oninput();
    $("#saveGoal").onclick = (e) =>
      save(
        e.currentTarget,
        ui("Reconsidering priorities…"),
        { action: "goal", goal: $("#revisedGoal").value },
        ui("Updated debt plan saved."),
      );
  };
  if ($("#debrief"))
    $("#debrief").onclick = () => {
      modal(
        ui("Finish your personal trial"),
        `<p>${ui("Record what happened, including an unchanged answer or an interrupted trial. Your observations stay on this device.")}</p>
      <label for="feelChange" class="field-label">${ui("How did you reason through each task, if you attempted it?")}</label><textarea class="text-input" id="feelChange" maxlength="800"></textarea>
      <label for="feelJudgment" class="field-label">${ui("Which judgment would you dispute, if any?")}</label><textarea class="text-input" id="feelJudgment" maxlength="800"></textarea>
      <label for="feelFriction" class="field-label">${ui("Where did you hesitate or get stuck in OwnIt?")}</label><textarea class="text-input" id="feelFriction" maxlength="800"></textarea>
      <p class="hint">${ui("If a prompt does not apply, enter “None”.")}</p>
      <div class="actions"><button class="primary" id="saveDebrief">${ui("Save debrief locally")}</button></div>`,
      );
      const notes = session.trial.debrief;
      $("#feelChange").value = notes?.change ?? "";
      $("#feelJudgment").value = notes?.disagreement ?? "";
      $("#feelFriction").value = notes?.friction ?? "";
      $("#saveDebrief").onclick = (e) =>
        save(
          e.currentTarget,
          "Saving…",
          {
            action: "debrief",
            change: $("#feelChange").value,
            disagreement: $("#feelJudgment").value,
            friction: $("#feelFriction").value,
          },
          ui("Your debrief is saved locally."),
        );
    };
  $("#trialNotes").onclick = () => {
    modal(
      ui("Local trial notes"),
      `<p>${ui("Your submitted answers are in Evidence history. Record which decision mattered, where you got stuck, and whether the judgment seems fair. These notes stay in the local session.")}</p>
      <label class="field-label" for="reflection">${ui("Participant observations")}</label><textarea id="reflection" class="answer" maxlength="2500" placeholder="${ui("What I expected · What changed · Friction or disagreement")}"></textarea>
      <div class="actions"><button class="primary" id="saveNotes">${ui("Save notes locally")}</button></div>`,
    );
    $("#reflection").value = session.reflection?.text ?? "";
    $("#saveNotes").onclick = (e) =>
      save(
        e.currentTarget,
        "Saving…",
        { action: "reflection", text: $("#reflection").value },
        ui("Local observations saved."),
      );
  };
}
function draftFor(s, n) {
  const node = s.concepts[n];
  return s.id + "/" + n + "/" + (promptFor(node)?.key || node.history.length);
}
function wasOpened(s, n) {
  const key = draftFor(s, n);
  return Boolean(promptFor(s.concepts[n])?.key || answers.get(key + "/open") || answers.get(key) || answers.get(key + "/prediction"));
}
function study() {
  try{localStorage.setItem("ownit-last-work",JSON.stringify({id:session.id,index,path:pathId,focus:pathFocus}));}catch{}
  const nodes = session.concepts,
    n = nodes[index],
    last = n.history.at(-1),
    next = recommend(nodes, session.goal, session.continuity);
  const met = goalEvidence(n, session.goal).met;
  const carried=session.continuity?.[index]==="carry" && !n.history.length && !n.override;
  const hasTransfer = nodes.some((c) =>
    c.history.some((h) => h.task.kind === "Transfer"),
  );
  const trial = session.trial;
  const trialStep = trial?.debrief
    ? ui("3 / Debrief saved locally")
    : hasTransfer
      ? ui("3 / Compare answers and record observations")
      : last
        ? ui("2 / Apply the lesson to a changed situation")
        : ui("1 / Trace your first decision");
  const task = promptFor(n);
  const aided = currentHelp(n).length > 0 || comparisonHelp(n);
  const draftKey = draftFor(session, index);
  const checking = task && !aided && (task.key || (last && transferOpen));
  const checkLabel = aided ? ui("Practice with help") : task?.revisit ? ui("Return check · build your own example") : task?.kind === "Transfer" ? ui("Check a changed situation") :
    task?.kind === "Independent" ? ui("Check your explanation") : ui("Try it in your own words");
  const needsFresh = aided || Boolean(last?.coached && !task?.key);
  const withheld = last && ["unscorable", "unconfirmed"].includes(last.signal);
  const preparedScope=JSON.stringify([session.goal,targetOf(n),n.history.length]);
  const preparedIssue=n.preparedCase?.scope===preparedScope && n.preparedCase.issue;
  const freshLabel = session.materials && !task?.application ? (targetOf(n)==="adapt" ? ui("Try my own changed condition") : ui("Try my own example")) : needsFresh ? ui("Get a fresh independent check") : !task || withheld ? ui("Open a fresh check") : ui("Change the question");
  history.replaceState(
    null,
    "",
    "/?session=" + encodeURIComponent(session.id) + "&concept=" + index + pathQuery,
  );
  const excerpt = session.exercise === "ownit"
    ? session.source.split("\n").slice(Math.max(0, n.sourceLine - 5), n.sourceLine + 5).join("\n")
    : session.exercise === "workshop" ? session.source : n.sourceQuote;
  const anchorLine =
    n.sourceLine ??
    session.source.slice(0, session.source.indexOf(n.sourceQuote)).split("\n")
      .length;
  document.title = session.name + " · OwnIt";
  const artifactSummary = session.materials
    ? `<p>${ui("Materials used to map decisions for your goal")}</p><ul>${session.materials.map(material => `<li>${html(material.label)}</li>`).join("")}</ul><p>${ui("Inspect each decision’s source basis below.")}</p>`
    : `<p>${html(session.summary)}</p>`;
  main.innerHTML = `<section class="study-head"><div><h1>${html(session.name)}</h1><details class="artifact-summary"><summary>${ui("Artifact summary")}</summary>${artifactSummary}</details><div class="study-meta"><span>◎ ${html(session.goal)}</span>${pathId || session.codeStudy?.startsWith("project-v191-") ? `<a href="${html(projectLink(pathId ?? "ownit",pathFocus))}">${ui("Back to project path")}</a>` : session.codeStudy ? ("<a href=\"/?self=1\">" + ui("Back to the OwnIt source path") + "</a>") : ""}</div></div><details class="map-detail"><summary>${ui("See decision dependencies")}</summary>${dependencyDiagram(nodes, index, html, session.goal)}</details></section>
<div class="session-links"><button class="minor" id="continuity">${session.continuity ? ui("View saved comparison") : ui("Compare with earlier work")}</button><button class="minor" id="changeGoal">${ui("Review goal")}</button></div>
<div class="section-title study-tools"><div><h2>${ui("Your decisions")}</h2>${next>=0 ? visitChoice() : ""}<p>${next < 0 ? ui("You can stop here for this goal.") : (ui("Next for your goal ·") + " ") + html(nodes[next].title) + (next !== index ? ` <button class="minor" data-node="${next}">${ui("Open decision")}</button>` : "")}</p></div><div class="actions"><button class="secondary" id="summary">${ui("My learning summary")}</button><a class="minor" href="/">${ui("Pause this visit")}</a></div></div>
${session.tracking ? ("<div class=\"actions\"><button class=\"minor\" id=\"timeVisit\">" + ui("Start focus timer") + "</button><button class=\"minor\" id=\"visitRecord\">" + ui("Visit record") + "</button></div>") : ""}
${trial ? ("<section class=\"trial-banner row\"><p><b>" + ui("Personal trial") + "</b> · ") + trialStep + '</p><button id="debrief" class="secondary">' + (trial.debrief ? ui("Review debrief") : ui("Record observations")) + "</button></section>" : ""}
<div class="study-grid"><aside class="panel"><div class="panel-head"><h3>${ui("Decisions")}</h3></div><div class="map-list">${nodes.map((c, i) => nodeCard(c, i, index, next, nodes, html, session.goal, session.continuity?.[i])).join("")}</div><p class="map-foot">${ui("Deferred and delegated items stay on your map. You can return to them at any time.")}</p></aside>
<section class="panel study-content"><h2 id="decisionTitle" tabindex="-1">${html(n.title)}</h2>${!n.coaching?.length ? tutorPanel(n, html, checking) : ""}${focusPanel(n, session.goal, html, session.continuity?.[index])}${n.basis ? ("<details class=\"block\"><summary>" + ui("Source basis") + "</summary><strong>" + ui("Original rules and conditions") + "</strong>")+sourceReferences(session,n.basis.rules.map(r=>r.line),html)+(n.basis.facts.length?("<strong>" + ui("Facts in the material") + "</strong>")+sourceReferences(session,n.basis.facts.map(f=>f.line),html):'')+(last?("<p>" + ui("Model interpretation ·") + " ")+html(n.basis.interpretation)+'</p>':'')+'</details>' : session.materials ? ("<details class=\"block\"><summary>" + ui("Source basis ·") + " ")+html(n.basisType)+("</summary><p>" + ui("Mapped from these source lines. Inferences depend on their stated conditions.") + "</p>")+sourceReferences(session,n.basisLines,html)+'</details>' : ""}<figure class="source-anchor"><figcaption>${session.exercise === "workshop" ? ui("Fictional decision brief · all assumptions") : (session.exercise === "ownit" ? (ui("Source around line") + " ") : (ui("Source excerpt · line") + " ")) + anchorLine}</figcaption>${session.codeStudy ? '<p class="hint">'+html(session.summary)+'</p><pre class="anchor">'+html(session.source)+'</pre>' : session.exercise === "workshop" ? briefView(excerpt, html, ui) : '<pre class="anchor">' + html(excerpt) + ("</pre><details><summary>" + ui("Inspect full artifact") + "</summary><pre class=\"anchor\">") + html(session.source) + '</pre></details>'}</figure>
<details class="block"><summary>${ui("Priority and delegation")}</summary>${debtPanel(n, html)}</details>
${last?.dispute ? `<p class="hint">${ui("This judgment is set aside. Your reason:")} ${html(last.dispute.reason)}</p>` : ""}
${last ? `<div class="feedback" ${checking ? "hidden" : ""}><span class="eyebrow">${html(ui(evidenceName(last)))}</span><h3>${last.coached ? ui("What your practice showed") : ui("What your answer showed")}</h3><blockquote>“${html(last.quote)}”</blockquote><p>${html(last.rationale)}</p>${outcome(last, html)}${reference(last, html)}${sourceReferences(session,last.review?.basisLines,html)}<button class="minor" data-dispute="${n.history.length - 1}">${last.dispute ? ui("Set aside · review decision") : ui("Question this judgment")}</button><h3>${last.dispute ? ui("Lesson from the disputed assessment") : last.signal === "unscorable" || last.signal === "unconfirmed" ? ui("Next check") : last.state === "demonstrated" || last.state === "supported" ? ui("Boundary to remember") : ui("Targeted lesson")}</h3><p>${html(last.lesson)}</p></div>` : ""}
${evidenceSummary(session.revisits?.[index],html)}
${met ? ("<p class=\"goal-met\"><b>" + ui("You have enough evidence for this target.") + "</b> ")+(briefVisit()?(ui("You can finish this visit here.") + " "):'')+("  <button class=\"minor\" id=\"finishDecision\">" + ui("See what to do next →") + "</button></p>") : ""}
${n.coaching?.length ? tutorPanel(n, html, checking) : ""}${!checking && n.coaching?.at(-1)?.basisLines ? sourceReferences(session,n.coaching.at(-1).basisLines,html):""}
${session.materials && !task?.application && n.history.length<20 && task?.mode!=="prepared" && !met ? (preparedIssue ? ("<p class=\"hint\">" + ui("A new case could not be verified. Your current question and draft are saved. Ask the tutor for a worked example whenever you like.") + "</p>") : ("<button class=\"secondary\" id=\"prepared\">" + ui("Give me a case to reason through") + "</button>")) : ""}
${aided ? ("<p class=\"hint\">" + ui("Any answer to this question will be saved as practice with help. Ready to try on your own? Open a fresh check below.") + "</p>") : ""}
${n.history.length >= 20 ? ("<p>" + ui("This decision has reached its 20-check limit. You can review every answer below.") + "</p>") : !task || (last?.coached && !session.exercise && !task.key && !aided && !transferOpen) ? "" : carried && !transferOpen ? ("<button id=\"transfer\" class=\"secondary\">" + ui("Try this decision anyway") + "</button>") : last && !transferOpen && !aided ? `<button id="transfer" class="${met ? 'secondary' : 'primary'}">${met ? ui("Try another situation (optional)") : ui("Try a new situation →")}</button>` : `<div class="block ${checking ? "verification" : ""}"><h3>${checkLabel}</h3>${checking ? ("<p class=\"hint\">" + ui("Use the source and your own reasoning. If you need help, you can ask at any time and turn this question into practice.") + "</p>") : ""}${task.application?.mode==="construct" && task.application.reason!=="chosen" ? ("<p class=\"hint\">" + ui("The suggested cases could not be verified. You can use your own pair below without waiting for another generation.") + "</p>") : ""}${task.context ? '<p class="question verbatim">' + html(task.application?.mode === "construct" || task.learnerExample || session.exercise ? localTaskText(task.context) : task.context) + "</p>" : ""}<p class="question" id="current-question" tabindex="-1">${html(session.exercise || session.codeStudy || task.mode || task.application || task.learnerExample ? localTaskText(task.question) : task.question)}</p>${task.predictionOptions ? `<label class="field-label" for="prediction">${ui("What do you predict?")}</label><select class="text-input" id="prediction"><option value="">${ui("Choose a result")}</option>${task.predictionOptions.map(({value,label}) => `<option value="${html(value)}">${html(session.exercise ? localTaskText(label) : label)}</option>`).join("")}</select>` : ""}${task.revisit ? ("<label class=\"field-label\" for=\"independence\">" + ui("How did you work this out?") + "</label><select id=\"independence\" class=\"text-input\"><option value=\"\">" + ui("Choose when ready") + "</option><option value=\"own\">" + ui("My own reasoning, using the artifact only") + "</option><option value=\"help\">" + ui("I consulted earlier answers, a person or an assistant") + "</option></select>") : ""}<label for="answer">${ui("Your reasoning")}</label><textarea id="answer" class="answer" maxlength="2500" placeholder="${task.predictionOptions ? ui("Which facts led to your choice?") : ui("What happens, and which facts explain why?")}"></textarea><p class="hint">${ui("Agentaus receives your response, the excerpt and task context.")} ${task.revisit ? ui("The review also uses earlier reasoning on this decision to check for a repeated example.") : task.predictionOptions ? ui("OwnIt checks the selected outcome locally.") : ui("Feedback on this task comes from Agentaus.")}</p><div class="actions"><button id="judge" class="primary">${aided ? ui("Save practice answer") : ui("Assess my answer")} →</button><button class="minor" id="askInstead">${ui("Use this as a tutor question")}</button></div></div>`}


${n.history.length < 20 && !(session.materials && task?.mode===(targetOf(n)==="adapt"?"contrast":"example")) && (!task?.application || aided) && (!session.exercise || needsFresh || !task) ? `<div class="actions"><button id="fresh" class="${!met && (needsFresh || !task || withheld) ? "primary" : "minor"}">${freshLabel}</button></div>` : ""}
${
  n.history.length
    ? `<details class="block"><summary>${ui("Evidence history (")}${n.history.length})</summary>${[
        ...n.history,
      ]
        .reverse()
        .map(
          (h, offset) =>
            `<article class="evidence" id="attempt-${n.history.length - 1 - offset}" tabindex="-1">
              <div class="row">${stateBadge(assessedState(h))}<small>${html(ui(h.coached ? "Practice with help" : h.task.kind))} · ${html(new Date(h.at).toLocaleDateString())}</small></div>
              <p>${html(h.task.context)} ${html(h.task.question)}</p>
              <blockquote>${html(h.answer)}</blockquote><p>${html(h.rationale)}</p>${outcome(h, html)}<small>${html(ui(evidenceName(h)))}</small>${reference(h, html)}
              <button class="minor" data-dispute="${n.history.length - 1 - offset}">${h.dispute ? ui("Set aside · review decision") : ui("Question this judgment")}</button>
              <details><summary>${ui("Quoted evidence and lesson")}</summary>
                <blockquote>“${html(h.quote)}”</blockquote><p>${html(h.lesson)}</p>
              </details>
            </article>`,
        )
        .join("")}</details>`
    : ""
}
</section></div>
<details class="block session-options"><summary>${ui("Session options")}</summary><div class="actions"><button class="secondary" id="new">${ui("+ New artifact")}</button>${session.tracking?"":("<button class=\"secondary\" id=\"visitRecord\">" + ui("Visit record") + "</button>")}<button class="secondary" id="trialNotes">${ui("Local trial notes")}</button><button class="minor danger" id="remove">${ui("Delete local session")}</button></div></details>`;
  document.querySelectorAll("[data-node]").forEach(
    (b) =>
      (b.onclick = () => {
        if (pending) return;
        index = Number(b.dataset.node);
        transferOpen = wasOpened(session, index);
        study();
        $(".study-content").scrollIntoView({ block: "nearest" });
      }),
  );
  document.querySelectorAll(".vertex").forEach((vertex) => {
    vertex.onkeydown = (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        vertex.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        document.querySelector(".vertex.picked")?.focus();
      }
    };
  });
  bindVisitChoice(study);
  $("#new").onclick = () => location.assign("/?import=1");
  if ($("#transfer"))
    $("#transfer").onclick = () => {
      transferOpen = true;
      answers.set(draftKey + "/open", "yes");
      study();
      $("#answer").focus();
    };
  if ($("#answer")) {
    $("#answer").value = answers.get(draftKey) || "";
    const independence = $("#independence");
    if (independence) {
      independence.value = answers.get(draftKey + "/independence") || "";
      independence.onchange = () => answers.set(draftKey + "/independence", independence.value);
    }
    const predictionField = $("#prediction");
    if (predictionField) {
      predictionField.value = answers.get(draftKey + "/prediction") || "";
      predictionField.onchange = () => answers.set(draftKey + "/prediction", predictionField.value);
    }
    $("#answer").oninput = (e) => answers.set(draftKey, e.target.value);
    $("#askInstead").onclick = () => openTutor($("#answer").value);
    $("#judge").onclick = (e) => {
      const answer = $("#answer").value;
      const prediction = predictionField?.value;
      const independence=$("#independence")?.value;
      if(task.revisit && !independence) return errorbox(ui("Choose how you worked this out before submitting."));
      if (predictionField && !prediction && answer.trim()) { openTutor(answer); return; }
      if (predictionField && !prediction) return errorbox(ui("Choose a prediction, or select Help me understand."));
      if (!answer.trim())
        return errorbox(
          ui("Write your reasoning or say what you are unsure about."),
        );
      submit(e.currentTarget, ui("Checking evidence…"), async () => {
        session = await api("/api/sessions/" + session.id + "/answers", {
          revision: session.revision,
          index,
          answer,
          prediction, independence,
        });
        answers.delete(draftKey);
        answers.delete(draftKey + "/prediction");
        answers.delete(draftKey + "/independence");
        answers.delete(draftKey + "/open");
        transferOpen = false;
        study();
        notice(ui("Assessment and evidence saved."));
        $(".feedback").scrollIntoView({ block: "nearest" });
      });
    };
  }
  if($("#prepared"))$("#prepared").onclick=e=>submit(e.currentTarget,ui("Preparing a case…"),async()=>{
    if(answers.get(draftKey)?.trim())return errorbox(ui("Your current question has a draft. Finish it, use it as a tutor question, or clear it before switching cases."));
    session=await api("/api/sessions/"+session.id,{revision:session.revision,index,action:"prepared"});
    transferOpen=true;study();($("#current-question")??$("#askTutor")).focus();
  });
  if ($("#fresh")) $("#fresh").onclick = e => submit(e.currentTarget, ui("Opening a fresh check…"), async () => {
    if (answers.get(draftKey)?.trim() || answers.get(draftKey + "/prediction")) return errorbox(ui("Finish your saved draft or clear its text before opening a different check."));
    session = await api("/api/sessions/" + session.id, { revision: session.revision, index, action: "fresh" });
    transferOpen = true;
    study();
    $("#current-question").focus();
  });
  bindContinuity({session, api, html, modal, submit, openSession, suggested:session.studyPrevious??revisionSource, suggestedKind:session.studyPrevious?"version":priorKind, dialog, errorbox, refresh: s=>{session=s;study();}});
  $("#summary").onclick = () => {
    modal(ui("My learning summary"), learningSummary(session, html));
    if ($("#summaryNext")) $("#summaryNext").onclick = () => {
      dialog.close();
      main.querySelector('button.node[data-node="' + next + '"]').click();
    };
  };
  if ($("#finishDecision")) $("#finishDecision").onclick = () => $("#summary").click();
  $("#depth").onclick = () => {
    modal(ui("What do you need to do?"), '<p>' + html(n.title) + '</p>' + Object.entries(targets).map(([k,v]) =>
      '<button class="secondary depth-choice" data-target="' + k + '">' + html(ui(v)) + (targetOf(n) === k ? (" " + ui("· current")) : "") + '</button>').join(""));
    for (const b of dialogBody.querySelectorAll("[data-target]")) b.onclick = () => submit(b, ui("Saving…"), async () => {
      session = await api("/api/sessions/" + session.id, { revision: session.revision, index, action: "depth", target: b.dataset.target });
      dialog.close(); study(); $("#depth").focus();
    });
  };
  $("#askTutor").onclick = () => openTutor();
  function openTutor(answerText) {
    const key = draftKey + "/help";
    modal(ui("What would you like to work through?"), `<label class="field-label" for="tutorQuestion">${ui("Your question")}</label>
      <textarea class="answer" id="tutorQuestion" maxlength="700" placeholder="${ui("I don’t understand why…")}"></textarea>
      <div class="actions">
        <button class="minor" data-hint="Explain the basic idea in everyday words.">${ui("Start with the basics")}</button>
        <button class="minor" data-hint="Show me a smaller, different example, one step at a time.">${ui("Show a small example")}</button>
        <button class="minor" data-hint="Which remaining condition could change the result? Show a counterexample and cite the source.">${ui("Check an exception")}</button>
        <button class="minor" data-hint="Which passage gives the rule, which facts describe this case, and what information would we still need?">${ui("Find the rule behind the result")}</button>
        <button class="minor" id="termPrompt">${ui("Unpack a term or sentence")}</button>
      </div>
      <p class="hint">${ui("You can ask in Chinese or English. Keep the technical term or sentence as written so you can find it again in the source.")}</p>
      <p class="hint">${ui("Agentaus receives your question and the work you are studying. Asking for help turns the current question into practice.")}</p>
      <button class="primary" id="sendHelp">${ui("Explain it")}</button>`);
    const q = $("#tutorQuestion");
    q.value = answerText === undefined ? answers.get(key) || "" : answerText.slice(0, q.maxLength);
    q.oninput = () => answers.set(key, q.value);
    for (const b of dialogBody.querySelectorAll("[data-hint]")) b.onclick = () => {
      const prompt = translate(b.dataset.hint);
      if (!q.value.includes(prompt)) {
        const combined = q.value.trim() ? q.value + "\n" + prompt : prompt;
        if (combined.length > q.maxLength) return errorbox(ui("Shorten your question to add this prompt."));
        q.value = combined;
      }
      q.oninput();
      q.focus();
    };
    $("#termPrompt").onclick = () => {
      const starter = translate("Explain this term or sentence in plain language, and point out where it matters in the original source:") + "\n";
      if (!q.value.startsWith(starter) && q.value.length + starter.length <= q.maxLength) {
        q.value = starter + q.value;
        q.oninput();
      }
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
    };
    q.focus();
    $("#sendHelp").onclick = e => {
      if (!q.value.trim()) return errorbox(ui("Type a question or choose an example prompt."));
      submit(e.currentTarget, ui("Preparing an explanation…"), async () => {
        session = await api("/api/sessions/" + session.id, { revision: session.revision, index, action: "coach", request: q.value });
        answers.delete(key); dialog.close(); study();
        $("#askTutor").focus(); $(".tutor").scrollIntoView({block:"center"});
      });
    };
  }
  bindPlanControls(n);
  if($("#timeVisit")){
    $("#timeVisit").textContent=timer.active()?ui("Pause focus timer"):ui("Start focus timer");
    $("#timeVisit").onclick=e=>{
      if(timer.active())timer.stop();
      else {timer.start(session.id);e.currentTarget.textContent=ui("Pause focus timer");}
    };
  }
  if($("#revisit") && task?.revisit) $("#revisit").hidden=true;
  if($("#revisit")) $("#revisit").onclick=e=>submit(e.currentTarget,ui("Opening return check…"),async()=>{
    if(answers.get(draftFor(session,index)) && !task?.revisit) return errorbox(ui("Finish your saved draft or clear its text before opening a different check."));
    session=await api("/api/sessions/"+session.id,{revision:session.revision,index,action:"revisit"});
    transferOpen=true;study();$("#current-question")?.focus();
  });
  $("#visitRecord").onclick=async()=>{
    await timer.stop();
    try {
      const log=await api("/api/visits/"+session.id);
      modal(ui("Visit record"),visitView(log,session,html));
      const save=(button,data)=>submit(button,"Saving…",async()=>{
        session=await api("/api/sessions/"+session.id,{revision:session.revision,...data});
        study();await $("#visitRecord").onclick();
      });
      $("#toggleTracking").onclick=e=>save(e.currentTarget,{action:"tracking",enabled:!log.tracking});
      if($("#saveVisit"))$("#saveVisit").onclick=e=>save(e.currentTarget,{action:"visitNote",route:$("#visitRoute").value,text:$("#visitText").value});
    }catch(e){errorbox(e.message);}
  };
  $("#remove").onclick = () => {
    modal(
      ui("Delete this session?"),
      ("<p>" + ui("Remove this artifact and all its evidence from your local workspace. This cannot be undone.") + "</p><div class=\"actions\"><button id=\"cancel\" class=\"secondary\">" + ui("Keep session") + "</button><button id=\"confirm\" class=\"minor danger\">" + ui("Delete session") + "</button></div>"),
    );
    $("#cancel").onclick = () => dialog.close();
    $("#confirm").onclick = (e) =>
      submit(e.currentTarget, ui("Deleting…"), async () => {
        await api("/api/sessions/" + session.id, {
          revision: session.revision,
          action: "delete",
        });
        for (const k of answers.keys())
          if (k.startsWith(session.id + "/")) answers.delete(k);
        dialog.close();
        location.assign("/");
      });
  };
}
async function startSelfStudy() {
  const chapters=await api("/api/code-study");
  document.title = ui("Learn OwnIt with OwnIt");
  main.innerHTML = `<section class="panel study-content">
    <h1>${ui("Learn OwnIt with OwnIt")}</h1><p><a class="secondary" href="/?project=ownit">${ui("Learn the OwnIt project")} →</a></p>
    <p>${ui("Trace how the real project decides what you still need to learn. Start with the earlier queue, open the revision to compare it, then study what a later check can establish.")}</p>
    <label><input type="checkbox" id="studyTrack"> ${ui("Keep a local visit record for new source sessions.")}</label>
    ${chapters.map(c=>`<section class="block"><h3>${html(c.name)}</h3><small>${html(c.version)} · ${html(c.commit)} · ${html(c.file)} · ${html(c.symbol)}</small><p>${html(c.intro)}</p><button class="secondary" data-chapter="${html(c.key)}" ${!c.id && c.previous && !chapters.find(p=>p.key===c.previous)?.id?"disabled":""}>${c.id?"Continue":"Open"} ${ui("this excerpt")}</button></section>`).join("")}
    <p><a href="/?import=1&amp;context=ownit">${ui("Read the return check with its input and reference logic")}</a> ${ui("· opens two editable local excerpts from V1.4.")}</p>
    <p class="hint">${ui("The source and starting questions open locally. Your answers, requests for help and version comparisons use Agentaus. You can stop after the decision you came to understand.")}</p>
    <details><summary>${ui("Earlier guided exercise · assessment and storage")}</summary>
    <p>${ui("Start with your own prediction and explanation. You can compare it with a changed case and record your observations after both attempts.")}</p>
    <p class="hint">${ui("Opening the exercise creates a local session. Submitting an answer sends the bundled source and your response to Agentaus.")}</p>
    <div class="actions"><button id="startSelf" class="primary">${ui("Open the OwnIt exercise")}</button><a class="secondary" href="/">${ui("Workspace")}</a></div></details>
  </section>`;
  for(const button of main.querySelectorAll("[data-chapter]")) button.onclick=()=>submit(button,ui("Opening source…"),async()=>{
    const saved=await api("/api/sessions",{codeStudy:button.dataset.chapter,track:$("#studyTrack").checked});
    openSession(saved,-1,true);
    if(saved.studyPrevious && !saved.continuity) $("#continuity").click();
  });
  const requestId = crypto.randomUUID();
  $("#startSelf").onclick = (e) => submit(e.currentTarget, ui("Opening exercise…"), async () => {
    const result = await api("/api/sessions", { exercise: "ownit", shareConfirmed: true, requestId });
    openSession(result, 0, true);
  });
}
function lastWork(){
  try{return JSON.parse(localStorage.getItem("ownit-last-work")||"{}")??{};}catch{return {};}
}
function showReturn(data,trial=false){
  main.innerHTML=returnView(data,html,trial,lastWork());
  bindVisitChoice(()=>showReturn(data,trial));
}
const projectRoute = ["projects", "project", "scan", "rescan"].some(key => initialLocation.has(key));
const activeNav = projectRoute ? document.querySelector("a.nav") : $("#homeNav");
$("#homeNav").classList.toggle("active", !projectRoute);
activeNav.classList.add("active");
activeNav.setAttribute("aria-current", "page");
if(initialLocation.has("library")) {
  libraryRoom({main,api,id:initialLocation.get("library"),revision:initialLocation.get("version")}).catch(e=>errorbox(e.message));
} else if(initialLocation.has("scan") || initialLocation.has("rescan")) {
  scanView({main,api,html,submit,params:initialLocation}).catch(e=>errorbox(e.message));
} else if (initialLocation.has("project") || initialLocation.has("projects")) {
  projectView({main,api,html,submit,params:initialLocation}).then(()=>{if(initialLocation.has("projects"))return libraryShelf(main,api);}).catch(e=>errorbox(e.message));
} else if(initialLocation.get("return")==="1"){
  document.title=ui("Return to your work · OwnIt");
  api("/api/return").then(data=>{showReturn(data,true);}).catch(e=>errorbox(e.message));
} else if (initialLocation.get("transfer")==="1") {
  showTransferReplay(main,html).catch(e=>errorbox(e.message));
} else if (initialLocation.get("changes") === "1") {
  showChangeReplay(main,html).catch(e=>errorbox(e.message));
} else if (initialLocation.get("demo") === "1") {
  showWorkshopReplay(main, html).catch(e => errorbox(e.message));
} else if (initialLocation.get("example") === "1") {
  showRecording(main, html).catch((e) => errorbox(e.message));
} else if (initialLocation.get("workshop") === "1") {
  const requestId = crypto.randomUUID();
  main.innerHTML = ("<section class=\"panel study-content\"><span class=\"eyebrow\">" + ui("Fictional business case") + "</span><h1>" + ui("One room, two workshops") + "</h1><p>" + ui("North Quay Studio can run Print or Clay next week. Use its one-page brief to decide which workshop leaves more money. Ask for an example whenever a term is unfamiliar.") + "</p><p class=\"hint\">" + ui("Opening the brief is local. Asking for teaching or submitting an answer sends the relevant context to Agentaus.") + "</p><button class=\"primary\" id=\"startWorkshop\">" + ui("Open the workshop brief") + "</button></section>");
  $("#startWorkshop").onclick = e => submit(e.currentTarget, ui("Opening…"), async () =>
    openSession(await api("/api/sessions", { exercise: "workshop", requestId }), 0));
} else if (initialLocation.get("self") === "1") {
  startSelfStudy().catch(e=>errorbox(e.message));
} else if(initialLocation.get("start")==="1"){
  startWorkspace();
} else if(!initialLocation.size){
  api("/api/return").then(data=>{
    connected=data.configured;
    if(data.current.length) showReturn(data);
    else startWorkspace(data.projects);
    return libraryShelf(main,api);
  }).catch(e=>errorbox(e.message));
} else if(initialLocation.has("session")){
  const requested=initialLocation.get("session");
  api("/api/sessions/"+encodeURIComponent(requested)).then(async saved=>{
    const selected=Number(initialLocation.get("concept")??-1);
    if(initialLocation.get("revisit")==="1" && saved.revisits?.[selected]?.reference && !answers.get(draftFor(saved,selected)))
      saved=await api("/api/sessions/"+requested,{revision:saved.revision,index:selected,action:"revisit"});
    openSession(saved,selected,true);
    if (revisionSource && initialLocation.get("compareRevision")==="1") $("#continuity")?.click();
    if (evidenceAnchor) {
      const entry=document.getElementById("attempt-"+evidenceAnchor[1]);
      if (entry) {
        entry.closest("details").open=true;
        history.replaceState(null,"",location.search+evidenceAnchor[0]);
        entry.focus();
      }
    }
  }).catch(e=>errorbox(e.message));
} else {
  landing();
  api("/api/workspace")
    .then(async (data) => {
      connected = data.configured;
      if ($("#keynote")) $("#keynote").hidden = connected;
      if (revisionSource && data.sessions.some(s=>s.id===revisionSource) && $("#source")) {
        const previous = await api("/api/sessions/"+revisionSource);
        if ($("#source") && !session) {
          if(previous.tracking){
            $("#trackChoice").hidden=false;
            if(draft.track===undefined)$("#trackImport").checked=true;
          }
          $("#import").textContent = priorKind==="version" ? ui("Import a new version") : ui("Apply earlier learning to new work");
          $("#import").nextElementSibling.textContent = priorKind==="version" ? (ui("Paste the revised excerpt for") + " ")+previous.name+ui(". You can keep or edit the earlier goal.") : (ui("Paste the new work. You can compare it with") + " ")+previous.name+(" " + ui("after mapping it."));
          if (priorKind==="version" && !$("#filename").value) {
            $("#filename").value = previous.name;
            $("#filename").dispatchEvent(new Event("input"));
          }
          if(priorKind==="version" && previous.codeStudy?.startsWith("project-v191-") && !$("#source").value){
            $("#source").value=previous.source;
            $("#source").dispatchEvent(new Event("input"));
          }
          if(priorKind==="version" && previous.materials)$("#source").dispatchEvent(new CustomEvent("ownit-revision",{detail:previous}));
          if (!$("#custom").value) {
            $("#custom").value = previous.goal;
            $("#custom").dispatchEvent(new Event("input"));
          }
        }
      }
    })
    .catch((e) => errorbox(e.message));
}

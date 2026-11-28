import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { AppError } from "./agentaus.js";
import { goalEvidence, targetOf } from "../public/targets.js";
import { treatmentOf, learningActions, orderActions } from "../public/priority.js";
import { readingLabel } from "./continuity.js";
import { adoptFiles, confirmedPlan, matchesSession, observeFiles, prerequisites, sameExcerpts, selectedInput } from "./project-recipes.js";

const snapshot = JSON.parse(readFileSync(new URL("../study/ownit-v191.json", import.meta.url), "utf8"));
const ownit = "ownit";
const goalKey = value => createHash("sha256").update(value).digest("hex");
export const projectChapters = new Map();
for (const unit of snapshot.units) {
  const key = "project-v191-" + unit.key;
  const source = unit.parts.map(p => p.file + " · L" + p.start + "–" + p.end + "\n" + p.text).join("\n\n");
  const concepts = unit.decisions.map(d => {
    const sourceLine = source.split("\n").findIndex(line => line.includes(d.anchor)) + 1;
    if (!sourceLine) throw Error("Missing project study anchor: " + key);
    return {title:d.title, question:d.question, sourceLine, requires:[], why:unit.intro,
      importance:"core", treatment:"essential", target:"explain", effort:"small", effortReason:d.question,
      impact:unit.intro, taskType:"Explain"};
  });
  projectChapters.set(key, {key, artifact:{name:"OwnIt · " + unit.title, goal:unit.title, source},
    map:{summary:unit.intro, concepts}});
}

function decisions(session, diff) {
  return session.concepts.map((node, index) => {
    const evidence = goalEvidence(node, session.goal);
    const row = diff?.decisions[index];
    const carry = row?.action === "carry" && row.origin && !node.history.length && !node.override && targetOf(node) === "explain";
    const original = evidence.last;
    const ref = original ? {id:session.id, index, attempt:node.history.indexOf(original), at:original.at, status:readingLabel(original)}
      : carry ? {id:row.origin.id, index:row.origin.index, attempt:row.origin.attempt, at:row.origin.at, status:"Earlier answer applies"} : null;
    return {index, title:node.title, target:targetOf(node), treatment:treatmentOf(node),
      met:Boolean(evidence.met || carry), state:evidence.state, ref, action:row?.action,
      reason:node.override?.reason ?? node.plan?.impact ?? node.why};
  });
}

export function projectStore(db, read, diffFor) {
  db.exec("CREATE TABLE IF NOT EXISTS project_paths (id TEXT PRIMARY KEY, name TEXT NOT NULL, units TEXT NOT NULL)");
  const builtin = () => snapshot.units.map(u => ({
    key:u.key, requires:u.requires, title:u.title, intro:u.intro, chapter:"project-v191-" + u.key,
    parts:u.parts.map(({file,start,end}) => ({file,start,end}))
  }));
  function get(id) {
    const row = db.prepare("SELECT * FROM project_paths WHERE id=?").get(id);
    if (id === ownit) {
      const versions = new Map(JSON.parse(row?.units ?? "[]").map(u => [u.key,u]));
      return {id, name:"Learn the OwnIt project", commit:snapshot.commit, units:builtin().map(u => {
        const saved = db.prepare("SELECT id FROM sessions WHERE json_extract(data,'$.codeStudy')=? ORDER BY rowid LIMIT 1").get(u.chapter);
        return {...u, selected:versions.has(u.key), goalKey:goalKey(u.title), session:versions.get(u.key)?.session ?? saved?.id};
      })};
    }
    if (!row) throw new AppError(404, "Project unavailable.");
    return {id, name:row.name, units:JSON.parse(row.units)};
  }
  function view(id) {
    const p = get(id);
    return {...p, stamp:goalKey(JSON.stringify(p.units)), units:p.units.map(u => {
      const s = u.session && read(u.session);
      const diff = s && diffFor(s);
      // Keep every original attempt in the session. Old records with unknown scope
      // cannot close a decision in a newly assembled project.
      if (s) for (const node of s.concepts) {
        node.history = node.history.map(h => h.goal && typeof h.coached === "boolean" ? h : {...h,signal:"unconfirmed"});
      }
      const pending = s ? db.prepare(`SELECT s.id, json_extract(s.data,'$.name') name
        FROM comparisons c JOIN sessions s ON s.id=c.target
        WHERE c.previous=? AND json_extract(c.data,'$.kind')='version' ORDER BY s.rowid`).all(s.id) : [];
      const chapter = projectChapters.get(u.chapter);
      const isSnapshot = !!chapter && (!u.session || s?.codeStudy === u.chapter);
      const changedGoal = Boolean(s && u.goalKey !== goalKey(s.goal));
      const actions = s ? learningActions(s.concepts,s.goal,diff?.decisions.map(row=>row.action)) : [];
      const priorities = [false,true].map(brief => actions.toSorted((a,b)=>orderActions(a,b,brief))[0]);
      const observation = u.observation?.candidate && !read(u.observation.candidate)
        ? {...u.observation, candidate:undefined} : u.observation;
      return {...u, observation, title:u.title ?? s?.name ?? "Removed session", goal:s?.goal ?? u.recipe?.goal, changedGoal,
        unchangedExcerpt:Boolean(sameExcerpts(u)), sourceReview:Boolean(u.observation || u.dependencyReview),
        missing:!!u.session && !s, isSnapshot,
        files:u.recipe ? u.recipe.parts.map(p=>p.path) : isSnapshot ? [...new Set(u.parts.map(p => p.file))] : s?.materials?.map(m => m.label) ?? (s ? [s.name] : []),
        decisions:s ? decisions(s,diff) : [], successors:pending,
        priorities, next:priorities.map(action=>action?.index ?? -1)};
    })};
  }
  function save(p) {
    db.prepare("INSERT INTO project_paths VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET units=excluded.units")
      .run(p.id, p.name, JSON.stringify(p.id === ownit ? p.units.filter(u=>u.selected).map(u=>({key:u.key,session:u.session})) : p.units));
  }
  function change(id, input) {
    if (!id) {
      if (typeof input.name !== "string" || !input.name.trim() || input.name.length > 100)
        throw new AppError(400, "Enter a project name of up to 100 characters.");
      const p = {id:randomUUID(), name:input.name.trim(), units:input.plan ? confirmedPlan(input.plan) : []};
      for(const u of p.units)u.goalKey=goalKey(u.recipe.goal);
      save(p); return {id:p.id};
    }
    const p = get(id), unit = p.units.find(u => u.key === input.unit);
    const stale=()=>{throw new AppError(409,"Reopen this project and check the unit links.");};
    if(input.stamp!==undefined && input.stamp!==goalKey(JSON.stringify(p.units)))stale();
    if (input.action === "add" && id !== ownit) {
      const session = typeof input.session === "string" && read(input.session);
      if (!session || p.units.some(u=>u.session===input.session) ||
          (input.after && !p.units.some(u=>u.key===input.after)))
        throw new AppError(409, "Choose an available session and an earlier prerequisite.");
      p.units.push({key:randomUUID(), session:input.session, goalKey:goalKey(session.goal), requires:prerequisites(input.requires ?? (input.after?[input.after]:[]),p.units)});
    } else if(id!==ownit && input.action==="dependencies" && unit) {
      unit.requires=prerequisites(input.requires,p.units.slice(0,p.units.indexOf(unit)));
      if(unit.requires.some(k=>p.units.find(u=>u.key===k)?.observation || p.units.find(u=>u.key===k)?.dependencyReview))unit.dependencyReview=true;
    } else if(id!==ownit && input.action==="editMaterial" && unit?.recipe && input.stamp) {
      const [edit]=confirmedPlan([{...input.proposal,key:unit.key,requires:[]}]);
      if(unit.session && edit.recipe.goal!==unit.recipe.goal)stale();
      const materialChanged=JSON.stringify(edit.recipe.parts)!==JSON.stringify(unit.recipe.parts);
      unit.title=edit.title;
      if(unit.session){
        if(edit.recipe.foundation)unit.recipe.foundation=edit.recipe.foundation;
        else delete unit.recipe.foundation;
      }
      if(!unit.session) {
        unit.recipe=edit.recipe;unit.goalKey=goalKey(edit.recipe.goal);delete unit.observation;
      } else if(materialChanged) {
        unit.observation={parts:edit.recipe.parts,missing:edit.recipe.missing,requestId:edit.recipe.requestId};
      }
      const affected=new Set(materialChanged?[unit.key]:[]);
      for(const other of p.units)if(other.requires.some(k=>affected.has(k))){other.dependencyReview=true;affected.add(other.key);}
    } else if(id!==ownit && input.action==="rescan" && input.stamp) {
      observeFiles(p.units,input.rows);
    } else if(id!==ownit && input.action==="acceptSources" && unit?.observation && input.stamp) {
      if(unit.session && !sameExcerpts(unit))stale();
      adoptFiles(unit);
    } else if(id!==ownit && input.action==="reviewDependency" && unit?.dependencyReview && input.stamp) {
      if(unit.requires.some(k=>{const u=p.units.find(v=>v.key===k);return u?.observation || u?.dependencyReview;}))stale();
      delete unit.dependencyReview;
    } else if(id!==ownit && input.action==="prepare" && unit?.recipe && input.stamp) {
      return selectedInput(unit);
    } else if(id!==ownit && input.action==="bind" && unit?.recipe) {
      const active=unit.observation??unit.recipe;
      if(input.requestId!==active.requestId || input.session!==active.requestId || !matchesSession(unit,read(input.session)))stale();
      if(unit.session && unit.session!==input.session) {
        if(!unit.observation)stale();
        unit.observation.candidate=input.session;
      } else {
        if(unit.observation)adoptFiles(unit);
        unit.session=input.session;
      }
    } else if (id !== ownit && input.action === "goal" && unit && unit.session === input.previous) {
      const session = read(unit.session);
      if (!session || input.goal !== session.goal) throw new AppError(409, "Reopen this project and check the unit links.");
      unit.goalKey = goalKey(session.goal);
      if (unit.recipe) {
        unit.recipe.goal = session.goal;
        if (unit.observation) {
          unit.observation.requestId = randomUUID();
          delete unit.observation.candidate;
        }
      }
    } else if (input.action === "revision" && unit && unit.session === input.previous) {
      const report = typeof input.session === "string" && db.prepare("SELECT previous, json_extract(data,'$.kind') kind FROM comparisons WHERE target=?").get(input.session);
      if (!report || report.kind !== "version" || report.previous !== unit.session || p.units.some(u=>u.session===input.session))
        throw new AppError(409, "Choose a saved revision of this unit.");
      if(unit.recipe){
        if(!unit.observation || unit.observation.candidate!==input.session || !matchesSession(unit,read(input.session)))stale();
        adoptFiles(unit);
      }
      unit.session = input.session; if (id === ownit) unit.selected = true;
    } else if (id !== ownit && input.action === "remove" && unit && !p.units.some(u=>u.requires.includes(unit.key))) {
      p.units = p.units.filter(u => u !== unit);
    } else if (id !== ownit && input.action === "delete") {
      db.prepare("DELETE FROM project_paths WHERE id=?").run(id); return {removed:true};
    } else if (id === ownit && input.action === "restore" && unit?.selected) {
      unit.selected = false;
    } else throw new AppError(409, "Reopen this project and check the unit links.");
    save(p);
    return view(id);
  }
  return {list:() => [{id:ownit, name:"Learn the OwnIt project"}, ...db.prepare("SELECT id,name FROM project_paths WHERE id<>? ORDER BY rowid").all(ownit)], view, change};
}

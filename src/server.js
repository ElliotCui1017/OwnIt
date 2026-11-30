import { createServer } from "node:http";
import { atlasApi } from "./atlas-api.js";
import { localTutor } from "./local-tutor.js";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { defaultLanguage, isLanguage, learningLanguageHeader } from "../public/languages.js";
import { AppError, complete, configured } from "./agentaus.js";
import { searchHints } from "./search-hints.js";
import { analyze, assess, field } from "./learning.js";
import { openSourceExample,prepareCheck } from "./verification.js";
import { coach } from "./coaching.js";
import { goalEvidence, targetOf, targets } from "../public/targets.js";
import { replan } from "./planning.js";
import { exercises, predictionTask } from "./exercises.js";
import { orderActions,treatmentLabels } from "../public/priority.js";

import { assemble } from "./materials.js";
import { sharingGate } from "./sharing.js";
import { codeStudy } from "./code-study.js";
import { currentRole, currentRoles } from "./current-project.js";
import { projectChapters, projectStore } from "./projects.js";
import { applicationCheck,prepareSuppliedCase } from "./application.js";
import { compare, earlierWorks, resolveComparison, profile } from "./continuity.js";

import { baseline, lastExposure, openRevisit, revisitResult, initActivity, recordAction, saveFocus, visitRecord } from "./returning.js";

const assets = new Map(
  Object.entries({
    "/": ["index.html", "text/html"],
    "/library.js": ["library.js", "text/javascript"],
    "/library.css": ["library.css", "text/css"],
    "/transfer-replay.js": ["transfer-replay.js","text/javascript"],
    "/change-replay.js": ["change-replay.js", "text/javascript"],
    "/continuity-view.js": ["continuity-view.js", "text/javascript"],
    "/return-view.js": ["return-view.js","text/javascript"],
    "/material-input.js": ["material-input.js","text/javascript"],
    "/sharing.js": ["sharing.js","text/javascript"],
    "/app.js": ["app.js", "text/javascript"],
    "/responsibility.js": ["responsibility.js","text/javascript"],
    "/source-guides.js": ["source-guides.js","text/javascript"],
    "/project-scan.js": ["project-scan.js","text/javascript"],
    "/scan-view.js": ["scan-view.js","text/javascript"],
    "/project-view.js": ["project-view.js", "text/javascript"],
    "/languages.js": ["languages.js", "text/javascript"],
    "/messages-zh.js": ["messages-zh.js", "text/javascript"],
    "/i18n.js": ["i18n.js", "text/javascript"],
    "/style.css": ["style.css", "text/css"],
    "/sample.js": ["sample.js", "text/javascript"],
    "/mark.svg": ["mark.svg", "image/svg+xml"],
    "/priority.js": ["priority.js", "text/javascript"],
    "/checks.js": ["checks.js", "text/javascript"],
    "/targets.js": ["targets.js", "text/javascript"],
    "/learning-view.js": ["learning-view.js", "text/javascript"],
    "/map.js": ["map.js", "text/javascript"],
    "/study-panels.js": ["study-panels.js", "text/javascript"],
    "/workshop-brief.js": ["workshop-brief.js", "text/javascript"],
    "/workshop-replay.js": ["workshop-replay.js", "text/javascript"],
    "/recording.js": ["recording.js", "text/javascript"],
  }),
);
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

async function payload(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw new AppError(415, "Send JSON.");
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 90000) throw new AppError(413, "This request is too large.");
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || Array.isArray(value) || typeof value !== "object")
      throw Error();
    return value;
  } catch {
    throw new AppError(400, "Invalid JSON object.");
  }
}
export function buildServer({ dbPath = ":memory:", ask:provider = complete, offlineReplay=false, device=localTutor(process.env.OWNIT_LOCAL_ENGINE) } = {}) {
  const db = new DatabaseSync(dbPath);
  db.exec(
    "CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, data TEXT NOT NULL)",
  );
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS comparisons (
      target TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
      previous TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, data TEXT NOT NULL)`);
  initActivity(db);
  const readSession = id => {
    const row = db.prepare("SELECT data FROM sessions WHERE id=?").get(id);
    if (!row) throw new AppError(404,"Session unavailable.");
    return JSON.parse(row.data);
  };
  const reportFor = id => {
    const row = db.prepare("SELECT data FROM comparisons WHERE target=?").get(id);
    return row && JSON.parse(row.data);
  };
  const resolveReport = report => resolveComparison(report,readSession,reportFor);
  const exposureFor = (session,index) => {
    if (!Number.isInteger(index) || !session.concepts[index]) return undefined;
    const report = reportFor(session.id), row = report?.decisions[index];
    if (!row) return undefined;
    const previous = readSession(report.previousId);
    const old = previous.concepts[row.previous];
    const decision=resolveReport(report).decisions[index];
    return { kind:report.kind, principle:row.principle, boundary:row.boundary,
      link:{id:previous.id,index:row.previous,attempt:row.attempt,comparisonAt:report.at},
      relevant:["verify","partial"].includes(decision.action), relation:row.relation, currentAnchor:session.concepts[index].sourceQuote,
      comparison:row.reason, previousTasks:(old?.history ?? []).slice(-3).map(h=>({
      question:h.task.question, context:h.task.context, answer:h.answer, lesson:h.lesson
    })) };
  };
  const readOptional=id=>{
    const row=db.prepare("SELECT data FROM sessions WHERE id=?").get(id);
    return row ? JSON.parse(row.data) : null;
  };
  const diffFor=session=>{
    const report=reportFor(session.id);
    return report && resolveReport(report);
  };
  const revisitInfo=(session,diff,lookup=readOptional)=>session.concepts.map((n,i)=>{
    const reference=baseline(session,i,diff);
    const read=id=>id===session.id ? session : lookup(id);
    const sourceNode=reference && read(reference.id)?.concepts[reference.index];
    return {reference,lastExposureAt:sourceNode ? new Date(lastExposure(n,sourceNode,reference)).toISOString() : undefined,
      results:n.history.map((_,a)=>revisitResult(session,i,a,read,diff)).filter(Boolean)};
  });
  const present = session => {
    const diff=diffFor(session);
    const info=revisitInfo(session,diff);
    return {...session,...(diff ? {continuity:diff.decisions.map(row=>row.action)} : {}),
      ...(info.some(n=>n.reference || n.results.length) ? {revisits:info} : {})};
  };
  const busy = new Set();
  const projects = projectStore(db, readOptional, diffFor);
  const draining=()=>Boolean(process.env.OWNIT_CONTROL && existsSync(fileURLToPath(
    new URL("drain-"+process.pid,pathToFileURL(process.env.OWNIT_CONTROL+"/")))));
  const gate=sharingGate();
  const runtime={name:"Agentaus",complete:provider,available:provider===complete?configured:()=>true};
  const library=atlasApi(db,{busy,draining,payload,gate,runtime,device,headers});
  const reviewSharing=provider===complete || !offlineReplay;
  const server = createServer(async (req, res) => {
    const json = (code, body) => {
      if(res.destroyed)return;
      if(res.headersSent)return res.end(JSON.stringify({status:code,body})+"\n");
      res.writeHead(code, {
        ...headers,
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(body));
    };
    try {
      const port = server.address().port;
      const allowed = ["127.0.0.1:" + port, "localhost:" + port];
      if (!allowed.includes(req.headers.host))
        throw new AppError(403, "Use the local OwnIt address.");
      const path = req.url.split("?")[0];
      if(path.startsWith("/api/library"))return await library(path,req,res,json);
      if(req.method==="GET" && path==="/api/maintainer")return json(200,currentRoles());
      const role=path.match(/^\/api\/maintainer\/([a-z]+)$/);
      if(req.method==="GET" && role)return json(200,await currentRole(role[1]));
      const projectRoute = path.match(/^\/api\/projects(?:\/(ownit|[0-9a-f-]{36}))?$/);
      if (projectRoute && req.method === "GET")
        return json(200, projectRoute[1] ? projects.view(projectRoute[1]) : projects.list());
      if(path==="/api/health" && req.method==="GET"){
        return json(200,{product:"OwnIt",release:process.env.OWNIT_RELEASE??null,busy:busy.size,draining:draining()});
      }
      if (path==="/api/transfer-demo" && req.method==="GET") {
        const {stages}=JSON.parse(readFileSync(new URL("../experiments/transfer13/observations.json",import.meta.url),"utf8"));
        const stage=name=>stages.find(s=>s.stage===name);
        return json(200,{original:stage("answer-kit").reading, paired:stage("answer-stage").reading,
          restricted:stage("answer-curfew").reading, incompatible:stage("compare-counter").diff.decisions[0],
          lineage:stage("recompare-v3").diff.decisions[0]});
      }
      if (path === "/api/continuity-demo" && req.method === "GET") {
        const recording = name=>JSON.parse(readFileSync(new URL("../experiments/continuity/"+name+".json",import.meta.url),"utf8"));
        const journey=recording("journey"), results=recording("observations");
        const stage=name=>results.stages.find(s=>s.stage===name);
        return json(200,{baseline:journey.learned.concepts,version:journey.diff,next:journey.profile.actions[0],
          caption:stage("compare-caption").diff.decisions[0],stamp:stage("compare-stamp").diff.decisions[0],held:stage("answer-caption").reading});
      }
      if (path === "/api/workshop-replay" && req.method === "GET") {
        const recording = name => JSON.parse(readFileSync(new URL("../experiments/" + name, import.meta.url), "utf8"));
        return json(200, { assessment: recording("v11-workshop.json").session, teaching: recording("v11-coaching.json").session.concepts[0].coaching });
      }
      if (path === "/api/example" && req.method === "GET") {
        const recorded = (file) =>
          JSON.parse(
            readFileSync(new URL("../docs/" + file, import.meta.url), "utf8"),
          );
        return json(200, {
          caseStudy: recorded("example-v1.json"),
          disagreement: {
            task: recorded("../experiments/rc-risk.json").find((c) => c.id === "zero-as-a-value"),
            result: recorded("../experiments/rc-followup-result.json").rows.find((r) => r.id === "zero-as-a-value"),
          },
          comparison: recorded("goal-comparison.json"),
        });
      }
      if (req.method === "GET" && assets.has(path)) {
        const [file, type] = assets.get(path);
        const data = readFileSync(
          new URL("../public/" + file, import.meta.url),
        );
        res.writeHead(200, {
          ...headers,
          "Content-Type": type + "; charset=utf-8",
        });
        return res.end(data);
      }
      if(path==="/api/code-study/return-context" && req.method==="GET"){
        const chapter=codeStudy.get("return-v14");
        return json(200,{...chapter.artifact,name:"OwnIt d54ada5 · src/returning.js · revisitResult",related:[{label:"OwnIt d54ada5 · src/returning.js · dayMs, baseline and openRevisit",text:readFileSync(new URL("../study/return-input-v14.txt",import.meta.url),"utf8")}]});
      }
      if(path==="/api/code-study" && req.method==="GET"){
        const saved=db.prepare("SELECT id,json_extract(data,'$.codeStudy') AS chapter FROM sessions WHERE json_extract(data,'$.codeStudy') IS NOT NULL ORDER BY rowid").all();
        return json(200,[...codeStudy.values()].map(({key,previous,name,intro,file,commit,version,symbol})=>({
          key,previous,name,intro,file,commit,version,symbol,id:saved.find(row=>row.chapter===key)?.id
        })));
      }
      if (path === "/api/workspace" && req.method === "GET") {
        const sessions = db
          .prepare(
            "SELECT id, json_extract(data,'$.name') name, json_extract(data,'$.created') created FROM sessions ORDER BY created DESC",
          )
          .all();
        return json(200, { configured: configured(), sessions });
      }
      if (path === "/api/profile" && req.method === "GET") {
        const records = table => db.prepare("SELECT data FROM " + table).all().map(r=>JSON.parse(r.data));
        return json(200,profile(records("sessions"),records("comparisons")));
      }
      if (path==="/api/return" && req.method==="GET") {
        const sessions=db.prepare("SELECT data FROM sessions").all().map(r=>JSON.parse(r.data));
        const reports=db.prepare("SELECT data FROM comparisons").all().map(r=>JSON.parse(r.data));
        const previous=new Set(reports.filter(r=>r.kind==="version").map(r=>r.previousId));
        const current=sessions.filter(s=>!previous.has(s.id)).sort((a,b)=>(b.updated??b.created).localeCompare(a.updated??a.created));
        const diffs=new Map(), byId=new Map(sessions.map(s=>[s.id,s]));
        const {actions}=profile(sessions,reports,false,diffs);
        return json(200,{configured:configured(),projects:projects.list().filter(project=>project.id!=="ownit"),current:current.map(s=>({id:s.id,name:s.name,goal:s.goal,updated:s.updated??s.created,
          tracking:!!s.tracking, decisions:revisitInfo(s,diffs.get(s.id),id=>byId.get(id)).map((r,i)=>({index:i,title:s.concepts[i].title,
            baselineAt:r.reference?.at,lastExposureAt:r.lastExposureAt,result:r.results.at(-1)}))})),next:actions[0],shortNext:actions.toSorted((a,b)=>orderActions(a,b,true))[0]});
      }
      const logRoute=path.match(/^\/api\/visits\/([0-9a-f-]{36})$/);
      if(logRoute && req.method==="GET") return json(200,visitRecord(db,readSession(logRoute[1])));
      const sources = path.match(/^\/api\/continuity\/([0-9a-f-]{36})\/sources$/);
      if (sources && req.method === "GET") {
        const current = readSession(sources[1]);
        const earlier = db.prepare("SELECT data FROM sessions WHERE json_extract(data,'$.created')<=?").all(current.created);
        return json(200,earlierWorks(current,earlier.map(r=>JSON.parse(r.data))));
      }
      const continuity = path.match(/^\/api\/continuity\/([0-9a-f-]{36})$/);
      if (continuity && req.method === "GET") {
        const current = readSession(continuity[1]);
        const report = reportFor(current.id);
        return json(200,report ? resolveReport(report) : null);
      }
      const match = path.match(
        /^\/api\/sessions\/([0-9a-f-]{36})(\/answers)?$/,
      );
      if (match && req.method === "GET" && !match[2]) {
        const row = db
          .prepare("SELECT data FROM sessions WHERE id=?")
          .get(match[1]);
        if (!row) throw new AppError(404, "Session unavailable.");
        return json(200, present(JSON.parse(row.data)));
      }
      if (req.method !== "POST") throw new AppError(404, "Page unavailable.");
      if (req.headers.origin !== "http://" + req.headers.host)
        throw new AppError(403, "Open OwnIt in its local browser tab.");
      const input = await payload(req);
      const requestedLanguage = req.headers[learningLanguageHeader];
      const language = requestedLanguage ?? defaultLanguage;
      if (!isLanguage(language)) throw new AppError(400, "Choose English or Simplified Chinese for learning.");
      const consent=path.match(/^\/api\/sharing\/([0-9a-f-]{36})$/);
      if(consent){
        if(input.revoke===true)return json(200,{revoked:gate.revoke(consent[1])});
        gate.decide(consent[1],input.allow,input.includeMap);
        return json(200,{received:true});
      }
      if(draining())throw new AppError(503,"The local service is switching releases. Your saved work is available after restart.");
      if (projectRoute) return json(200, projects.change(projectRoute[1], input));
      if(logRoute){
        saveFocus(db,readSession(logRoute[1]),input);
        return json(200,{saved:true});
      }
      const locate=path==="/api/search-hints";
      if (!match && path !== "/api/sessions" && !locate)
        throw new AppError(404, "Page unavailable.");
      const lock = locate?"search-hints":match?.[1] || "import";
      if (busy.has(lock))
        throw new AppError(
          409,
          "A request is already in progress. Refresh when it finishes.",
        );
      busy.add(lock);
      const measurement={calls:0,ms:0};
      let trackingId, trackedGoal=input.goal, kind, detail="saved", failed=false, localAction=false;
      const importScope=!match ? {} : null;
      const ask=async(...args)=>{
        if (provider === complete && !configured())
          throw new AppError(503, "Connect Agentaus in the OwnIt source folder and restart the local server. Your draft stays in this tab.");
        if(reviewSharing){
          if(req.headers["x-ownit-preview"]!=="1")throw new AppError(428,"Use the local sharing preview before sending material to Agentaus.");
          await gate.authorize(res,args[1],args[2],headers,importScope,requestedLanguage);
        }
        if(res.destroyed)throw new AppError(409,"Sharing stopped when this connection closed.");
        const start=performance.now();
        measurement.calls++;
        try {return await (provider === complete ? complete(args[0],args[1],args[2],undefined,language) : provider(...args));}
        finally {measurement.ms+=performance.now()-start;}
      };
      try {
        if(locate)return json(200,await searchHints(input,ask));
        if (!match) {
          if(input.codeStudy!==undefined){
            const chapter=codeStudy.get(input.codeStudy) ?? projectChapters.get(input.codeStudy);
            if(!chapter) throw new AppError(400,"Choose an available source excerpt.");
            const find=db.prepare("SELECT data FROM sessions WHERE json_extract(data,'$.codeStudy')=? ORDER BY rowid LIMIT 1");
            const existing=find.get(chapter.key);
            if(existing) return json(200,present(JSON.parse(existing.data)));
            const previous=chapter.previous && find.get(chapter.previous);
            if(chapter.previous && !previous) throw new AppError(409,"Open the earlier queue first so the revision can be compared.");
            const session=await analyze(chapter.artifact,()=>chapter.map);
            session.id=randomUUID();
            session.codeStudy=chapter.key;
            if(previous) session.studyPrevious=JSON.parse(previous.data).id;
            if(input.track===true) session.tracking=true;
            db.prepare("INSERT INTO sessions VALUES (?,?)").run(session.id,JSON.stringify(session));
            return json(201,present(session));
          }
          const guided = input.guided === true;
          const selfStudy = input.exercise === "ownit";
          const exercise = input.exercise === "workshop" ? "workshop" : selfStudy ? "ownit" : guided ? "cache" : null;
          const trial = selfStudy || input.trial === true;
          const starter = exercise && exercises[exercise];
          const bundle=!starter && (reviewSharing || input.related?.length) ? assemble(input.name,input.source,input.related) : null;
          const artifact=starter ? starter.artifact : bundle ? {...input,...bundle} : input;
          const id = input.requestId ?? randomUUID();
          if (
            typeof id !== "string" ||
            !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)
          )
            throw new AppError(400, "Invalid import request.");
          const previous = db
            .prepare("SELECT data FROM sessions WHERE id=?")
            .get(id);
          if (previous) {
            const saved = JSON.parse(previous.data);
            if (
              saved.source !== artifact.source ||
              (bundle && JSON.stringify(saved.materials)!==JSON.stringify(bundle.materials)) ||
              typeof artifact.name !== "string" ||
              typeof artifact.goal !== "string" ||
              saved.name !== artifact.name.trim() ||
              (saved.originalGoal ?? saved.goal) !== artifact.goal.trim() ||
              Boolean(saved.guided) !== guided ||
              Boolean(saved.trial) !== trial ||
              (saved.exercise ?? (saved.guided ? "cache" : null)) !== exercise
            )
              throw new AppError(
                409,
                "This import identifier belongs to another excerpt.",
              );
            return json(200, present(saved));
          }
          if (trial && input.shareConfirmed !== true)
            throw new AppError(
              400,
              "Review the excerpt and confirm sharing before starting the trial.",
            );
          if(input.resumeExact===true && !starter && !trial && typeof input.source==="string" && typeof input.name==="string" && typeof input.goal==="string"){
            const manifest=bundle ? JSON.stringify(bundle.materials) : null;
            const predecessor=input.previousId??null, relationship=input.relationship??"version";
            const saved=db.prepare(`SELECT s.data FROM sessions s LEFT JOIN comparisons c ON c.target=s.id
              WHERE json_extract(s.data,'$.source')=? AND json_extract(s.data,'$.name')=? AND json_extract(s.data,'$.goal')=?
              AND (? IS NULL OR json_extract(s.data,'$.materials')=?) AND json_extract(s.data,'$.exercise') IS NULL AND json_extract(s.data,'$.trial') IS NULL
              AND (? IS NULL OR (s.id=? AND ?='version') OR (c.previous=? AND json_extract(c.data,'$.kind')=?))
              ORDER BY s.rowid DESC LIMIT 1`).get(artifact.source,input.name.trim(),input.goal.trim(),manifest,manifest,predecessor,predecessor,
                relationship,predecessor,relationship);
            if(saved){
              const existing=JSON.parse(saved.data);
              if(input.track===true && !existing.tracking){
                if(busy.has(existing.id)) throw new AppError(409,"This work is being updated. Reopen it when the request finishes.");
                existing.tracking=true;existing.revision++;
                db.prepare("UPDATE sessions SET data=? WHERE id=?").run(JSON.stringify(existing),existing.id);
              }
              return json(200,present(existing));
            }
          }
          if(input.track===true && !starter){trackingId=id;kind="map";}
          const session = await analyze(
            artifact,
            starter ? () => starter.map : ask,
          );
          if (guided) session.guided = true;
          if (starter) {
            session.exercise = exercise;
            session.concepts[0].nextTask = predictionTask(exercise, 0, 0).task;
          }
          if (trial) session.trial = { started: new Date().toISOString() };
          session.id = id;
          if(trackingId) session.tracking=true;
          db.prepare("INSERT INTO sessions VALUES (?,?)").run(
            session.id,
            JSON.stringify(session),
          );
          return json(201, session);
        }
        const row = db
          .prepare("SELECT data FROM sessions WHERE id=?")
          .get(match[1]);
        if (!row) throw new AppError(404, "Session unavailable.");
        const session = JSON.parse(row.data);
        if (input.revision !== session.revision)
          throw new AppError(
            409,
            "This session has changed. Reopen it to see the latest evidence.",
          );
        if(session.tracking) {trackingId=session.id;trackedGoal=session.goal;}
        kind=match[2] ? "answer" : input.action;
        if (!match[2] && input.action === "compare") {
          if (!["version","artifact"].includes(input.kind) || typeof input.previousId !== "string")
            throw new AppError(400,"Select the earlier work and its relationship.");
          const previous = readSession(input.previousId);
          if (previous.id === session.id || previous.created > session.created ||
              (previous.created === session.created && previous.id >= session.id))
            throw new AppError(400,"Choose an earlier session.");
          const saved = reportFor(session.id);
          if (saved && saved.previousId === previous.id && saved.kind === input.kind &&
              saved.previousGoal === previous.goal && saved.currentGoal === session.goal)
            return json(200,resolveReport(saved));
          if (saved) throw new AppError(409,"Remove the saved comparison before comparing again.");
          const ancestor = input.kind==="version" && reportFor(previous.id);
          const priorDiff = ancestor?.kind==="version" ? resolveReport(ancestor) : undefined;
          const report = await compare(previous,session,input.kind,ask,priorDiff);
          db.exec("BEGIN IMMEDIATE");
          try {
            if (readSession(previous.id).revision !== previous.revision ||
                readSession(session.id).revision !== session.revision || reportFor(session.id))
              throw new AppError(409,"One of the sessions changed. Reopen the comparison.");
            db.prepare("INSERT INTO comparisons VALUES (?,?,?)").run(session.id,previous.id,JSON.stringify(report));
            for (const node of session.concepts) {
              node.comparisonExposure = { at:report.at, attempt:node.history.length, taskKey:node.nextTask?.key ?? null };
            }
            session.updated=new Date().toISOString();
            session.revision++;
            db.prepare("UPDATE sessions SET data=? WHERE id=?").run(JSON.stringify(session),session.id);
            db.exec("COMMIT");
          } catch (error) { db.exec("ROLLBACK"); throw error; }
          return json(201,resolveReport(report));
        }
        if (!match[2] && input.action === "unlink") {
          db.prepare("DELETE FROM comparisons WHERE target=?").run(session.id);
          return json(200,{removed:true});
        }
        if (!match[2] && input.action === "delete") {
          db.prepare("DELETE FROM sessions WHERE id=?").run(session.id);
          return json(200, { removed: true });
        }
        if (match[2]) {
          const node=session.concepts[input.index], ref=node?.nextTask?.revisit?.reference;
          const origin=ref && readOptional(ref.id)?.concepts[ref.index]?.history[ref.attempt];
          await assess(session,input.index,input.answer,ask,input.prediction,exposureFor(session,input.index),input.independence,origin,language);
          const entry=session.concepts[input.index].history.at(-1);
          if (entry.crossApplication) {
            const current=exposureFor(session,input.index);
            entry.crossApplication=Boolean(current?.relevant && JSON.stringify(current.link)===JSON.stringify(entry.task.application.link));
          }
          detail=[entry.coached?"assisted":entry.signal,entry.crossApplication?"earlier evidence applied":null,
            goalEvidence(session.concepts[input.index],session.goal).met?"target met":null].filter(Boolean).join(" · ");
        } else {
          if(input.action==="tracking"){
            session.tracking=input.enabled===true;
          }else if(input.action==="useEarlier"){
            const diff=diffFor(session), row=diff?.decisions[input.index];
            if(!session.tracking || !Number.isInteger(input.index) || row?.action!=="carry" || !row.origin)
              throw new AppError(409,"This decision needs currently applicable source evidence.");
            const at=new Date().toISOString();
            session.concepts[input.index].lastReuseAt=at;
            db.prepare("INSERT OR IGNORE INTO activity(session,id,at,kind,idx,detail,goal) VALUES(?,?,?,'reuse',?,?,?)")
              .run(session.id,"reuse/"+diff.at+"/"+input.index+"/"+at.slice(0,10),at,input.index,"participant reported use of the earlier answer",session.goal);
          }else if(input.action==="visitNote"){
            if(!session.tracking || !["used earlier reasoning","started from scratch","not applicable"].includes(input.route))
              throw new AppError(400,"Choose how you approached this visit.");
            (session.visitNotes??=[]).push({at:new Date().toISOString(),goal:session.goal,route:input.route,
              text:field(input.text,"visit feedback",800)});
          }else if(input.action==="revisit"){
            const reference=baseline(session,input.index,diffFor(session));
            const key=session.concepts[input.index]?.nextTask?.key;
            openRevisit(session,input.index,reference,reference && readSession(reference.id));
            localAction=key!==session.concepts[input.index].nextTask.key;
          }else if(input.action==="sourceExample"){
            const key=session.concepts[input.index]?.nextTask?.key;
            openSourceExample(session,input.index);
            localAction=key!==session.concepts[input.index].nextTask.key;
          }else if(input.action==="prepared"){
            const exposure=exposureFor(session,input.index);
            if(exposure?.kind==="artifact")await applicationCheck(session,input.index,exposure,ask);
            else await prepareSuppliedCase(session,input.index,ask);
          }else if (input.action === "fresh" || input.action === "construct") {
            const exposure=exposureFor(session,input.index);
            if (exposure?.kind==="artifact") {
              const key=session.concepts[input.index]?.nextTask?.key;
              await applicationCheck(session,input.index,exposure,ask,input.action==="construct");
              localAction=key!==session.concepts[input.index].nextTask?.key;
            } else {
              if (input.action==="construct") throw new AppError(400,"Connect the earlier artifact first.");
              await prepareCheck(session,input.index,ask,exposure);
            }
          } else if (input.action === "coach") {
            detail=input.request==="Explain the basic idea in everyday words."?"basics":input.request==="Show me a smaller, different example, one step at a time."?"worked example":"learner question";
            await coach(session, input, ask);
          } else if (input.action === "depth") {
            const node = session.concepts[input.index];
            if (!Number.isInteger(input.index) || !node || !Object.hasOwn(targets, input.target)) throw new AppError(400, "Choose a learning target.");
            if(node.nextTask?.mode==="prepared" && targetOf(node)!==input.target){
              (node.replacedTasks??=[]).push({question:node.nextTask.question,context:node.nextTask.context});
              delete node.nextTask;
              delete node.pendingChange;
              node.pendingUnavailable=true;
            }
            node.targetChoice = input.target;
            if(node.nextTask?.mode==="contrast" && input.target==="explain")await prepareCheck(session,input.index,ask);
          } else if (input.action === "goal") {
            const goal=field(input.goal,"learning goal",240);
            if(goal===session.goal) return json(200,present(session));
            await replan(session,goal,ask);
          } else if (input.action === "treatment") {
            const node = session.concepts[input.index];
            if (!Number.isInteger(input.index) || !node)
              throw new AppError(400, "Select an existing concept.");
            if (input.treatment === "suggested") delete node.override;
            else {
              if (!Object.hasOwn(treatmentLabels, input.treatment))
                throw new AppError(400, "Select a valid treatment.");
              node.override = {
                treatment: input.treatment,
                reason: field(input.reason, "reason", 500),
                at: new Date().toISOString(),
              };
            }
          } else if (input.action === "dispute") {
            const entry = session.concepts[input.index]?.history?.[input.attempt];
            if (!Number.isInteger(input.index) || !Number.isInteger(input.attempt) || !entry)
              throw new AppError(400, "Select a saved assessment.");
            if (input.restore === true) delete entry.dispute;
            else entry.dispute = {
              reason: field(input.reason, "reason for review", 500),
              at: new Date().toISOString(),
            };
          } else if (input.action === "reflection") {
            session.reflection = {
              text: field(input.text, "trial notes", 2500),
              at: new Date().toISOString(),
            };
          } else if (input.action === "debrief" && session.trial) {
            const notes = Object.fromEntries(
              ["change", "disagreement", "friction"].map((key) => [
                key,
                field(input[key], key + " observation", 800),
              ]),
            );
            session.trial.debrief = { ...notes, at: new Date().toISOString() };
          } else throw new AppError(400, "Unknown action.");
          session.revision++;
        }
        session.updated=new Date().toISOString();
        const written = db
          .prepare(
            "UPDATE sessions SET data=? WHERE id=? AND json_extract(data,'$.revision')=?",
          )
          .run(JSON.stringify(session), session.id, input.revision);
        if (written.changes !== 1)
          throw new AppError(409, "Session changed. Reopen it to continue.");
        return json(200, present(session));
      } catch(error) { failed=true;throw error; }
      finally {
        busy.delete(lock);
        if(trackingId && (measurement.calls || localAction) && db.prepare("SELECT 1 FROM sessions WHERE id=?").get(trackingId))
          recordAction(db,trackingId,kind,input.index,measurement,failed?"request failed":detail,trackedGoal??"");
      }
    } catch (error) {
      json(error instanceof AppError ? error.status : 500, {
        error:
          error instanceof AppError
            ? error.message
            : "OwnIt could not save or complete this request.",
      });
    }
  });
  server.on("close", () => db.close());
  return server;
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const directory = new URL("../.local/stable/", import.meta.url);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const server = buildServer({
    dbPath: process.env.OWNIT_DB || fileURLToPath(new URL("ownit.sqlite", directory)),
    device:localTutor(process.env.OWNIT_LOCAL_ENGINE || fileURLToPath(new URL("../.local/zip-engine",import.meta.url))),
  });
  const port = Number(process.env.PORT || 4328);
  server.on("error", (e) => {
    console.error(
      e.code === "EADDRINUSE"
        ? "Port in use. Set PORT to another local port."
        : "Unable to start OwnIt.",
    );
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () =>
    console.log(
      "OwnIt is running at http://127.0.0.1:" + server.address().port,
    ),
  );
}

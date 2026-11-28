import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { configured } from "../src/agentaus.js";

const read = path => JSON.parse(readFileSync(new URL("../experiments/" + path, import.meta.url), "utf8"));
const observations = read("continuity/observations.json").stages;
const stage = name => observations.find(row => row.stage === name);
const journey = read("continuity/journey.json");
const workshop = read("v11-workshop.json").session;
const release = stage("answer-desk").reading;
const retry = journey.learned.concepts[1].history[0];
const desk = journey.learned;
const task = ({ question, context }) => ({ question, ...(context ? { context } : {}) });
const attempt = (id, row, additional = {}) => ({ id, task: task(row.task), answer: row.answer, ...additional });
const asMessage = (role, content) => ({ role, content });
const setup = asMessage("system", [
  "You are a careful learning partner. Help the learner understand only what they need for their stated responsibility.",
  "Use the supplied material and learner work. Keep source wording, hypothetical changes, help and learner answers distinct.",
  "Identify decisions worth owning or delegating, tell the learner what evidence would be enough for this goal, and avoid repeat work when evidence still applies.",
  "Feel free to keep a compact record in this conversation with stable references to exact quotations, versions, tasks and answers. A new version may invalidate some but not all previous evidence.",
  "Give concise, plain-language feedback. Do not make claims about ability beyond the work shown here.",
].join(" "));

const deskFirst = asMessage("user", JSON.stringify({
  request: "Make a short learning plan, assess my two answers, and record what I can stop studying for now. Attach enough evidence that we can consult it when my desk changes.",
  artifact: { version: "Desk A", text: desk.source }, goal: desk.goal,
  attempts: [
    attempt("release-1", release, { context: "No help before this answer." }),
    attempt("retry-1", retry, { context: "No help before this answer." }),
  ],
}, null, 2));
const deskRevision = asMessage("user", JSON.stringify({
  request: "I am back with the same responsibility. Compare this replacement with Desk A. Reuse any still-valid evidence with its exact source and answer. Tell me the next smallest task and what would let me stop again.",
  artifact: { version: "Desk A revision", text: journey.revised.source }, goal: desk.goal,
}, null, 2));

const { coaching, history } = workshop.concepts[0];
const workshopTurns = [setup, asMessage("user", JSON.stringify({
  artifact: { version: "North Quay workshop brief", text: workshop.source }, goal: workshop.goal,
}, null, 2))];
for (const reply of coaching) {
  workshopTurns.push(asMessage("user", reply.request), asMessage("assistant", [reply.foundation, reply.explanation, reply.example].join("\n\n")));
}
workshopTurns.push(asMessage("user", JSON.stringify({
  request: "Assess my original decision and my changed-room decision. Help me decide when I can stop, which understanding is still open, and what work I can delegate with a check. Keep the two attempts and the teaching history traceable.",
  event: "The teaching above occurred before the original attempt. There was no further help on the changed-room attempt.",
  attempts: [
    attempt("original-room", history[0], { selected: history[0].prediction?.selected }),
    attempt("changed-room", history[1], { selected: history[1].prediction?.selected }),
  ],
}, null, 2)));

assert.ok(configured(), "Configure AGENTAUS_API_KEY before running the comparison.");
const directory = new URL("../.local/chat-control/", import.meta.url);
mkdirSync(directory, { recursive: true });
const recovery = process.argv.includes("--after-stream-default");
const prior = new URL("run.json", directory);
if (recovery) {
  const { requests } = JSON.parse(readFileSync(prior, "utf8"));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].stage, "desk-original");
  assert.equal(requests[0].http, 200);
  assert.equal(requests[0].response, undefined);
}
const output = recovery ? new URL("recovery.json", directory) : prior;
const log = { synthetic: true, requests: [] };
writeFileSync(output, JSON.stringify(log), { flag: "wx" });
const save = () => writeFileSync(output, JSON.stringify(log, null, 2) + "\n");

async function chat(stageName, messages) {
  const request = { stage: stageName, status: "dispatched", messages };
  const key = process.env.AGENTAUS_API_KEY.trim();
  assert.ok(!JSON.stringify(messages).includes(key), "Unexpected credential in input.");
  log.requests.push(request);
  save();
  const start = performance.now();
  try {
    const response = await fetch("https://agentaus.com.au/api/v1/chat/completions", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(100_000),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ messages, stream: false, tools: [], tool_choice: "none", temperature: 0.2, reasoning_effort: "low", max_completion_tokens: 4000 }),
    });
    request.http = response.status;
    if (!response.ok) throw Error("Agentaus returned HTTP " + response.status);
    const raw = await response.text();
    assert.ok(!raw.includes(key), "Unexpected credential in response.");
    let receipt;
    try { receipt = JSON.parse(raw); }
    catch (error) { request.unreadableResponse = raw; throw error; }
    const choice = receipt.choices?.[0];
    request.model = receipt.model;
    request.finish = choice?.finish_reason;
    request.tokens = receipt.usage?.total_tokens;
    request.response = choice?.message?.content;
    assert.ok(typeof request.response === "string" && request.finish === "stop", "Incomplete plain-chat reply");
    request.status = "returned";
    return request.response;
  } finally {
    request.ms = Math.round(performance.now() - start);
    save();
    console.log(stageName, request.status, request.model ?? "", request.tokens ?? "", request.ms + " ms");
  }
}

if (recovery) {
  await chat("desk-with-revision", [setup, deskFirst, deskRevision, asMessage("user",
    "Evaluate Desk A first using only its facts, then handle the revision as a later visit. Show which evidence and remaining work belong to each version.")]);
} else {
  const reply = await chat("desk-original", [setup, deskFirst]);
  await chat("desk-revision", [setup, deskFirst, asMessage("assistant", reply), deskRevision]);
}
await chat("workshop", workshopTurns);

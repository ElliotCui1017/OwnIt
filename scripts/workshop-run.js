// Explicit paid experiment using fictional inputs. Completed stages can be resumed.
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { buildServer } from "../src/server.js";
import { complete, configured } from "../src/agentaus.js";

if (!configured()) throw Error("Set AGENTAUS_API_KEY before running the synthetic workshop.");
const coachingOnly = process.argv.includes("--coaching-only");
const directory = new URL(coachingOnly ? "../.local/workshop-coaching/" : "../.local/workshop-run/", import.meta.url);
mkdirSync(directory, { recursive: true });
const checkpoint = new URL("checkpoint.json", directory);
const dbPath = new URL("session.sqlite", directory);
const report = existsSync(checkpoint) ? JSON.parse(readFileSync(checkpoint, "utf8")) :
  { synthetic: true, provider: "Agentaus", calls: [], completed: [], requestId: crypto.randomUUID() };
const persist = () => writeFileSync(checkpoint, JSON.stringify(report, null, 2));
persist();
const server = buildServer({ dbPath, ask: async (...args) => {
  const start = Date.now();
  return complete(...args, receipt => {
    report.calls.push({ stage: report.activeStage, ...receipt, milliseconds: Date.now() - start });
    persist();
  });
}});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
async function post(path, body) {
  const res = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify(body) });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
try {
  let session = await post("/api/sessions", { exercise: "workshop", requestId: report.requestId });
  const path = "/api/sessions/" + session.id;
  const stages = [
    ["foundation", "", { action: "coach", request: "I do not understand what contribution means. Why does selling more seats not settle the decision?" }],
    ["simplify", "", { action: "coach", request: "I still don't get the cost paid once. Can you show it with two or three things I sell at a stall?" }],
    ["initial", "/answers", { prediction: "print", answer: "Print has twelve buyers while Clay has eight, so I picked the fuller class." }],
    ["transfer", "/answers", { prediction: "print", answer: "With overflow, Print can serve all 18 buyers rather than just 12. It leaves 18 times 8 minus 24, or 120 dollars. Clay still leaves 8 times 14 minus 32, or 80. Print now leaves more." }],
  ];
  const planned = coachingOnly ? stages.slice(0, 2) : stages;
  for (const [i, [stage, suffix, fields]] of planned.entries()) {
    if (report.completed.includes(stage)) continue;
    if (session.revision > i + 1) {
      report.completed.push(stage);
      report.session = session;
      persist();
      continue;
    }
    if (report.calls.some(call => call.stage === stage)) throw Error("A provider receipt exists for this unfinished stage. Inspect the checkpoint before retrying.");
    report.activeStage = stage; persist();
    session = await post(path + suffix, { revision: session.revision, index: 0, ...fields });
    report.completed.push(stage);
    report.session = session;
    persist();
    console.log(stage, "saved", "revision", session.revision);
  }
} finally {
  server.close();
}

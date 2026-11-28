import { mkdir, rename, writeFile } from "node:fs/promises";
import { complete } from "../src/agentaus.js";
import { obj, str } from "../src/contracts.js";
import { assess, promptFor } from "../src/learning.js";
import { buildServer } from "../src/server.js";
import { once } from "node:events";
import { sample } from "../public/sample.js";

const receipts = [];
let candidate;
const ask = async (instructions, data, schema) => {
  candidate = undefined;
  candidate = await complete(instructions, data, schema, (receipt) =>
    receipts.push(receipt),
  );
  return candidate;
};
const dir = new URL("../.local/", import.meta.url);
await mkdir(dir, { recursive: true });
const server = buildServer({ ask });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const name = "live-demo-" + Date.now() + ".json";
const evidence = {
  type: "REAL_API_SYNTHETIC_LEARNER",
  at: new Date().toISOString(),
  receipts,
};
async function checkpoint(phase, fields = {}) {
  Object.assign(evidence, fields, { phase });
  const pending = new URL(name + ".tmp", dir);
  await writeFile(pending, JSON.stringify(evidence, null, 2));
  await rename(pending, new URL(name, dir));
  console.log("Recorded " + phase + " · .local/" + name);
}
async function post(path, body) {
  const response = await fetch(origin + path, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
try {
  let session = await post("/api/sessions", {
    ...sample,
    name: "quote-cache.js (synthetic demo)",
  });
  await checkpoint("map", { session });
  const expiry = session.concepts.findIndex((n) =>
    /now\s*<\s*entry\.expiresAt/.test(n.sourceQuote),
  );
  const index =
    expiry >= 0
      ? expiry
      : Math.max(
          0,
          session.concepts.findIndex((n) => n.importance === "core"),
        );
  const expected = expiry >= 0 ? "misconception" : "unverified";
  const firstAnswer =
    expiry >= 0
      ? "An existing entry is always reused, even at or after its expiry. Looking up the zone is the only condition."
      : "I do not know how to reason about this yet.";
  const path = "/api/sessions/" + session.id + "/answers";
  session = await post(path, {
    index,
    revision: session.revision,
    answer: firstAnswer,
  });
  await checkpoint("initial assessment", { session, index });
  const task = promptFor(session.concepts[index]);
  let recallCheck;
  if (process.argv.includes("--check-recall")) {
    const shadow = structuredClone(session);
    const copiedLesson = shadow.concepts[index].history[0].lesson;
    await assess(shadow, index, copiedLesson, ask);
    const { state, rationale } = shadow.concepts[index].history.at(-1);
    recallCheck = {
      input: "Verbatim previous worked lesson",
      state,
      rationale,
    };
    await checkpoint("recall control", { recallCheck });
  }
  const { answer } = await ask(
    "You are a synthetic learner in an integration test. Independently solve the given task, using the supplied source if relevant. Explain your reasoning and concrete result concisely.",
    { source: sample.source, task },
    obj({ answer: str }),
  );
  await checkpoint("synthetic transfer answer", { transferAnswer: answer });
  session = await post(path, { index, revision: session.revision, answer });
  const outcomes = session.concepts[index].history.map((h) => h.state);
  const passed =
    outcomes[0] === expected &&
    outcomes[1] === "demonstrated" &&
    recallCheck?.state !== "demonstrated";
  await checkpoint("complete", { passed, session });
  console.log(
    JSON.stringify({
      passed,
      outcomes,
      requests: receipts.length,
      report: ".local/" + name,
    }),
  );
  if (!passed) process.exitCode = 1;
} catch (error) {
  await checkpoint("incomplete", {
    passed: false,
    error: error.message,
    lastSyntheticResult: candidate,
  });
  console.error(
    JSON.stringify({
      error: error.message,
      completedRequests: receipts.length,
    }),
  );
  process.exitCode = 1;
} finally {
  await new Promise((resolve) => server.close(resolve));
}

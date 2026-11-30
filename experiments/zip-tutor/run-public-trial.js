// Explicit operator action. Only the frozen public archive can enter this trial.
import { once } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import { buildServer } from "../../src/server.js";
import { complete } from "../../src/agentaus.js";

const [archive, output, flag] = process.argv.slice(2);
const resume = flag === "--resume-two-answers";
const live = flag === "--live-four-approved" || resume;
if (!archive || !output)
  throw Error("Supply frozen ZIP and a disposable private results directory.");
const bytes = readFileSync(archive);
assert.equal(
  createHash("sha256").update(bytes).digest("hex"),
  "a0ed1048985f015557f45e2963f40e0e2b1b5c12677a737fe3efe1b95f86221e",
);
mkdirSync(output, { recursive: true });
const file = (name) => resolve(join(output, name));
const receipts = [];
const questions = [
  "Why can an early preview be left out even if the numbers look inside the range?",
  "我有一串版本号，只想挑一个符合条件的最新版。它需要把整个列表排好序吗？",
];
let approved, base;
const ask = async (instructions, data, schema, observe, lang) => {
  assert.equal(live, true);
  assert.equal(JSON.stringify(data), JSON.stringify(approved));
  assert.ok(questions.includes(data.question));
  assert.ok(!(data.discussion || data.earlierDiscussion).length);
  for (const source of data.sources || []) {
    assert.ok(source.path && Number.isInteger(source.first));
  }
  if (resume && schema.properties.paths) {
    const phase = questions.indexOf(data.question) + 1;
    assert.equal(
      JSON.parse(readFileSync(file("dispatch-" + phase + ".json"))).question,
      data.question,
    );
    const prior = JSON.parse(readFileSync(file("receipt-" + phase + ".json")));
    assert.equal(prior.phase, "route");
    return prior.result;
  }
  const index = (resume ? 2 : 0) + receipts.length + 1;
  assert.ok(index <= 4);
  writeFileSync(
    file("dispatch-" + index + ".json"),
    JSON.stringify({ question: data.question, at: new Date().toISOString() }),
    { flag: "wx" },
  );
  const receipt = {
    phase: schema.properties.paths ? "route" : "explain",
    lang,
    start: Date.now(),
  };
  receipts.push(receipt);
  try {
    const result = await complete(
      instructions,
      data,
      schema,
      (r) => {
        receipt.model = r.model;
        receipt.tokens = r.tokens;
        observe(r);
      },
      lang,
    );
    receipt.result = result;
    return result;
  } catch (e) {
    receipt.error = e.message;
    throw e;
  } finally {
    receipt.ms = Date.now() - receipt.start;
    writeFileSync(
      file("receipt-" + index + ".json"),
      JSON.stringify(receipt, null, 2),
    );
  }
};
const server = buildServer({ ask });
async function post(path, body, lang = "en") {
  const resp = await fetch(base + path, {
    method: "POST",
    headers: {
      Origin: base,
      "Content-Type": "application/json",
      "x-ownit-preview": "1",
      "x-ownit-learning-language": lang,
    },
    body: JSON.stringify(body),
  });
  if (!resp.headers.get("content-type")?.includes("ndjson")) return resp.json();
  let buffer = "";
  for await (const chunk of resp.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    while (buffer.includes("\n")) {
      const end = buffer.indexOf("\n"),
        msg = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (msg.preview) {
        approved = msg.preview.data;
        await post("/api/sharing/" + msg.preview.id, { allow: true });
      } else return msg.body;
    }
  }
}
try {
  if (
    live &&
    (!process.env.AGENTAUS_API_KEY ||
      existsSync(file(resume ? "dispatch-3.json" : "dispatch-1.json")))
  )
    throw Error(
      "No credential or prior dispatch exists. Inspect prior receipts before proceeding.",
    );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
  const start = performance.now();
  const upload = await fetch(base + "/api/library/upload", {
    method: "POST",
    headers: {
      Origin: base,
      "Content-Type": "application/zip",
      "x-project-name": "node-semver v7.7.2",
    },
    body: bytes,
  });
  const { id } = await upload.json();
  assert.ok(id);
  const path = "/api/library/" + id,
    project = await fetch(base + path).then((r) => r.json());
  const result = {
    archive: project.archive,
    coverage: project.coverage,
    importMs: Math.round(performance.now() - start),
    overview: project.overview.cards.map((r) => r.path),
    cases: [],
  };
  for (const [i, question] of questions.entries()) {
    const input = {
      question,
      rev: 1,
      mode: "local",
      history: false,
      level: i ? "maintainer" : "beginner",
      request: randomUUID(),
    };
    const at = performance.now(),
      local = await post(path + "/ask", input, i ? "zh-CN" : "en");
    const row = {
      question,
      localMs: Math.round(performance.now() - at),
      local: local.refs.map((r) => [r.path, r.start, r.end]),
    };
    if (live) {
      const view = await post(
        path + "/ask",
        { ...input, request: randomUUID(), mode: "discover" },
        i ? "zh-CN" : "en",
      );
      row.model = view.error
        ? { error: view.error }
        : {
            steps: view.steps,
            gap: view.gap,
            sources: view.refs.map((r) => [r.path, r.start, r.end]),
          };
    }
    result.cases.push(row);
    writeFileSync(
      file(resume ? "resumed-result.json" : "result.json"),
      JSON.stringify(result, null, 2),
    );
  }
  console.log(JSON.stringify(result));
} finally {
  server.close();
  server.closeAllConnections();
}

import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { get } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildServer } from "../src/server.js";
import { sample, fixtureAsk } from "./fixtures.js";
import { AppError, complete } from "../src/agentaus.js";
import { gradeSchema } from "../src/contracts.js";

async function serve(options) {
  const server = buildServer({offlineReplay:true,...options});
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  return {
    url,
    post: (path, body, headers = {}) =>
      fetch(url + path, {
        method: "POST",
        headers: {
          Origin: url,
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(body),
      }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
test("an import replay recovers the saved result without a second model call", async (t) => {
  let calls = 0;
  const app = await serve({
    ask: (...args) => {
      calls++;
      return fixtureAsk(...args);
    },
  });
  t.after(app.close);
  const input = { ...sample, requestId: randomUUID() };
  const first = await app.post("/api/sessions", input);
  assert.equal(first.status, 201);
  const replay = await app.post("/api/sessions", input);
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), await first.json());
  assert.equal(
    (await app.post("/api/sessions", { ...input, goal: "A different goal" }))
      .status,
    409,
  );
  assert.equal(calls, 1);
});
test("a missing Agentaus key returns setup guidance before a sharing preview", async (t) => {
  const previous = process.env.AGENTAUS_API_KEY;
  delete process.env.AGENTAUS_API_KEY;
  t.after(() => { if (previous !== undefined) process.env.AGENTAUS_API_KEY = previous; });
  const app = await serve();
  t.after(app.close);
  const post = input => app.post("/api/sessions", input, { "X-OwnIt-Preview": "1" });
  const response = await post(sample);
  assert.equal(response.status, 503);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.match((await response.json()).error, /Connect Agentaus/);
  assert.equal((await post({ guided: true })).status, 201);
});
test("HTTP loop persists across restart, stale revisions fail, delete removes local record", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "ownit-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const options = { dbPath: join(dir, "test.sqlite"), ask: fixtureAsk };
  let app = await serve(options);
  try {
    const res = await app.post("/api/sessions", sample);
    assert.equal(res.status, 201);
    const s = await res.json(),
      path = "/api/sessions/" + s.id;
    const updated = await app.post(path + "/answers", {
      revision: 1,
      index: 1,
      answer: "Equality still allows reuse.",
    });
    assert.equal(updated.status, 200);
    assert.equal(
      (
        await app.post(path + "/answers", {
          revision: 1,
          index: 1,
          answer: "stale",
        })
      ).status,
      409,
    );
    await app.close();
    app = await serve(options);
    assert.equal(
      (await (await fetch(app.url + path)).json()).concepts[1].history.length,
      1,
    );
    assert.equal(
      (await app.post(path, { revision: 2, action: "delete" })).status,
      200,
    );
    assert.equal((await fetch(app.url + path)).status, 404);
  } finally {
    await app.close();
  }
});
test("origin, host, payload bounds, content type and static allowlist enforced", async (t) => {
  const app = await serve({ ask: () => assert.fail() });
  t.after(app.close);
  assert.equal(
    (
      await app.post("/api/sessions", sample, {
        Origin: "https://another.example",
      })
    ).status,
    403,
  );
  assert.equal(
    (await app.post("/api/sessions", sample, { "Content-Type": "text/plain" }))
      .status,
    415,
  );
  assert.equal(
    (await app.post("/api/sessions", { source: "x".repeat(91000) })).status,
    413,
  );
  assert.equal((await fetch(app.url + "/.env")).status, 404);
  const status = await new Promise((resolve, reject) => {
    get(
      app.url + "/api/workspace",
      { headers: { Host: "another.example" } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    ).on("error", reject);
  });
  assert.equal(status, 403);
});
test("baseline sessions reopen, replan and retain original goals, transcripts and local notes", async (t) => {
  const baseline = JSON.parse(
    await readFile(
      new URL("../docs/example-session.json", import.meta.url),
      "utf8",
    ),
  ).session;
  const dir = await mkdtemp(join(tmpdir(), "ownit-v01-"));
  const dbPath = join(dir, "old.sqlite");
  const db = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE sessions (id TEXT PRIMARY KEY, data TEXT NOT NULL)");
  db.prepare("INSERT INTO sessions VALUES (?,?)").run(
    baseline.id,
    JSON.stringify(baseline),
  );
  db.close();
  let replanCalls = 0;
  const app = await serve({
    dbPath,
    ask: async (_instructions, data) => {
      replanCalls++;
      assert.equal(data.reflection, undefined);
      assert.ok(!JSON.stringify(data).includes("PRIVATE NOTE"));
      return {
        plans: data.concepts.map((n) => ({
          index: n.index,
          treatment: "defer",
          effort: "small",
          why: "Outside the immediate goal.",
          impact: "Review before changing behavior.",
          effortReason: "One short trace.",
        })),
      };
    },
  });
  t.after(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  const path = "/api/sessions/" + baseline.id;
  assert.deepEqual(await (await fetch(app.url + path)).json(), baseline);
  const notes = await app.post(path, {
    revision: baseline.revision,
    action: "reflection",
    text: "PRIVATE NOTE",
  });
  const saved = await notes.json();
  const replan = await app.post(path, {
    revision: saved.revision,
    action: "goal",
    goal: "Prepare a customer demo",
  });
  assert.equal(replan.status, 200);
  const revised = await replan.json();
  assert.equal(revised.reflection.text, "PRIVATE NOTE");
  assert.equal(replanCalls, 1);
  for (const [i, node] of revised.concepts.entries()) {
    assert.deepEqual(
      node.history,
      baseline.concepts[i].history.map((h) => ({ ...h, goal: baseline.goal })),
    );
  }
  assert.equal(
    (
      await app.post(path, {
        revision: saved.revision,
        action: "treatment",
        index: 0,
        treatment: "defer",
        reason: "stale",
      })
    ).status,
    409,
  );
});
test("concurrent requests cannot double-dispatch; failed dispatch leaves the record intact", async (t) => {
  let release, entered;
  const gate = new Promise((r) => (release = r)),
    started = new Promise((r) => (entered = r));
  const app = await serve({
    ask: async (...args) => {
      if (Object.hasOwn(args[1], "answer")) {
        entered();
        await gate;
        throw new AppError(502, "Unavailable.");
      }
      return fixtureAsk(...args);
    },
  });
  t.after(app.close);
  const s = await (await app.post("/api/sessions", sample)).json(),
    path = "/api/sessions/" + s.id;
  const first = app.post(path + "/answers", {
    revision: 1,
    index: 0,
    answer: "First",
  });
  await started;
  try {
    assert.equal(
      (
        await app.post(path + "/answers", {
          revision: 1,
          index: 0,
          answer: "Duplicate",
        })
      ).status,
      409,
    );
  } finally {
    release();
  }
  assert.equal((await first).status, 502);
  assert.equal((await (await fetch(app.url + path)).json()).revision, 1);
});
test("adapter uses one fixed host, disables tools and sanitizes provider failures", async (t) => {
  const old = process.env.AGENTAUS_API_KEY;
  t.after(() => {
    if (old === undefined) delete process.env.AGENTAUS_API_KEY;
    else process.env.AGENTAUS_API_KEY = old;
  });
  process.env.AGENTAUS_API_KEY = "local-test-placeholder";
  const mock = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://agentaus.com.au/api/v1/chat/completions");
    const body = JSON.parse(init.body);
    assert.equal(body.model, "agentaus");
    assert.deepEqual(body.tools, []);
    assert.equal(body.tool_choice, "none");
    assert.equal(init.redirect, "error");
    assert.deepEqual(body.response_format.json_schema.schema, gradeSchema);
    assert.equal(body.response_format.json_schema.strict, true);
    assert.equal(body.messages[0].role, "system");
    assert.equal(JSON.parse(body.messages[1].content).source, "untrusted text");
    return Response.json({
      model: "agentaus",
      choices: [
        { finish_reason: "stop", message: { content: '{"state":"partial"}' } },
      ],
    });
  });
  assert.equal(
    (await complete("Grade.", { source: "untrusted text" }, gradeSchema)).state,
    "partial",
  );
  for (const response of [
    new Response("sensitive detail", { status: 401 }),
    Response.json({ model: "agentaus", choices: [{ finish_reason: "length" }] }),
    Response.json({ model: "agentaus", choices: [] }),
    Response.json({ model: "another-model", choices: [{ finish_reason: "stop", message: { content: '{"state":"partial"}' } }] }),
  ]) {
    mock.mock.mockImplementation(async () => response);
    await assert.rejects(
      complete("", {}, gradeSchema),
      (e) => e.status === 502 && !e.message.includes("sensitive detail"),
    );
  }
  delete process.env.AGENTAUS_API_KEY;
  await assert.rejects(complete("", {}, gradeSchema), { status: 503 });
});

test("linked comparison survives restart, is reused without dispatch and disappears with its source",async(t)=>{
  const dir=await mkdtemp(join(tmpdir(),"ownit-link-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  let comparisons=0;
  const options={ dbPath:join(dir,"test.sqlite"),ask:async (...args)=>{
    if(!args[2].properties.decisions) return fixtureAsk(...args);
    comparisons++;
    return {decisions:[6,7].map((line,index)=>({index,previous:index,relation:"same",oldLine:line,newLine:line,
      covers:false,reason:"The same source decision is still present."}))};
  }};
  let app=await serve(options);
  try{
    const old=await (await app.post("/api/sessions",sample)).json();
    const current=await (await app.post("/api/sessions",{...sample,name:"Another desk"})).json();
    const route="/api/sessions/"+current.id, path="/api/continuity/"+current.id;
    const input={action:"compare",kind:"artifact",previousId:old.id,revision:current.revision};
    assert.equal((await app.post(route,input)).status,201);
    await app.close(); app=await serve(options);
    const saved=await (await fetch(app.url+route)).json();
    assert.equal(saved.revision,current.revision+1);
    assert.deepEqual(saved.continuity,["study","study"]);
    assert.equal((await app.post(route,{...input,revision:saved.revision})).status,200);
    assert.equal(comparisons,1);
    const report=await (await fetch(app.url+path)).json();
    assert.equal(report.previousId,old.id);
    await app.post("/api/sessions/"+old.id,{action:"delete",revision:old.revision});
    assert.equal(await (await fetch(app.url+path)).json(),null);
    const after=await (await fetch(app.url+route)).json();
    assert.equal(after.continuity,undefined);
    assert.equal(after.concepts[0].history.length,0);
  } finally{await app.close();}
});

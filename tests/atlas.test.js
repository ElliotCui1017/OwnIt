import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { analyzeArchive } from "../src/atlas-import.js";
import { atlasStore } from "../src/atlas-store.js";
import { tutorTurn } from "../src/atlas-tutor.js";
import { compare, interpret } from "../src/continuity.js";

const zip = (files) =>
  execFileSync(
    process.platform === "win32" ? "python" : "python3",
    [
      "-I",
      "-S",
      "-c",
      "import io,sys,zipfile,json; b=io.BytesIO(); z=zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED); [z.writestr('work/'+k,v) for k,v in json.load(sys.stdin).items()]; z.close(); sys.stdout.buffer.write(b.getvalue())",
    ],
    { input: JSON.stringify(files) },
  );
const files = {
  "README.md":
    "# Dispatch\nA clerk assigns a delivery to the next available desk.",
  "package.json": '{"main":"queue.ts"}',
  "queue.ts":
    'import { eligible } from "./rule";\nexport function assign(n: number) {\n  if (eligible(n)) return "desk";\n  return "wait";\n}',
  "rule.ts": "export function eligible(n: number) {\n  return n > 2;\n}",
  "tests/rule.ts":
    'import { eligible } from "../rule";\nassert.equal(eligible(2),false);',
  "helper.py":
    "from .rule import check\ndef choose(n):\n    if n:\n        return True\n",
  ".env": "LOCAL_ONLY=yes",
  "node_modules/unused/README.md": "ignored",
};
test("archive import, cross-file study, revision-scoped notes and grounded tutor", async () => {
  const data = await analyzeArchive(zip(files));
  const db = new DatabaseSync(":memory:"),
    store = atlasStore(db);
  try {
    const id = store.importVersion(null, "Dispatch", data, 0);
    const coverage = store.version(id, 1).coverage;
    assert.equal(coverage.members, 8);
    assert.equal(store.scope(id, 1, 0).length, 8);
    assert.equal(store.importVersion(id, "Dispatch", data, 1), id);
    assert.equal(store.project(id).current, 1);
    assert.equal(coverage.included, 6);
    assert.equal(coverage.parsed, 4);
    assert.ok(coverage.edges >= 3);
    assert.equal(
      store.links(id, 1, "queue.ts").some((e) => e.dst === "rule.ts"),
      true,
    );
    const q = {
      question: "How does an eligible delivery get assigned?",
      level: "beginner",
    };
    const reading = await tutorTurn(store, id, 1, q, () => assert.fail(), "en");
    assert.ok(reading.refs.some((r) => r.path === "rule.ts"));
    assert.ok(reading.refs.some((r) => r.path === "queue.ts"));
    const t = store.saveTurn(id, 1, "example", reading);
    const exercise = store.practice(id, 1, t.id);
    assert.ok(exercise);
    assert.equal(exercise.expected, undefined);
    assert.equal(store.practice(id, 1, t.id, "false").matches, true);
    assert.equal(store.versionTurns(id, 1)[0].prediction.answer, "false");
    store.note(id, 1, t.id, "A personal observation.");
    const known = Object.fromEntries(
      store.members(id, 1).map((f) => [f.path, f.hash]),
    );
    const next = await analyzeArchive(
      zip({ ...files, "guide.md": "# Return visit" }),
      known,
    );
    assert.equal(next.files.filter((f) => f.text !== undefined).length, 1);
    store.importVersion(id, "ignored", next, 1);
    assert.equal(
      store.notes(id, 2)[0].anchors.every((a) => a.applies),
      true,
    );
    const modified = await analyzeArchive(
      zip({ ...files, "rule.ts": "export const eligible = () => false;" }),
      known,
    );
    store.importVersion(id, "ignored", modified, 2);
    assert.equal(
      store.notes(id, 3)[0].anchors.some((a) => !a.applies),
      true,
    );
    assert.equal(store.passage(id, 1, "rule.ts").text, files["rule.ts"]);
    await assert.rejects(
      tutorTurn(
        store,
        id,
        3,
        { ...q, mode: "explain" },
        async () => ({
          status: "answer",
          steps: [{ explanation: "Example", source: 999 }],
          gap: "",
          next: "",
        }),
        "en",
      ),
      { status: 502 },
    );
    const reply = await tutorTurn(
      store,
      id,
      3,
      { ...q, mode: "explain", omit: ["rule.ts"], history: false },
      async (_i, d) => {
        assert.deepEqual(d.earlierDiscussion, []);
        assert.ok(!d.excerpts.some((r) => r.path === "rule.ts"));
        return {
          status: "answer",
          steps: [
            {
              explanation: "Example",
              source: 1,
            },
          ],
          gap: "",
          next: "",
        };
      },
      "en",
    );
    assert.ok(reply.steps[0].quote);
    assert.equal(store.project(id).current, 3);
    assert.throws(() => store.importVersion(id, "old", data, 1), {
      status: 409,
    });
  } finally {
    db.close();
  }
});
test("a transfer at the required depth carries in identical source, with its original answer", async () => {
  const line = "Two people must sign.";
  const node = {
    title: "Signature",
    sourceLine: 1,
    sourceQuote: line,
    requires: [],
    plan: { target: "adapt" },
    history: [],
  };
  const old = {
    id: "a",
    name: "Desk",
    source: line,
    goal: "Maintain",
    concepts: [structuredClone(node)],
  };
  const current = { ...old, id: "b", concepts: [structuredClone(node)] };
  old.concepts[0].history.push({
    goal: "Maintain",
    coached: false,
    signal: "reasoned",
    state: "demonstrated",
    basisSource: "Artifact",
    basisQuote: line,
    task: {
      kind: "Transfer",
      key: "new-case",
      question: "Who can sign?",
      context: "",
    },
    answer: "Two distinct people.",
  });
  const report = await compare(old, current, "version", async () => ({
    decisions: [
      {
        index: 0,
        previous: 0,
        relation: "same",
        oldLine: 1,
        newLine: 1,
        covers: true,
        reason: "Same signature requirement.",
      },
    ],
  }));
  assert.equal(interpret(report, old, current).decisions[0].action, "carry");
  old.concepts[0].history[0].dispute = { reason: "Review" };
  assert.notEqual(interpret(report, old, current).decisions[0].action, "carry");
});
test("unreadable archives stop before storing project content", async () => {
  await assert.rejects(analyzeArchive(Buffer.from("Incomplete archive.")), {
    status: 422,
  });
});

import { readFile, mkdir, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { complete } from "../src/agentaus.js";
import { replan } from "../src/planning.js";
import { sample } from "../public/sample.js";

const root = new URL("../", import.meta.url);
const { session: s } = JSON.parse(
  await readFile(new URL("docs/example-v02.json", root), "utf8"),
);
if (s.source !== sample.source || s.goal !== sample.goal)
  throw Error("Expected the bundled public synthetic case.");
const before = structuredClone(s);
const goal =
  "Present what customers experience when requesting a shipping quote. A separate engineer maintains storage and failures; I can verify visible prices with a repeatable customer-facing check.";
const start = performance.now();
let receipt;
await replan(s, goal, (instructions, data, schema) =>
  complete(instructions, data, schema, (r) => (receipt = r)),
);
const result = {
  type: "REAL_API_SYNTHETIC_GOALS",
  at: new Date().toISOString(),
  elapsedMs: Math.round(performance.now() - start),
  receipt,
  original: before.goal,
  updated: goal,
  evidencePreserved: isDeepStrictEqual(
    before.concepts.map((n) => n.history),
    s.concepts.map((n) => n.history),
  ),
  concepts: s.concepts.map((n, i) => ({
    title: n.title,
    previous: before.concepts[i].plan.treatment,
    updated: n.plan,
  })),
};
const dir = new URL(".local/", root);
await mkdir(dir, { recursive: true });
const name = "goal-comparison-" + Date.now() + ".json";
await writeFile(new URL(name, dir), JSON.stringify(result, null, 2) + "\n");
console.log(
  name,
  result.evidencePreserved ? "Evidence history retained" : "Evidence mismatch",
);
if (!result.evidencePreserved) process.exitCode = 1;

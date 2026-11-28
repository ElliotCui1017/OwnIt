import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { complete } from "../src/agentaus.js";
import { analyze, assess } from "../src/learning.js";
import { exercises, predictionTask } from "../src/exercises.js";

const loadCases = async (file) => (await readFile(new URL("../experiments/" + file, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const firstCases = JSON.parse(await loadCases("v1-evidence.json"));
const currentSelf = JSON.parse(await loadCases("v1-self-recovery.json"));
const cases = [...firstCases.filter((item) => item.exercise !== "ownit"), ...currentSelf];
const selected = process.argv.slice(2);
if (selected.some((id) => !cases.some((item) => item.id === id))) throw Error("Unknown case ID.");
const folder = new URL("../.local/", import.meta.url);
await mkdir(folder, { recursive: true });
const output = new URL("eval-v1-" + Date.now() + ".json", folder);
const report = {
  type: "REAL_AGENTAUS_SYNTHETIC_CASES",
  started: new Date().toISOString(),
  casesSha256: createHash("sha256").update(JSON.stringify(cases)).digest("hex"),
  rows: [],
};

for (const item of cases.filter(({ id }) => selected.length === 0 || selected.includes(id))) {
  const { artifact, map } = exercises[item.exercise];
  const session = await analyze(artifact, () => map);
  session.exercise = item.exercise;
  const concept = session.concepts[item.concept];
  const scenario = predictionTask(item.exercise, item.concept, item.step);
  concept.nextTask = scenario.task;
  if (item.step > 0) {
    concept.history.push({
      state: "supported",
      signal: "reasoned",
      task: predictionTask(item.exercise, item.concept, 0).task,
      lesson: item.exercise === "cache"
        ? "A strictly earlier time keeps the cached quote valid."
        : "A user dispute sets aside that record while keeping the original judgment available.",
    });
  }
  const row = { id: item.id, expected: item.expected, expectedOutcome: item.expectedOutcome, task: scenario.task, receipts: [], outputs: [] };
  const start = performance.now();
  try {
    await assess(session, item.concept, item.answer, async (instructions, data, schema) => {
      const result = await complete(instructions, data, schema, (receipt) => row.receipts.push(receipt));
      row.outputs.push(result);
      return result;
    }, item.prediction);
    row.record = concept.history.at(-1);
    row.observed = row.record.signal === "prediction_mismatch" ? row.record.signal : row.record.state;
    row.observedOutcome = row.record.predictionCheck?.status;
  } catch (error) {
    row.error = error.message;
  }
  row.elapsedMs = Math.round(performance.now() - start);
  report.rows.push(row);
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
  console.log(row.id, row.observed ?? row.error, row.observedOutcome ?? "", row.elapsedMs + "ms");
}
console.log(output.pathname);
if (report.rows.some((row) => row.observed !== row.expected || row.observedOutcome !== row.expectedOutcome))
  process.exitCode = 1;

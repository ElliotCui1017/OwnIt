import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { complete } from "../src/agentaus.js";
import { assess } from "../src/learning.js";

const split = process.argv[2];
if (
  ![
    "development",
    "holdout",
    "confirmation",
    "transfer-pair",
    "v03-risk",
    "rc-risk",
  ].includes(split)
)
  throw Error("Choose an evaluation split.");
const root = new URL("../", import.meta.url);
const independentFile = ["confirmation", "transfer-pair", "v03-risk", "rc-risk"].includes(
  split,
);
const filename = independentFile ? split + ".json" : "cases.json";
const casesText = (
  await readFile(new URL("experiments/" + filename, root), "utf8")
).replaceAll("\r\n", "\n");
const allCases = independentFile
  ? JSON.parse(casesText)
  : JSON.parse(casesText)[split];
const selectedIds = process.argv.slice(3);
if (selectedIds.some((id) => !allCases.some((c) => c.id === id)))
  throw Error("Unknown case ID.");
const cases = selectedIds.length
  ? allCases.filter((c) => selectedIds.includes(c.id))
  : allCases;
const hash = (text) => createHash("sha256").update(text).digest("hex");
const implementation = await Promise.all(
  ["contracts", "learning", "review", "agentaus"].map((name) =>
    readFile(new URL("src/" + name + ".js", root), "utf8"),
  ),
);
const report = {
  split,
  selectedIds,
  started: new Date().toISOString(),
  casesHash: hash(casesText),
  assessorHash: hash(implementation.join("\n").replaceAll("\r\n", "\n")),
  rows: [],
};
await mkdir(new URL(".local/", root), { recursive: true });
const file = new URL(".local/eval-" + split + "-" + Date.now() + ".json", root);
for (const c of cases) {
  const concept = {
    title: "Behavior of the supplied function",
    sourceQuote: c.anchorLine ? c.source.split("\n")[c.anchorLine - 1] : c.source,
    taskType: "Explain",
    question: c.question,
    history: [],
  };
  if (c.lesson)
    concept.history.push({
      state: "partial",
      task: { context: "", question: "Explain the original rule." },
      lesson: c.lesson,
      transferQuestion: c.question,
      transferContext: c.context,
    });
  const s = {
    source: c.source,
    goal: "Maintain this code safely",
    concepts: [concept],
    revision: 1,
  };
  const row = { id: c.id, expected: c.expected, receipts: [] };
  const start = performance.now();
  try {
    await assess(s, 0, c.answer, async (instructions, data, schema) => {
      const output = await complete(instructions, data, schema, (r) => row.receipts.push(r));
      // Only this public fixture runner captures the full synthetic provider output.
      (row.outputs ??= []).push(output);
      return output;
    });
    const h = concept.history.at(-1);
    Object.assign(row, {
      observed:
        ["rc-risk", "v03-risk"].includes(split)
          ? h.signal === "unscorable"
            ? "withheld"
            : h.state === "supported"
              ? "supported"
              : h.state === "demonstrated"
                ? "verified"
                : "no-credit"
          : h.signal,
      firstRationale: h.firstRationale,
      firstSignal: h.firstSignal,
      signal: h.signal,
      review: h.review,
      state: h.state,
      answerability: h.answerability,
      basis: h.basis,
      basisLine: h.basisLine,
      basisQuote: h.basisQuote,
      quote: h.quote,
      rationale: h.rationale,
    });
  } catch (e) {
    row.error = e.message;
  }
  row.elapsedMs = Math.round(performance.now() - start);
  report.rows.push(row);
  await writeFile(file, JSON.stringify(report, null, 2) + "\n");
  console.log(c.id, row.observed || row.error, row.elapsedMs + "ms");
}
console.log(file.pathname);
if (report.rows.some((r) => r.observed !== r.expected || (r.id === "select-the-line" && r.basisLine !== 3))) process.exitCode = 1;

import { readFileSync } from "node:fs";
import { currentState } from "../public/priority.js";
import { pilot, workshopTask } from "./pilot-case.js";
import { sample } from "../public/sample.js";
import { sampleMap } from "./sample-map.js";

function excerpt(file, start, end) {
  const source = readFileSync(new URL(file, import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  if (from < 0 || to < 0) throw Error("A guided exercise source marker changed.");
  return source.slice(from, to).trimEnd();
}

const selfSource = [
  "// public/priority.js",
  excerpt("../public/priority.js", "export function assessedState", "export const treatmentLabels"),
  "\n// src/learning.js · local decision after Agentaus returns",
  excerpt("./learning.js", "  const taskFailed =", "  concept.history.push"),
  "\n// src/server.js · save a validated revision",
  excerpt("./server.js", "        const written = db", "      } catch"),
].join("\n");
const selfArtifact = {
  name: "OwnIt · evidence and saved decisions",
  goal: "Explain OwnIt's assessment decisions and safely maintain the evidence trail",
  source: selfSource,
};
const selfMap = {
  summary: "Trace how a local decision uses model feedback, learner disputes and saved evidence.",
  concepts: [
    {
      title: "Which evidence is in force?",
      anchor: "n.history.findLast(",
      treatment: "essential",
      why: "The plan needs a defensible basis after a learner challenges a judgment.",
      impact: "Using the wrong record can send someone back to the wrong lesson.",
      effortReason: "Trace two saved records and one filter.",
      question: "A decision has an older supported explanation and a newer supported transfer that the learner has set aside. Which record should the plan use? Explain why.",
    },
    {
      title: "When model judgments disagree",
      anchor: "const disputed =",
      treatment: "essential",
      why: "A maintainer needs to explain how model output becomes evidence.",
      impact: "A grade can look authoritative even when two readings disagree.",
      effortReason: "Follow the selected signal into the recorded state.",
      question: "The first assessment says reasoned. The new task is sound, but the other Agentaus reading calls the evidence insufficient. What signal is saved and what evidence should drive the plan?",
    },
    {
      title: "Saving a challenged decision",
      anchor: "UPDATE sessions SET",
      treatment: "learn",
      why: "A revision check matters when two tabs work on the same session.",
      impact: "A stale write could erase a newer answer or a learner's dispute.",
      effortReason: "Trace the WHERE clause and row count.",
      question: "The saved revision is 8 and the proposed update still uses revision 7. What happens to the SQLite row, and why?",
    },
  ].map(({ anchor, ...decision }) => ({
    ...decision,
    sourceLine: selfSource.split("\n").findIndex((line) => line.includes(anchor)) + 1,
    importance: decision.treatment === "essential" ? "core" : "supporting",
    effort: "small",
    requires: [],
    taskType: "Predict",
  })),
};

function choice(value, label) {
  return { value, label };
}
const quoteChoices = [choice("reuse", "Reuse the cached quote"), choice("fetch", "Call fetchQuote")];
const recordChoices = [choice("earlier", "Use the earlier explanation"), choice("latest", "Use the newer transfer")];

const cacheTransfer = {
  context: "In the same cache, replace now < entry.expiresAt with now <= entry.expiresAt. The cached quote for zone A still expires at 150 and the request still arrives at now = 150.",
  question: "What does the reader do at that instant? Explain which comparison decides.",
};
const selfTransfer = {
  context: "The newer transfer has signal reasoned. The learner had set it aside while checking the source, then used Count this record again. That removes its dispute. The same older supported explanation is still in history.",
  question: "Which record drives the plan after that action? Explain why searching the history now leads to that record.",
};

export const exercises = {
  workshop: pilot,
  cache: { artifact: sample, map: sampleMap },
  ownit: { artifact: selfArtifact, map: selfMap },
};

// These are repository-authored scenarios. User text and model output never define the computation.
export function predictionTask(exercise, index, step) {
  if (!Object.hasOwn(exercises, exercise) || index !== 0 || (step !== 0 && step !== 1))
    return null;
  if (exercise === "workshop") return workshopTask(step);
  const { map } = exercises[exercise];
  const initial = { context: "", question: map.concepts[index].question };
  if (exercise === "cache") {
    const now = 150;
    const expiresAt = 150;
    const fresh = step === 0 ? now < expiresAt : now <= expiresAt;
    return {
      task: {
        ...(step === 0 ? initial : cacheTransfer),
        kind: step === 0 ? "Predict" : "Transfer",
        predictionOptions: quoteChoices,
      },
      change: "Replace the strict expiry comparison with an inclusive comparison.",
      expected: fresh ? "reuse" : "fetch",
      witness: step === 0 ? "150 < 150 is false." : "150 <= 150 is true.",
    };
  }
  const first = { state: "supported", signal: "reasoned", task: { kind: "Predict" } };
  const last = step === 0
    ? { state: "demonstrated", signal: "reasoned", dispute: true, task: { kind: "Transfer" } }
    : { state: "demonstrated", signal: "reasoned", task: { kind: "Transfer" } };
  return {
    task: {
      ...(step === 0 ? initial : selfTransfer),
      kind: step === 0 ? "Predict" : "Transfer",
      predictionOptions: recordChoices,
    },
    change: "Restore a set-aside transfer so it can drive the plan again.",
    expected: currentState({ history: [first, last] }) === first.state ? "earlier" : "latest",
    witness: step === 0
      ? "The newer record has a dispute. The filter skips it."
      : "The newer record has no dispute and its signal passes the filter. The backward search reaches it first.",
  };
}

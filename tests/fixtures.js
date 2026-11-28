import { sample } from "../public/sample.js";

export { sample };
export function mapFixture() {
  return {
    summary: "Cache one shipping quote per zone until its deadline.",
    concepts: [
      {
        title: "Per-zone lookup",
        treatment: "learn",
        impact: "A key collision could mix two zones.",
        effort: "small",
        effortReason: "Trace two map reads.",
        sourceLine: 6,
        importance: "supporting",
        why: "A change must keep zones separate.",
        requires: [],
        taskType: "Explain",
        question: "Why is the zone the key when storing a quote?",
      },
      {
        title: "Expiry boundary",
        treatment: "essential",
        impact: "An expired quote can be reused.",
        effort: "small",
        effortReason: "Trace the instant at expiry.",
        sourceLine: 7,
        importance: "core",
        why: "Maintenance must preserve the exact refresh instant.",
        requires: [0],
        taskType: "Predict",
        question:
          "An entry expires at 10. At 10, is its price reused? Explain why.",
      },
    ],
  };
}
export function gradeFixture(answer) {
  return {
    signal: "conflicting",
    reference: "source",
    sourceLine: 7,
    answerability: "determinate",
    basis: "Evaluate the strict comparison at equality.",
    change: "Move the decision to access at the closing boundary.",
    quote: answer,
    rationale:
      "The answer treats equality as fresh, while the strict comparison triggers a refresh.",
    lesson:
      "For a deadline of 8, 7 < 8 is true and 8 < 8 is false. The latter takes the refresh branch.",
    transferContext:
      "A locker accepts a pass only while minute < cutoff. Its cutoff is 30.",
    transferQuestion:
      "Can a holder enter at minute 30, and which comparison settles it?",
  };
}
export async function fixtureAsk(_instructions, data, schema) {
  if (schema?.properties?.quality)
    return {
      quality: "sound",
      evidence: data.task.context || data.answerSegments.some(s=>s.text.includes("strict comparison")) ? "supports" : "contradicts",
      sourceLine: data.task.context ? 0 : 7,
      basis: "Trace the stated comparison using the operands in this task.",
      answerSpan: 1,
    };
  if (data.concepts)
    return {
      plans: mapFixture().concepts.map((n, index) => ({
        ...n,
        index,
        treatment: index === 0 ? "delegate" : "essential",
        why: "This goal prioritizes closure behavior.",
        impact:
          index === 0
            ? "Compare per-zone output with a known quote."
            : n.impact,
      })),
    };
  if (!Object.hasOwn(data, "answer")) return mapFixture();
  if (data.task.kind !== "Transfer") return gradeFixture(data.answer);
  return {
    ...gradeFixture(data.answer),
    signal: "reasoned",
    reference: "situation",
    sourceLine: 0,
    rationale: "The answer applies strict inequality to the new boundary.",
    lesson: "A later cutoff changes the result for the same arrival.",
    transferContext:
      "Access uses a deadline of 18 and the condition now <= deadline.",
    transferQuestion:
      "Compare an arrival at 18 to one at 19. Explain the decisions.",
  };
}

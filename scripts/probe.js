import { complete } from "../src/agentaus.js";
import {
  gradeSchema,
  gradeInstructions,
  signalState,
} from "../src/contracts.js";

// Historical V0.1 probe and labels. The package probe command uses the current rubric.
const cases = [
  [
    "misconception",
    "At time 10 it is still usable because equality counts as fresh.",
  ],
  [
    "demonstrated",
    "It is expired at time 10 because the strict comparison excludes equality.",
  ],
  ["partial", "It is expired."],
  ["unverified", "I do not know."],
];
try {
  for (const [expected, answer] of cases) {
    const grade = await complete(
      gradeInstructions,
      {
        artifact: "function fresh(now, expires) { return now < expires; }",
        concept: "Strict expiration boundary",
        question:
          "An entry expires at time 10. Is it usable at time 10? Explain using the comparison.",
        answer,
      },
      gradeSchema,
      (receipt) => console.log(JSON.stringify(receipt)),
    );
    const ok =
      signalState[grade.signal] === expected &&
      Boolean(grade.quote) &&
      answer.includes(grade.quote);
    console.log(
      JSON.stringify({
        expected,
        observed: signalState[grade.signal],
        quote: grade.quote,
        pass: ok,
      }),
    );
    if (!ok) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

import { AppError } from "./agentaus.js";
import { materialBasis } from "./materials.js";
import { array, enumeration, obj, str } from "./contracts.js";

const quality = [
  "sound",
  "missing_context",
  "faulty_premise",
  "leaks_answer",
  "same_reasoning",
];
const evidence = ["supports", "insufficient", "contradicts"];
const schema = obj({
  quality: enumeration(...quality),
  evidence: enumeration(...evidence),
  sourceLine: { type: "integer" },
  basis: str,
  answerSpan: { type: "integer" },
});
const instructions = (application,sourceCheck) => `Audit the current task and answer from scratch. No earlier verdict is supplied. First solve the task using the actual source and explicit assumptions. Flag missing external facts or a false premise. If the task includes its concrete conclusion and mechanism, mark leaks_answer. A general rule needed to solve it is appropriate. On transfer, compare with the original question as well as the prior task and lesson. Flag a return to an already tested decision. For Independent, reuse of the controlling rule is expected, but the case and reasoning must remain unsolved in the prior teaching. For a newly generated task, check previous tasks and teaching for materially equivalent solved examples. Only withhold because of prior teaching if it solves this scenario or supplies a ready-to-copy conclusion and reason. Judge task quality independently of mistakes in the answer. ${sourceCheck ? "Distinguish applying the original rule to fresh inputs from reproducing an earlier worked example." : application ? "In cross-artifact application, reuse of the principle is intended. Flag same_reasoning when the earlier solved trace answers both cases without reasoning about the new inputs, boundaries or conditions." : "Choose same_reasoning if applying the old mechanism can still satisfy the new task, including when both give the same requested output AND the question does not elicit differing reasoning; also flag a change that only renames values without testing a new decision. If the input has the same output under both mechanisms but requires tracing a material change, judge that trace on its merits."}
Only choose supports if the response supplies the requested result and valid causal reasoning about the actual task. When prediction is provided, it is the learner's selected result. Read it together with the explanation and do not require the learner to repeat it. Credit everyday expressions of concrete reasoning, when they unambiguously apply the controlling rule to the stated facts. Use ordinary wording or an alternate valid account on its merits without requiring formal operator names. Infer no missing steps, credit valid alternative reasoning and short explanations. An old-rule explanation with a coincidentally correct result is insufficient. Give basis as a short independent derivation or reason to withhold the task. Use sourceLine from the numbered source for the line central to that derivation, or 0 when the derivation relies on the actual changed situation. When quality is sound and evidence is supports, answerSpan must identify a real reasoning segment, numbered from 1. Use 0 when the task itself is defective or the answer is unsupported. Return just the result fields.`;

export async function reviewEvidence(source, task, answer, previous, ask, firstQuestion, prediction, priorExposure, grounding) {
  const lines = source.split("\n");
  const spans = answer
    .split(/(?<=[.!?])\s+|\n/)
    .filter((segment) => segment.trim());
  const raw = await ask(
    instructions(task.application,task.mode) + (task.mode==="prepared" ? " The hypothetical inputs are supplied in task.context. Preserve the original rules. For two cases require both outcomes and reasoning about the decisive difference. The learner need not invent any inputs." : "") + (grounding?.decisionBasis?" Check the cited rule and facts against the numbered source; modelInterpretation can be wrong. In source mode use original observations. For example or contrast mode the learner supplies the hypothetical inputs. For contrast require a change that affects the decision or causal trace under the original rules. Withhold for rule substitution or an already solved trace. Reusing the original rule is intended in all three modes. The task asks for natural reasoning and no fixed answer format.":"") + (task.application ? " For a paired application solve both cases on the selected source line. Credit requires two concrete outcomes and the deciding fact traced in each. On a learner-built pair, examine the learner's own stated facts for sufficiency, novelty and a genuine change in decision. Merely repeating a solved trace is insufficient. The generic instruction to construct cases is intentionally open: use the facts the learner supplies. Return the selected source line when it governs both decisions." : "")+(grounding?" Independently check all controlling materials and any exceptions. In basisLines cite the original content lines for both the operative rules and all source-supplied facts used as inputs, even when the question repeats those facts. Read the candidate mappedSourceLines independently. Cite lines that select which rule controls this decision as well as lines defining the condition and giving the inputs. For changed hypothetical inputs cite only original evidence still applicable. One matching term or one partial rule alone cannot support the decision. If the answer relies on a missing fact, withhold.":"")+(grounding && task.kind==="Independent" && !task.revisit ? " For an original-setting check compare the applied rule with the governing source. A substituted rule is a faulty premise. For a learner-created example use their hypothetical inputs and the original rules. Judge whether their new example elicits a genuinely new decision." : ""),
    {
      numberedSource: lines
        .map((line, index) => index + 1 + " | " + line)
        .join("\n"),
      ...(grounding ? {mappedSourceLines:grounding.required.map(line=>({line,text:lines[line-1]}))} : {}),
      ...(grounding?.decisionBasis ? {decisionBasis:grounding.decisionBasis} : {}),
      task,
      prediction,
      answerSegments: spans.map((segment, index) => ({
        number: index + 1,
        text: segment,
      })),
      firstQuestion,
      priorExposure,
      previousTask: previous ? {kind:previous.task.kind,context:previous.task.context,question:previous.task.question} : null,
      previousLesson: previous?.lesson ?? "",
    },
    grounding ? obj({...schema.properties,basisLines:array({type:"integer"})}) : schema,
  );
  // Agentaus may echo the contract wrapper around populated fields in JSON object mode.
  const result =
    raw?.type === "object" && Object.hasOwn(raw, "properties")
      ? raw.properties
      : raw;
  const integer = (value) =>
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  const ref = integer(result?.sourceLine);
  const span = integer(result?.answerSpan);
  const excerpt = ref === 0 ? (["example","contrast"].includes(task.mode) ? answer : task.context) : lines[ref - 1];
  const quote = span === 0 ? "" : spans[span - 1];
  if (
    !quality.includes(result?.quality) ||
    !evidence.includes(result?.evidence) ||
    !Number.isInteger(ref) ||
    !excerpt?.trim() ||
    typeof result.basis !== "string" ||
    !result.basis.trim() ||
    result.basis.length > 2000 ||
    !Number.isInteger(span) ||
    typeof quote !== "string" ||
    (result.quality === "sound" && result.evidence === "supports" && !quote.trim())
  ) {
    throw new AppError(
      502,
      "The evidence review could not be verified. Your draft and saved history are still available.",
    );
  }
  const grounded=grounding && materialBasis(result.basisLines,grounding.materials,source) && (ref===0 || result.basisLines.includes(ref)) && grounding.required.every(n=>result.basisLines.includes(n));
  const basisIssue=grounding && !grounded && (Array.isArray(result.basisLines) && [...result.basisLines,...(ref?[ref]:[])].some(n=>!materialBasis([n],grounding.materials,source))
    ? "A cited line was outside the selected content or was a source heading."
    : "The review did not cite all of the mapped source evidence for this decision.");
  return {
    ...(grounding ? {grounded:!!grounded,basisLines:grounded ? result.basisLines : [],...(basisIssue ? {basisIssue} : {})} : {}),
    quality: result.quality,
    evidence: result.evidence,
    sourceLine: ref,
    excerpt,
    basis: result.basis,
    quote,
  };
}

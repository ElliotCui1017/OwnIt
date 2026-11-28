import {basisInstruction,basisSchema,bindBasis,decisionContext,groundedTask,requiredLines} from "./basis.js";
import { resolveScope,located } from "./materials.js";
import { comparisonHelp, currentHelp, promptFor } from "../public/checks.js";
import { distinctCheck } from "./verification.js";
import { AppError, complete } from "./agentaus.js";
import { hasSixWords, reasoningSpans } from "./language-text.js";
import { planFields, planInstruction, readPlan } from "./planning.js";
import { currentState } from "../public/priority.js";
import { reviewEvidence } from "./review.js";
import { exercises, predictionTask } from "./exercises.js";
import { translate } from "../public/i18n.js";
import { defaultLanguage } from "../public/languages.js";
import {
  array,
  enumeration,
  gradeInstructions,
  gradeSchema,
  sourceGradeSchema,
  sourceGradeInstructions,
  obj,
  signalState,
  str,
} from "./contracts.js";

const taskTypes = ["Explain", "Predict", "Apply", "Diagnose", "Modify"];
const decisionFields = {
  ...planFields,
  title: str,
  sourceLine: { type: "integer" },
  importance: enumeration("core", "supporting"),
  why: str,
  requires: array({ type: "integer" }),
};
const conceptSchema=obj({...decisionFields,taskType:enumeration(...taskTypes),question:str});
const mapSchema = obj({ summary: str, concepts: array(conceptSchema) });
const groundedConcept=obj({...decisionFields,basis:basisSchema});
const groundedMap = obj({concepts:{...array(groundedConcept),minItems:1,maxItems:5}});
const mapInstructions = `For each give a short concrete title, a sourceLine integer identifying a relevant nonempty line in the numbered source, importance relative to the learner's goal, and a one-sentence reason why it matters for that goal. Order prerequisites first. requires contains only zero-based indices of earlier concepts that are necessary to understand this one. Use an empty array for a foundation. Design a specific, answerable initial question on each concept that calls for reasoning about a decision, an input, or a failure mode specific to this artifact. Vary explanation, prediction and application. Include facts needed to answer. Do not provide the answer. Never assess the learner from the artifact alone.`;

export function field(value, label, max) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > max ||
    value.includes("\0")
  )
    throw new AppError(
      400,
      "Enter a valid " + label + " (up to " + max + " characters).",
    );
  return value.trim();
}
function validText(t, max = 3500) {
  return typeof t === "string" && t.trim().length > 0 && t.length <= max;
}
function invalid() {
  throw new AppError(
    502,
    "The model result could not be grounded in the supplied evidence. Your previous work is saved. Please retry.",
  );
}

export async function analyze(input, ask = complete) {
  const name = field(input.name, "filename", 100);
  const goal = field(input.goal, "learning goal", 240);
  field(input.source, "source excerpt", 12000);
  const source = input.source;
  const lines = source.split("\n");
  const numberedSource = lines
    .map((line, i) => String(i + 1) + " | " + line)
    .join("\n");
  const scope = input.materials && await resolveScope(name,goal,source,ask);
  const result = await ask(
    input.materials ? basisInstruction+" "+planInstruction :
      "Map two to five decisions. Summarize the artifact. For material too thin for two decisions, return an empty concepts array. "+mapInstructions+
      " sourceLine starts at 1. Concept indices in requires start at 0. Select Explain, Predict, Apply, Diagnose or Modify according to the goal. For a decision memo distinguish stated facts from assumptions. For software read executable operators literally even when comments disagree. Use the original artifact as is for the first question. Ask for the result and why with neutral wording. Never assume a result in the question, such as asking why a branch rejects the input. Check numerical inputs and boundary conditions before returning a question. "+planInstruction,
    { name, goal, numberedSource },
    input.materials?groundedMap:mapSchema,
  );
  if (!input.materials && Array.isArray(result?.concepts) && result.concepts.length === 0)
    throw new AppError(
      422,
      "This excerpt needs more context. Include the surrounding decisions or the assumptions behind the decision.",
    );
  if (
    (!input.materials && !validText(result?.summary)) ||
    !Array.isArray(result?.concepts) ||
    result.concepts.length < (input.materials ? 1 : 2) ||
    result.concepts.length > 5
  )
    invalid();
  const titles = new Set();
  const concepts = result.concepts.map((n, i) => {
    if (
      !n ||
      !validText(n.title, 120) ||
      titles.has(n.title.toLowerCase()) ||
      !Number.isInteger(n.sourceLine) ||
      !validText(lines[n.sourceLine - 1], 12000) ||
      !validText(n.why) ||
      !["core", "supporting"].includes(n.importance) ||
      (!input.materials && (!validText(n.question) || !taskTypes.includes(n.taskType))) ||
      !Array.isArray(n.requires) ||
      n.requires.some((p) => !Number.isInteger(p) || p < 0 || p >= i)
    )
      invalid();
    const basis=input.materials && bindBasis(n.basis,n.sourceLine,source,input.materials);
    const first=basis && groundedTask({basis,history:[]},basis.facts.length?"source":"reading");
    titles.add(n.title.toLowerCase());
    return {
      ...(basis ? {basis,basisLines:requiredLines({basis}, {mode:"source"}),basisType:"mapped",nextTask:first} : {}),
      plan: readPlan(n),
      title: n.title,
      sourceQuote: lines[n.sourceLine - 1],
      sourceLine: n.sourceLine,
      why: n.why,
      importance: n.importance,
      requires: [...new Set(n.requires)],
      taskType: first?.kind ?? n.taskType,
      question: first?.question ?? n.question,
      history: [],
    };
  });
  return {
    name,
    goal,
    source,
    summary: input.materials ? "Decisions mapped for your goal using "+input.materials.map(m=>m.label).join(", ")+". Inspect each decision’s source basis below." : result.summary,
    ...(input.materials ? {materials:input.materials,scope} : {}),
    concepts,
    revision: 1,
    created: new Date().toISOString(),
  };
}

export const latest = (concept) => concept.history.at(-1);
export const stateOf = currentState;
export { promptFor };
export async function assess(session, index, rawAnswer, ask = complete, prediction, exposure, independence, origin, language = defaultLanguage) {
  const concept = session.concepts[index];
  if (!Number.isInteger(index) || !concept)
    throw new AppError(400, "Select an existing concept.");
  if (concept.history.length >= 20)
    throw new AppError(
      409,
      "This concept has reached its 20-check session limit.",
    );
  field(rawAnswer, "answer", 2500);
  const answer = rawAnswer;
  const task = promptFor(concept);
  if (!task) throw new AppError(409, "Open a fresh check before submitting an answer.");
  if (task.revisit && !["own","help"].includes(independence))
    throw new AppError(400,"Say whether you worked this example out yourself or used help.");
  const choice = task.predictionOptions?.find((option) => option.value === prediction);
  if (task.predictionOptions && !choice)
    throw new AppError(400, "Select what you predict before submitting your explanation.");
  const authored = Object.hasOwn(exercises, session.exercise) &&
    session.source === exercises[session.exercise].artifact.source
    ? predictionTask(session.exercise, index, concept.history.length)
    : null;
  const expected = authored && JSON.stringify(authored.task) === JSON.stringify(task)
    ? task.predictionOptions.find((option) => option.value === authored.expected)
    : null;
  const predictionCheck = choice && expected ? {
    selected: choice.label,
    expected: expected.label,
    status: choice.value === expected.value ? "match" : "mismatch",
    witness: authored.witness,
  } : null;
  const mismatch = predictionCheck?.status === "mismatch";
  const prior = concept.history.map((h) => ({
    question: h.task.question,
    context: h.task.context,
    state: h.dispute ? "disputed" : h.state,
  }));
  const lines = session.source.split("\n");
  const assessmentTask=task.learnerExample ? {kind:task.kind,context:task.context,question:task.question,learnerExample:true} : task.application ? {
    kind:task.kind,context:task.context,question:task.question,application:{mode:task.application.mode,line:task.application.line}
  } : task;
  const scoped=Boolean(concept.basis || (task.mode && session.materials));
  const assessmentInstructions=scoped ? sourceGradeInstructions+" "+
    " Use decisionBasis to locate the governing source. Distinguish the model interpretation from the actual rules. In source mode use the recorded facts. In example or contrast mode use the learner's hypothetical inputs under the original rules. For contrast require a material difference with a concrete effect. Keep hypothetical facts out of the source record. Do not design a next task." : gradeInstructions;
  const judgement = await ask(
    assessmentInstructions + (task.mode==="prepared" ? " The hypothetical inputs are supplied in task.context. Preserve the original rules. For two cases require both outcomes and reasoning about the decisive difference. The learner need not invent any inputs." : "") + (task.learnerExample ? " For this learner-created example the original rules remain in force. Evaluate the concrete facts in the answer and trace whether the learner independently applied those rules; a different rule does not establish this goal." : "") + (task.application ? " Evaluate both concrete decisions on the selected anchor and the explanation of their difference. For a learner-built contrast use the hypothetical facts supplied in the answer. Do not infer unstated facts." : "") + " For business briefs use the stated objective, constraints and assumptions only. Use a distinct example in the lesson and keep the next task unsolved.",
    {
      numberedSource: lines.map((line, i) => (i + 1) + " | " + line).join("\n"),
      goal: session.goal,
      concept: concept.title,
      ...decisionContext(concept,task),
      anchor: concept.sourceQuote,
      prior:prior.slice(-5),
      task:assessmentTask,
      prediction: choice?.label,
      answer,
      ...(/\p{Script=Han}/u.test(answer) ? { answerSegments: reasoningSpans(answer).map((text, i) => ({ number: i + 1, text })) } : {}),
      previousLesson: latest(concept)?.lesson ?? "",
    },
    scoped ? sourceGradeSchema : gradeSchema,
  );
  const next = authored && predictionTask(session.exercise, index, concept.history.length + 1);
  const previousTasks = [...prior, ...(concept.replacedTasks ?? []), task];
  const norm = (s) => s.toLowerCase().replace(/\s+/gu, " ").trim();
  if (
    !judgement ||
    !["determinate", "missing_context", "faulty_premise"].includes(
      judgement.answerability,
    ) ||
    !["source", "situation"].includes(judgement.reference) ||
    !Number.isInteger(judgement.sourceLine) ||
    (judgement.reference === "source" && !lines[judgement.sourceLine - 1]?.trim()) ||
    (judgement.reference === "situation" && (!task.context || judgement.sourceLine !== 0)) ||
    !Object.hasOwn(signalState, judgement.signal) ||
    !validText(judgement.lesson) ||
    !hasSixWords(judgement.lesson) ||
    ![
      "quote",
      "rationale",
      "lesson",
      "basis",
    ].every((k) => validText(judgement[k])) ||
    !answer.includes(judgement.quote)
  )
    invalid();
  const {
    quote,
    rationale,
    lesson,
    transferContext,
    transferQuestion,
    basis,
    change,
    answerability,
  } = judgement;
  const previous = latest(concept);
  const held =
    answerability !== "determinate" || judgement.signal === "unscorable";
  const basisQuote = judgement.reference === "source"
    ? lines[judgement.sourceLine - 1]
    : task.context;
  const isTransfer = task.kind === "Transfer";
  const coached = currentHelp(concept).length > 0 || comparisonHelp(concept) || (task.revisit && independence==="help") || false;
  const upcoming = !scoped && distinctCheck({ context:transferContext, question:transferQuestion }, previousTasks) && validText(change);
  const copied = (scoped && concept.history.some(h=>norm(h.answer)===norm(answer))) || (task.revisit && [origin,...concept.history].some(h=>h?.answer && norm(answer)===norm(h.answer))) || (isTransfer && concept.history.some((h) => norm(answer) === norm(h.lesson))) ||
    concept.coaching?.some(t => [t.explanation,t.example].some(p => norm(answer) === norm(p)));
  // A whole explanation already supplied on screen provides no fresh reasoning.
  const answerText = norm(answer);
  const echoedTask = hasSixWords(answerText) &&
    [task.context, task.question].some((part) => norm(part).includes(answerText));
  const priorExamples=[];
  if(scoped && task.mode && task.mode!=="source") priorExamples.push(...concept.history.slice(-3).map(h=>h.answer+" "+h.lesson));
  if(task.revisit){
    for(const h of [origin,...concept.history.slice(-2)]) {
      if(h) priorExamples.push(h.answer.slice(0,2000)+" "+(h.lesson??"").slice(0,800));
    }
  }
  if(exposure) priorExamples.push(exposure.comparison,...exposure.previousTasks.map(t=>t.answer+" "+t.lesson));
  const recentHelp=(concept.coaching??[]).slice(-5).map(t=>t.explanation+" "+t.example);
  const invalidPrimary=scoped && judgement.reference==="source" && !requiredLines(concept,task).includes(judgement.sourceLine);
  const localDuplicate=scoped && (copied || (echoedTask && judgement.signal==="reasoned"));
  const review =
    !invalidPrimary && !localDuplicate && !mismatch && !held && (["reasoned", "conflicting"].includes(judgement.signal) || isTransfer)
      ? await reviewEvidence(session.source, assessmentTask, answer, previous, ask, concept.question, choice?.label, task.key ? {
          pastTasks: [...(exposure?.previousTasks ?? []), ...prior.slice(-5), ...(concept.replacedTasks ?? []).slice(-4), ...session.concepts.filter(n => n !== concept).map(n => ({question:n.question}))],
          preparation: [...new Set([...priorExamples,...recentHelp])],
        } : undefined,session.materials ? {materials:session.materials,required:requiredLines(concept,task),...decisionContext(concept,task)} : undefined)
      : null;
  const offTarget = task.application && review?.quality==="sound" && review.sourceLine!==concept.sourceLine;
  const incompleteBasis=invalidPrimary || review?.grounded===false || (session.materials && judgement.reference==="source" && !located(session.materials,judgement.sourceLine));
  const taskFailed = held || incompleteBasis || offTarget || (review && review.quality !== "sound");
  const disputed = (scoped && echoedTask && judgement.signal==="reasoned") ||
    review && (judgement.signal === "reasoned"
      ? review.evidence !== "supports" || echoedTask
      : review.evidence === "supports" ||
        (judgement.signal === "conflicting" && review.evidence !== "contradicts"));
  const signal = mismatch
    ? "prediction_mismatch"
    : taskFailed ? "unscorable"
    : copied ? "restatement"
    : disputed ? "unconfirmed"
    : judgement.signal;
  const hasPriorCheck = concept.history.some(
    (h) => !h.dispute && !["unscorable", "unconfirmed"].includes(h.signal),
  ) || Boolean(task.key && isTransfer);
  const state =
    signal === "reasoned" && (coached || task.application || !isTransfer || !hasPriorCheck)
      ? "supported"
      : (signalState[signal] ?? "unverified");
  const learnerFacts=["contrast","example"].includes(task.mode) && judgement.reference==="situation";
  const originalRule=task.mode==="source" && judgement.reference==="source";
  const basisSource=learnerFacts ? "Case supplied in this answer" : originalRule || !task.context ? "Artifact" :
    isTransfer ? "Changed situation" : "Check scenario";
  const feedback = text => translate(text, language);
  concept.history.push({
    task,
    answer,
    state,
    rubric: scoped ? "ownit-1.7-source" : task.application ? "ownit-1.3-application" : "ownit-1.1-final",
    ...(task.revisit ? {independence} : {}),
    ...(task.application?.link ? {crossApplication: Boolean(!coached && signal==="reasoned" && review?.quality==="sound" && review.sourceLine===concept.sourceLine &&
      exposure?.relevant && JSON.stringify(task.application.link)===JSON.stringify(exposure.link))} : {}),
    coached,
    ...(choice ? { prediction: choice.label } : {}),
    ...(predictionCheck ? { predictionCheck } : {}),
    basisLine: task.mode==="source" ? judgement.sourceLine : task.context ? 0 : judgement.sourceLine,
    comparedLine: task.mode!=="source" && task.context && judgement.sourceLine ? judgement.sourceLine : null,
    comparedQuote: task.mode!=="source" && task.context && judgement.sourceLine ? basisQuote : null,
    signal,
    answerability,
    firstRationale: rationale,
    firstSignal: judgement.signal,
    review,
    goal: session.goal,
    basis,
    basisQuote: learnerFacts ? answer : originalRule ? basisQuote : task.context || basisQuote,
    basisSource,
    change: next?.change ?? (upcoming ? change : null),
    testedChange: concept.pendingChange ?? (task.kind === "Transfer" ? previous?.change : null) ?? null,
    quote,
    rationale: mismatch
      ? feedback("The selected prediction differs from the result for the stated inputs.")
      : taskFailed
      ? feedback("Judgment withheld.") + " " + (held ? basis : incompleteBasis
        ? feedback(review?.basisIssue ?? "The judgment did not establish its basis across the required sources.")
        : offTarget ? feedback("The review did not ground the decision in the selected rule.") : review.basis)
      : copied
        ? feedback("This answer repeats an earlier explanation. It supplies no independent trace for this case.")
        : disputed
          ? feedback(echoedTask ? "The submitted explanation already appears in the question or situation." : "The two Agentaus judgments disagree about the answer. Prior evidence stays in force.")
          : rationale,
    lesson:
      mismatch
        ? predictionCheck.witness + " " + (judgement.signal !== "reasoned" && !held ? lesson : feedback("Compare the inputs to the rule one step at a time."))
        : taskFailed || disputed
        ? feedback("Use the next question to trace the decision from the stated inputs. Compare your result with the condition that produced it.")
        : lesson,
    transferContext: next?.task.context ?? (upcoming ? transferContext : null),
    transferQuestion: next?.task.question ?? (upcoming ? transferQuestion : null),
    at: new Date().toISOString(),
  });
  delete concept.pendingChange;
  if (next) concept.nextTask = next.task;
  else delete concept.nextTask;
  session.revision++;
  return session;
}

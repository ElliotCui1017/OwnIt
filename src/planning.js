import { decisionContext } from "./basis.js";
import { resolveScope } from "./materials.js";
import { AppError, complete } from "./agentaus.js";
import { array, enumeration, obj, str } from "./contracts.js";
import { promptFor } from "../public/checks.js";
import { treatmentLabels } from "../public/priority.js";

export const planFields = {
  target: enumeration("explain", "adapt"),
  treatment: enumeration(...Object.keys(treatmentLabels)),
  impact: str,
  effort: enumeration("small", "involved"),
  effortReason: str,
};
export const planInstruction = `Choose target independently of priority: explain if a grounded explanation of the original decision suffices, adapt if the role needs reasoning under a changed constraint. Explain why that depth fits in why. Choose treatment for the current goal: essential if the user must own this decision or its failure has a serious consequence, learn for useful leverage, defer when the need can wait, delegate when a result can be independently checked at reasonable cost. Give the concrete consequence and, for delegation, the check that makes it reasonable. Describe the likely learning effort and why. Consider prerequisites and the user's intended responsibility. Ground these qualitative estimates in the excerpt. Do not manufacture a quota of categories. Write a short goal-specific reason in why.`;
export function readPlan(item) {
  if (
    !item ||
    (item.target !== undefined && !["explain","adapt"].includes(item.target)) ||
    !Object.hasOwn(treatmentLabels, item.treatment) ||
    !["small", "involved"].includes(item.effort) ||
    !["why", "impact", "effortReason"].every(
      (k) =>
        typeof item[k] === "string" && item[k].trim() && item[k].length <= 1600,
    )
  ) {
    throw new AppError(
      502,
      "Agentaus returned an incomplete debt plan. Your previous plan is saved.",
    );
  }
  const { treatment, impact, effort, effortReason, why } = item;
  return { target: item.target ?? (treatment === "essential" ? "adapt" : "explain"), treatment, impact, effort, effortReason, why };
}

export async function replan(session, goal, ask = complete) {
  const concepts = session.concepts.map(
    (node, index) => ({
      ...decisionContext(node),
      index,
      title:node.title,
      sourceQuote:node.sourceQuote,
      requires:node.requires,
    }),
  );
  const schema = obj({
    plans: array(obj({ index: { type: "integer" }, why: str, ...planFields })),
  });
  const scope=session.materials && await resolveScope(session.name,goal,session.source,ask);
  const result = await ask(
    planInstruction +
      " Keep the same zero-based indices, returning exactly one short plan per index. Limit each text field to one sentence. Re-evaluate all items for the new goal.",
    { source: session.source, goal, concepts },
    schema,
  );
  if (!Array.isArray(result?.plans) || result.plans.length !== concepts.length)
    throw new AppError(
      502,
      "The new plan omitted concepts. Your previous plan is saved.",
    );
  const plans = concepts.map(({ index }) =>
    readPlan(result.plans.find((p) => p?.index === index)),
  );
  session.originalGoal ??= session.goal;
  // Historical judgments retain the goal that was active when the user answered.
  session.concepts.forEach((node, i) => {
    for (const h of node.history) h.goal ??= session.goal;
    node.plan = plans[i];
    node.why = plans[i].why;
    delete node.override;
    delete node.targetChoice;
    if (!session.exercise) {
      const pending = promptFor(node);
      if (pending) (node.replacedTasks ??= []).push({ question:pending.question, context:pending.context });
      delete node.nextTask;
      delete node.pendingChange;
      node.pendingUnavailable = true;
    }
  });
  if(scope)session.scope=scope;
  session.goal = goal;
}

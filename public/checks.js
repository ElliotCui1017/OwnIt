export function promptFor(concept) {
  if (concept.nextTask) return concept.nextTask;
  const last = concept.history.at(-1);
  if (concept.pendingUnavailable || (last && !last.transferQuestion)) return null;
  return last ? { kind: "Transfer", context: last.transferContext, question: last.transferQuestion } :
    { kind: concept.taskType, context: "", question: concept.question };
}

export function comparisonHelp(concept) {
  const exposure = concept.comparisonExposure;
  return exposure?.attempt === concept.history.length &&
    exposure.taskKey === (promptFor(concept)?.key ?? null);
}

export function currentHelp(concept) {
  const key = promptFor(concept)?.key;
  return (concept.coaching ?? []).filter(turn => turn.beforeAttempt === concept.history.length && turn.taskKey === key);
}

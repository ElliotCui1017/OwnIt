// A stopping rule for this goal and decision. Evidence remains attached to its original task.
export const targets = { explain: "Explain the decision in its original setting", adapt: "Reason through a changed situation" };
export function targetOf(node) {
  return node.targetChoice ?? node.plan?.target ?? (node.plan?.treatment === "essential" ? "adapt" : "explain");
}
export function goalEvidence(node, goal) {
  const eligible = node.history.filter(h => (!goal || !h.goal || h.goal === goal) && !h.dispute && !["unconfirmed", "unscorable"].includes(h.signal));
  const last = eligible.findLast(h => !h.coached) ?? eligible.at(-1);
  const supported = last?.signal === "reasoned" && !last.coached && ["supported","demonstrated"].includes(last.state);
  const transfer = supported && last.task.kind === "Transfer" && last.state === "demonstrated" && (Boolean(last.task.key) || eligible.length > 1);
  const state = !last ? "unverified" : last.coached && last.signal === "reasoned" ? "assisted" :
    last.state === "demonstrated" && !transfer ? "supported" : last.state;
  return { state, last, transfer, met: Boolean(targetOf(node) === "adapt" ? transfer : supported) };
}

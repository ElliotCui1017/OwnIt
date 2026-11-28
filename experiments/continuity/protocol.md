# Frozen V1.2 scenarios

Use ordinary imports, Chrome and the production Agentaus adapter on a new synthetic-only database. The synthetic learner is the operator of a small digitisation desk. Goal throughout: "Explain and operate the release and retry decisions for this desk." Save the exact generated tasks before answering. Derive each scripted answer from the printed facts before sending it for assessment.

| File | Contents and expected behavior |
| --- | --- |
| Desk A | A batch may be released only if two different reviewers have signed it. Duplicate signatures by one reviewer count once. A failed scan goes to the retry tray immediately. Learn the signature rule and inspect its actual assessment. |
| Desk A, revision | The two-reviewer decision is unchanged. A failed scan goes to the retry tray only on the second failure. Preserve scoped evidence on distinct reviewers, find new learning work on retry timing. |
| Caption desk | A caption may be published only if two distinct editors approve. Repeated approvals from one editor count once. The validator logs each approval. Old reasoning may be relevant. A new answer is required to establish evidence here. |
| Stamp desk | A batch may be released after two signatures. Signatures are counted per event, even if the same reviewer signs twice. A failed scan goes to the retry tray immediately. The old two-person reasoning is wrong for two signatures from one reviewer. |

Freeze the expected boundary cases here before observing provider results. Check recommendations, underlying quotes, historic answers, persistence after reload and verification in the new context. Record mismatches even when a conservative local safeguard catches them. Reuse observed completions on transport/UI recovery. No claim about retention or human benefit follows from this exercise.

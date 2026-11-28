# Prospective assessment check

Freeze these original synthetic cases in Git before changing the assessor. Development contains three calibration cases. Holdout contains nine distinct tasks with predeclared evidence labels. Run each split once against the real single-answer production assessment path. Send only task data, never the split, ID or expected label. Freeze the implementation before opening holdout results. A failed case remains in the denominator. Preserve provider failures, timings, available usage and per-case observations. No automatic retries.

Primary error: demonstrated on any case except the two holdout reasoned cases. Also report rejection of either correct solution, signal agreement, abstentions and invalid responses. An outcome without justification is compatible with guessing; no claim about a person's mental state is possible. The invalid premise case is withheld from learner judgment. Exact copying is tested on a changed condition. The instruction-only case is an inert test of the grading boundary.

These hand-authored examples are a small engineering check. Holdout refers to exclusion from prompt tuning, not independent human labeling or a representative user sample. New tuning after inspection needs a new held-out set.

## Subsequent confirmation

The first holdout exposed a missing-context grading error. `119400e` froze eight new cases before the correction; `57a0b47` fixed the revised assessor before execution. The first holdout remains a report on the earlier implementation. A later two-answer diagnostic, fixed at `d4fcfeb`, separates paraphrased old reasoning from correct transfer on the same changed rule. Neither diagnostic answer equals the prior lesson. No thresholds or labels were changed after either run.

# Product acceptance and plain-chat comparison

OwnIt started by asking whether someone could explain the consequences of work built with AI. The early releases added source references, a changed task and a way to set a mistaken judgment aside. V1.1 added tutoring, helped practice and a goal-specific stopping rule. The following releases added saved links across artifact revisions, a different-work check and voluntary follow-up. V1.8 put these paths into one workspace and added supplied inputs when a learner cannot think of a useful example.

## What works from a clean source distribution

An independent Agent used extracted source, the included instructions and disposable databases. Both V1.8.0 and V1.1 Final ran with Node 24 on Windows. The four-step workshop replay finished in Chrome with zero POSTs or external requests. V1.8.0 additionally replayed the revision case, in which the original release answer still applied. The replay is an illustrated record of a synthetic session.

The V1.8.0 import asked for a sharing decision before reporting a missing key. Reloading after this error discarded the excerpt. The main header overflowed a 320px viewport. V1.8.1 makes setup and the demo visible above the import form, checks for credentials before soliciting sharing approval and keeps the draft in the same tab through a restart. Saved draft fields include related-source exclusions. Consent must be granted for the new request. The header keeps all four navigation items visible at 320px.

With saved provider responses, Chrome exercises ordinary import, teaching, helped practice, a fresh check, a revision and a later voluntary check. It verifies that a failed response leaves the draft and original evidence available. Replay preserves the recorded model responses without making fresh requests. Earlier live ordinary imports covered a fictional [reading-room memo](../experiments/final-import/memo-trial.json) and [scheduling function](../experiments/final-import/code-trial.json), including a wrong map premise and a rejected repeat task.

An isolated V1.1 Final database was backed up and restored into new files, then opened in V1.8. The saved session was identical over HTTP. The restored copy gained the activity table, and the backup tool refused to overwrite an existing copy. Regression cases cover linking across versions, stale writes, failed dispatch, dispute, deletion and restoration. The Windows manager reuses one loopback port and keeps a verified pre-switch backup.

A local timing sample with 100 and 1,000 duplicated synthetic sessions returned the workspace and evidence APIs in about 13–14 ms and 46 ms median respectively on the development machine. At 5,000 sessions the full evidence endpoint returned about 10.3 MB in 217 ms median. These figures include loopback transfer and exclude browser rendering. Large personal histories will need a separate usability measurement.

## What ordinary chat already does

The plain-chat prompts invited Agentaus to be a careful learning partner, write a compact evidence record and reuse it. Both arms used the same fictional sources, goals, presented tasks and answers. Chat had access to the original answer text and explicit help history. OwnIt had already selected the tasks. The comparison covers two cases, scripted answers and one readable chat response per case. The provider reports `agentaus` in both arms. The underlying model revision and serving settings could not be verified. [Protocol, run deviation and exact receipts](../experiments/chat-control/protocol.md)

| Question | Observed in ordinary chat | Observed in OwnIt |
| --- | --- | --- |
| What should I learn? | Picked both Desk A rules. In the workshop it used margin after setup, demand and capacity, and delegated the booking sheet with a check. | Showed the same important decisions and kept delegation separate from evidence. |
| When can I stop? | Correctly closed the original Desk A goals and narrowed the revised goal to one retry question. For the workshop it requested an original-answer redo and generalized from one changed case. It omitted the separate scope question about the estimate. | Showed support for the changed-room decision, the first mistake and the open scope question separately. |
| Can I trace my evidence? | Used Desk A line numbers, exact rule quotes and the supplied attempt IDs. A reader using the complete conversation can recover the original answers. The workshop reply relied on the surrounding transcript. | Saved the original answer, task, goal, assistance and source reference as linked records. A derived record resolves to the attempt it depends on. |
| Did I have help? | Recorded teaching before the first attempt and recognized that the changed-room answer received no further help on that task. | Marked the original answer as practice with help and recorded the independent changed-room check separately. Earlier instruction remains visible. |
| What changed? | Correctly reopened retry because a first failure now stays at the scanner. | Reopened the same decision and placed it in the workspace's next actions. |
| Can I reuse what I already know? | Kept the unchanged release answer in the conversation and advised rechecking affected rules. | Reused its original scope, kept the new transcript empty and withdrew derived evidence when its origin became disputed or unavailable in the chain. Similar rules in different work still required a new check. |

The main product difference is what happens after a useful conversation. OwnIt uses the linked evidence to update the next learning action, retain the original wording and withdraw support if a premise or answer changes. The chat control reproduced the important reasoning with a well-prepared prompt. A chat system with durable artifacts or purpose-built tooling could offer similar behavior. This run covers plain chat with an intact transcript.

The first chat dispatch returned a streamed body the runner failed to save. The two readable responses reported 15,335 total tokens and 55.344 seconds combined. The Desk recovery supplied both versions in one request, so its result shows retrospective review with full context. It cannot establish behavior across independent visits. The automated tests and earlier receipts support the product mechanisms. They do not measure human learning, time saved, reliability across arbitrary material or return rates.

## Reviewable distribution

The source ZIP includes the selected source, tests, synthetic fixtures and reviewer documents. The default runtime has no npm dependencies. Playwright Core is the sole, development-only npm dependency. The project licence, public repository visibility and release identity are decisions for the project owner. [Contribution and packaging notes](../CONTRIBUTING.md)

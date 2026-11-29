# The path from a question to a decision · V1.14.0

OwnIt started with a practical problem. A person could commission working software or analysis and still be unable to predict the consequence of changing it. On V1.13.0 the evidence model already supported a useful stopping rule. The interface asked a new visitor to interpret an import form before choosing their material. Returning through the workspace lost project context, and opening an answer in the profile took the learner to the decision without locating the attempt.

## What changed for the learner

- **Choose the material once.** The workspace accepts an optional question and carries it into an excerpt or a folder. A folder search can start locally. Existing excerpt drafts, including the earlier preset goals, remain readable. A saved project appears on the home screen even before its first learning session.
- **Read a passage against the goal.** Compare the condition that changes the outcome with a passage that describes the event. Missing definitions stay visible. The unit title, goal and prerequisite editor is available on demand. Editing the search question hides the old proposal. Restoring the original wording brings back the exact selection. An explicit new search builds a new proposal.
- **Ask before answering.** A new decision opens at its title with help in reach. A learner can add a request about prerequisites, a smaller example, an exception, or the difference between the rule and observed facts. The prompt preserves their own words. Opening help and composing a question are local. Sending still uses the existing preview and records help on the current task. The learner can inspect source lines, set aside a disputed assessment, delegate a decision or change the depth.
- **Pause and return.** A learner can pause before attempting any check. The draft stays in the same tab. A project session retains its path on resume. If the resume action and the next recommendation lead to the same decision, the workspace shows one link. After a provider failure on a return check, both the draft and the learner’s declaration of help survive a refresh.
- **Trace the answer.** A journal entry opens and focuses its original attempt with the task, answer and judgment. Editing a work product still goes through the existing revision comparison. Saved answers keep their task, goal and source version. The changes require no database migration or additional provider request.

## What the browser measured

An automated Chrome walk used separate empty databases and browser storage for English and Simplified Chinese, with 390 × 844 and 1280 × 844 viewports. The first audit on the configured local setup found 16 rendered controls on the old English home and four on the candidate. The reproducible pair below explicitly clears the key in the test process. On the old home this adds two setup controls. The study case is the bundled North Quay brief. No model was called for these measurements. [Measurement script](../scripts/workspace-audit.js) · [Baseline observations](../experiments/workspace-quality/before.json) · [Candidate observations](../experiments/workspace-quality/after.json)

| Mobile flow | V1.13.0 → V1.14.0, visible controls | English text characters | Chinese text characters |
| --- | --- | --- | --- |
| First visit | 18 → 4 | 1017 → 354 | 386 → 143 |
| Excerpt import | 16 → 12 | 816 → 510 | 309 → 201 |
| Review one proposed unit | 14 → 12 | 1140 → 1002 | 485 → 430 |
| Open workshop decision | 21 → 19 | 1717 → 1683 | 959 → 943 |
| Return to that decision | 6 → 5 | 378 → 347 | 284 → 254 |

The counts cover the rendered main area, including content below the fold. They exclude global navigation and controls inside closed disclosures. They describe layout, with no assumption that one control equals one mental decision. On the mobile English first visit, total document height fell from 1,847 to 844 px. The Chinese study page grew from 2,446 to 2,479 px with earlier access to help.

| Task from the workspace | Before | After |
| --- | --- | --- |
| Paste an excerpt and state a goal | Form immediately available. Two required values. | One route choice. The same two values. A goal entered on the home screen is prefilled. The direct import link still opens the form. |
| Choose a folder | Open Projects, then choose the folder route. | One folder route choice. The optional home question follows it. |
| Try the recorded case | One example link. | One example link. Zero sends for either version. |
| Ask a specific question and use an example prompt | A preset replaced the typed question. Recover the wording manually. | One preset click appends to the draft. One preview before the tutor send. |
| Pause inside a project and return to its path | The workspace resumed the session without the path. Open Projects and locate the path again. | Pause, continue, then use the session’s project link. No new source selection. |
| Open one historical answer | Open the journal entry, navigate to the decision, find and expand its history. | Open the journal entry and follow its direct link to the focused original attempt. |

For each version, 20 observations timed navigation to the specified visible control or heading, including scripted input where required. The baseline ranged from 65 to 237 ms and the candidate from 72 to 257 ms on the test host. Each combination was measured once. These observations include browser automation overhead and do not establish a speed improvement. Run `node scripts/workspace-audit.js` from the checkout with development dependencies and Chrome. To repeat the baseline, run the same script against the V1.13.0 source.

## Evidence and limits

The Node and HTTP suites cover optimistic revisions, bounded text inputs, loopback and origin checks, exact sharing grants, cancelled or failed requests, assisted practice, dispute and cross-version reuse. Chrome replays cover both interface languages, the no-key standalone demo, folder comparison, per-unit consent, a changed folder, tutoring, a fresh independent check, stopping, profile history and a delayed return with simulated elapsed time. The narrower 320 px reflow checks and desktop routes use the existing browser suites. The persisted comparison, explanation and grading fixtures came from earlier runs. This release made **zero new live Agentaus requests**. [Language evidence](BILINGUAL-VALIDATION.md) · [Earlier decision-retrieval limitations](DECISION-LOCATION.md)

A participant still needs to bring a real responsibility and return when it recurs. We have no new measurement of learning gain, retention or time saved. The quality of local retrieval on unfamiliar domains and the usefulness of the new tutor prompt need that evidence. English remains the supported AI output language. Chinese AI output remains experimental. The original internship screening release has a separate reproducible snapshot. [External trial guide](EXTERNAL-TRIAL.md) · [Screening snapshot](https://github.com/ElliotCui1017/OwnIt/tree/a0e41ba2e833013c51cd4814d22e0c1dceed46b6)

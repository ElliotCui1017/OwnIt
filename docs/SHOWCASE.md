# Reviewer guide

## Suggested repository description

A local learning workspace for AI-assisted work. Decide what to own or delegate, learn from source-backed examples, and revisit an answer when the work changes.

## Submission summary for the owner to review

I was using AI to build software faster than I could explain the consequences of some changes. I chose this problem and defined what the product should count as evidence. I used Codex to help implement and test OwnIt. The system preserves the learner's answer, records help and uncertainty, and lets the learner question an assessment. The experiments use scripted answers. I would evaluate personal learning outcomes through repeated use on actual work.

## Start in the running app

Bring one question to the workspace. Follow it into an excerpt or folder, ask for the distinction between a rule and a reported outcome, then pause. Reopen an original attempt from **My evidence**. These routes use the same saved work as the project and revision views. [Workspace review](WORKSPACE-QUALITY.md)

## What to show

On GitHub use **Download raw file** on the demo file page, then open the downloaded HTML in your browser. It takes about three minutes to switch goals, use a worked example, stop after an unassisted preset check and set aside a reused answer. Historical Agentaus replies are labelled on screen. [Standalone demo file](try/index.html) · [Speaking notes](DEMO.md)

- **Trace evidence across work.** The [revision replay](http://127.0.0.1:4328/?changes=1) shows which earlier answer still applies. The [transfer replay](http://127.0.0.1:4328/?transfer=1) shows how a new constraint can require another decision. Both use local recordings.
- **Help a beginner reason from supplied inputs.** In the ferry experiment the learner was given two windows for the same crossing. Sailing and turnaround required 25 minutes together. The 25-minute window worked, the 24-minute window did not. The learner explained the difference in two sentences. The first case reused known inputs. Only the second window changed. Four real Agentaus requests prepared, checked and assessed this one example, using 21,080 reported tokens and 25.352 seconds of cumulative service time. The earlier map was replayed. This demonstrates the workflow on one synthetic case. [Protocol](../experiments/supplied-case/protocol.md) · [Receipts](../experiments/supplied-case/receipts.json)

The early experiments exposed answer leakage, missing dependencies and assessments based on the wrong premise. Grounded checks now distinguish rules, observations and case inputs, validate source quotes locally, and can withhold evidence. A reviewed case can still give away an intermediate result or repeat familiar reasoning. The plain Agentaus chat control succeeded at the central reasoning in two small cases. OwnIt preserves that reasoning as scoped evidence that the workspace can use on a later visit. [Product acceptance and comparison](PRODUCT-ACCEPTANCE.md)

## Review a pinned version

The screening snapshot is V1.8.1 at `a0e41ba`. For the current bilingual interface and demo, use the current release linked in the README. Start it from an extracted folder. The local replay opens without a key. Live tutoring requires your own Agentaus key and a sharing decision. [Screening snapshot](https://github.com/ElliotCui1017/OwnIt/tree/a0e41ba2e833013c51cd4814d22e0c1dceed46b6) · [External trial guide](EXTERNAL-TRIAL.md) · [V1.9.1 release record](V191-RELEASE.md)

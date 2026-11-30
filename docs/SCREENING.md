# OwnIt · Agentaus internship screening

OwnIt helps a learner understand a complete project they created with AI assistance. It builds a persistent index from a ZIP, finds evidence for questions expressed in plain English, and keeps each explanation with its source version. New AI tutoring and assessment run through the Agentaus API. ZIP parsing, syntax analysis, lookup, notes and evidence storage run on the local computer.

## Try it

1. For a keyless walkthrough, open the recorded HTML. On GitHub, download the raw file and open it in a browser. The recording shows actual Agentaus replies from the trial below. [Recorded ZIP walkthrough](zip-review.html)
2. For a live run, install Node.js 24 and Python 3.9+, extract OwnIt and run `npm start`. Set your Agentaus key in the private server `.env` and restart. [Local workspace](http://127.0.0.1:4328/) · [Key setup](../README.md#connect-agentaus-to-study-your-own-work)
3. Import the entire pinned `p-limit` archive using **Open project ZIP**. Ask the two questions below in order. Open the previews before submitting. No source selection or source-file knowledge is required. [Public ZIP](https://github.com/sindresorhus/p-limit/archive/7d14b3f04aa990f621a853e24a4b796baf1ec9.zip)

The public trial used commit `7d14b3f04aa990f621a853e24a4b796baf1ec9`. The ZIP contains 13 files. OwnIt retained seven, parsed four and resolved three internal edges. It identified eight external or unresolved references. The explanation preview automatically included implementation, tests, type declarations, documentation and the manifest. The resulting claims were supported by implementation ranges.

| Question | Verified outcome |
| --- | --- |
| “I hand it three jobs at once and only allow two to run. What starts the waiting job when a running job finishes?” | The reply traced `next()` decrementing the active count, then `resumeNext()` checking that capacity and a queued job are available. [Implementation](https://github.com/sindresorhus/p-limit/blob/7d14b3f04aa990f621a853e24a4b796baf1ec9/index.js#L5-L27) |
| “What if one of those running jobs throws an error instead of succeeding? Is the waiting one still started?” | The reply located the empty catch in the internal scheduler and the subsequent call to `next()`. The caller still receives the rejected promise through `resolve(result)`, while scheduling continues. [Result and error path](https://github.com/sindresorhus/p-limit/blob/7d14b3f04aa990f621a853e24a4b796baf1ec9/index.js#L19-L40) |

The final clean-browser run made three requests. All completed with model `agentaus` and finish reason `stop`. An exact comparison confirmed that every submitted user-data envelope matched its browser preview and every displayed quotation matched the indexed source ZIP. Browser and unit tests use fixtures to verify software behavior. No trial measures a person's learning gain. [Call receipts, responses, source checks and earlier failures](../experiments/zip-tutor/screening-results.json)

## Cost and limitations

| Final run | Reported tokens | Provider time |
| --- | ---: | ---: |
| Source location | 4,534 | 0.869 s |
| First answer | 7,396 | 2.042 s |
| Follow-up | 7,740 | 2.030 s |
| Total | 19,670 | 4.941 s |

At the published Agentaus 1 rates, the final run is estimated at AUD 0.0138 using the 7,137 uncached input tokens and 245 output tokens reported by the service. Across development and the final run, 12 requests reported 88,806 tokens and an estimated AUD 0.1053. These are rate-based estimates. The actual account statement was unavailable. [Agentaus pricing](https://agentaus.com.au/eng/docs/developers/getting-started)

The earlier English `node-semver` trial exposed a missed comparator-set condition, an overgeneralization from a wildcard example and a truncated answer. A previous `p-limit` run returned a gap on the follow-up. A later retry found the exception path but cited an adjacent comment. The final contract sends complete source ranges and uses concise structured responses with reasoning disabled. The final result verifies this specific repository and dialogue. Wider projects may still have missing or misleading selections, unresolved dependencies or incorrect explanations. A reviewer can inspect evidence before sharing or acting on an answer. [Review the source ranges and trials](../experiments/zip-tutor/screening-results.json) · [Archive and analysis limits](ZIP-TUTOR.md)

## Project and contribution summary

OwnIt grew out of my experience building projects with AI faster than I could understand and maintain them. I defined Understanding Debt as a product problem and chose the learning workflow, evidence requirements and screening criteria. I used Codex to help design, implement, test and document the project. OwnIt uses Agentaus for all runtime AI inference. Its core workflow takes a complete project ZIP, builds a local index and uses selected, reviewer-visible source ranges to support English explanations and follow-up questions.

The pinned V1.14.0 release is available as an Agentaus-only backup for the earlier excerpt and folder workflows. The original screening snapshot is also preserved. [V1.14.0 backup](https://github.com/ElliotCui1017/OwnIt/tree/v1.14.0) · [Original screening snapshot](https://github.com/ElliotCui1017/OwnIt/tree/a0e41ba2e833013c51cd4814d22e0c1dceed46b6)

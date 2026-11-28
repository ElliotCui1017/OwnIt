# OwnIt project update

OwnIt is a local learning workspace for AI-assisted work. It helps a learner choose which decisions to understand, distinguish practice from independent evidence and revisit only the work affected by a revision.

The stable app is **V1.8.1** (`5396a11`). A standalone three-minute companion lets someone explore the main decisions directly in a browser. It uses preset interactions and selected saved Agentaus replies. The full local app can assess and tutor on a learner's own material through Agentaus with per-request sharing previews. [Open the demo file](try/index.html) · [Try the local app](EXTERNAL-TRIAL.md)

An independent Agent verified the V1.8.1 source package on Windows using Node and Chrome. The package passed 54 Node and HTTP checks and nine browser suites. In two synthetic comparisons, plain Agentaus chat reproduced important reasoning and reused an earlier answer when given the context. OwnIt uses linked records to keep earlier evidence attached to its original task, update the next action and withdraw support after a dispute. The results cover engineering behavior on scripted inputs. [Engineering evidence](PRODUCT-ACCEPTANCE.md)

The owner identified the problem from AI-assisted development and set the product goal, evidence criteria and acceptance decisions. Codex assisted with design, implementation, experiments and documentation. The next evidence to collect is a participant's first live attempt and later use on changed work, including whether the cost of recording evidence is justified. [Contribution and release workflow](../CONTRIBUTING.md) · [Private feedback prompts](FEEDBACK.txt)

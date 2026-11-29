# Three-minute walkthrough · One room, two workshops

## Move from the example to your work

After the offline example, open the running workspace. Try “Can we open if a volunteer drops out?” with the fictional reading-room memo. Alternatively pick a folder and compare where an outcome is described with where its conditions are defined. Pause from the decision, reopen it and inspect the original answer once you have one. Choosing a prompt or opening the offline demo makes no model request. [Local workspace](http://127.0.0.1:4328/) · [External trial guide](EXTERNAL-TRIAL.md)

## Standalone walkthrough

Download and open the demo HTML in your browser. Choose English or Simplified Chinese in the header. The choices and status labels follow that preference. The original brief, tutor reply and evidence excerpts are available in the language in which they were recorded. [Downloadable demo file](try/index.html)

| Time | What to do and say |
| --- | --- |
| 0:00–0:40 | On **Choose a goal**, switch between the workshop lead and the person checking bookings. “The source stays the same. The responsibility tells me what I need to understand.” |
| 0:40–1:20 | Choose **Get unstuck** and open the worked example before selecting Clay. “This is a saved Agentaus example. The demo marks the current attempt as practice with help.” |
| 1:20–2:00 | On **Adapt and stop**, select Print using the 18-buyer calculation without opening the hint. “The capacity change flips the decision. Here I chose a preset explanation. In the live app I would write my own.” |
| 2:00–3:00 | On **Revisit the evidence**, inspect the unchanged release rule and the changed retry rule. Set aside the release answer, then restore it. “We can re-use an answer while its scope still fits. The app keeps the original answer and withdraws its support when we set it aside.” |

The standalone file makes no AI calls. The goal switch and decisions are preset. The worked example and recorded assessments come from synthetic trials with Agentaus. The Desk A actions follow the recorded comparison and the app’s evidence rules.

## Extended workshop in the local app

Open the V1.1 replay. It uses committed, synthetic records and can be shown offline. The teaching replies are from the repaired tutor rerun. The two assessed answers are from the original workshop run. [Start the walkthrough](http://127.0.0.1:4328/?demo=1)

| Time | Screen and action | What to say |
| --- | --- | --- |
| 0:00–0:40 | **The decision**. Point to buyers, money per seat and setup. Read the first answer. | “An AI can recommend a workshop. If the room changes tomorrow, can I still defend the choice? Our fictional studio has twelve Print buyers and eight Clay buyers. The synthetic answer chooses the bigger class. After setup, Print leaves 72 dollars and Clay leaves 80. The missing step was comparing what each class leaves.” |
| 0:40–1:35 | **Getting unstuck**. Read the follow-up about a cost paid once. Expand its source. Point to the fresh-check entry in the live workspace if demonstrating it separately. | “The learner can ask an ordinary question before taking a test. The tutor first works through a stall example. When the learner asks again, it walks through several sales with a single stall fee. I can check the claim against the original brief. In development an earlier reply taught this rule incorrectly. Giving the tutor the full brief corrected the worked examples in this rerun.” |
| 1:35–2:20 | **A changed room**. Point to the changed constraint before reading the answer. | “Now only Print can use overflow. Its eighteen buyers fit. Eighteen times eight, less twenty-four, leaves 120 dollars. Clay still leaves 80. OwnIt checks that outcome locally. Agentaus assesses whether the explanation actually uses the changed constraint. These are two different pieces of evidence.” |
| 2:20–3:00 | **Where to stop**. Show the open scope question and delegated booking sheet. | “There is evidence for adapting the workshop decision. Explaining the limits of the estimate is still open. An AI can prepare the sheet while the user checks its totals. The summary keeps the original answer and the basis for each judgment. These were scripted responses. In two separate real Agentaus runs, we imported a scheduling function and a volunteer memo through the normal upload flow. I’d show those traces for the live import claim. Retention requires a later check.” |

For a live conversation, open the workshop from the last step. Let the person enter their own question and answer. The code case is available beside it. [Live workshop](http://127.0.0.1:4328/?workshop=1) · [Code case](http://127.0.0.1:4328/?example=1)

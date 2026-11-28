# OwnIt

OwnIt helps you manage **Understanding Debt**, the gap between what your AI-assisted work can do and what you can explain, predict or safely change. Bring a function, analysis or decision memo and say what you are responsible for. Learn the decision that matters, leave a check for work you delegate, and stop when your evidence covers your goal. When the work changes, reopen the original answer and see which decisions need a fresh check.

## Start with the three-minute demo

Open `docs/try/index.html` in a browser. If you are reading this on GitHub, use **Download raw file** on the linked page, then open the downloaded file. The standalone demo runs without installation, a server or a key. Switch goals, work through a fictional decision, and see what happens when evidence is set aside. The labels distinguish preset choices from historical Agentaus replies. [Standalone demo](docs/try/index.html) · [Three-minute speaking notes](docs/DEMO.md)

## Try your own work locally

Install Node.js 24 or later with npm. Extract the source ZIP if you received one, then open a terminal in the folder containing `package.json`.

```sh
npm start
```

The workspace provides the longer [workshop replay](http://127.0.0.1:4328/?demo=1) before you connect a key. For a first live session and a later return, use the [external trial guide](docs/EXTERNAL-TRIAL.md).

### Connect Agentaus to study your own work

Get an Agentaus API key from your account or the person providing your access. In the source directory, copy the example configuration file.

| Terminal | Command |
| --- | --- |
| Windows PowerShell | `Copy-Item .env.example .env` |
| macOS or Linux shell | `cp .env.example .env` |

Use these commands for a fresh install. If `.env` already exists, edit it directly. Fill in the value after `AGENTAUS_API_KEY=`, leave the key in that private file, then stop OwnIt with Ctrl+C and start `npm start` again. If you launched the managed Windows service, use `./scripts/stable.ps1 -Action Stop`, then launch the same revision again. See the [release instructions](CONTRIBUTING.md).

Refresh the [import page](http://127.0.0.1:4328/?import=1) in the same tab. An unsaved import stays in that tab through refresh and restart. **Clear draft** removes it. For a safe first live run, paste the bundled [fictional reading-room memo](experiments/final-import/reading-room.txt) and set a goal such as “Decide whether we can open after a volunteer drops out.”

1. **Pick a decision.** State your goal. OwnIt maps the governing rules and observed facts back to your sources. It can ask for a missing definition or flag conflicting authorities. Decide what to own, delegate or revisit. Select a short visit if you want a smaller step among comparable priorities.
2. **Work it through.** Ask for an explanation, prerequisite or worked example. You can start from the rule even when the material contains no sample inputs. Choose **Give me a case to reason through** for supplied inputs, or try your own example. Answer in ordinary language. Help on the current task is recorded as practice.
3. **Decide when to stop.** Inspect the actual answer, source, assumptions and review. An explanation can be enough for one goal. Adapting a decision requires evidence on changed conditions. You can question a judgment.
4. **Return when the work changes.** On the Workspace card for the saved work, choose **Add a revision**, or **Apply this to other work** for a different artifact. Inside a session, open **Compare with earlier work** or **View saved comparison** to reach the same options. The [revision replay](http://127.0.0.1:4328/?changes=1) shows how an earlier answer can still apply. A later voluntary check records its interval and whether you used help.

## Data and evidence

The server listens on loopback. Its default personal database is `.local/stable/ownit.sqlite` in plaintext. `OWNIT_DB` and `PORT` can select an isolated installation. Browser drafts stay in the current tab's session storage. The app reads uploaded code as text. Delete local sessions from the workspace and keep any backup copies private.

All live inference uses one Agentaus endpoint with model tools disabled. The local preview shows the actual user fields for each request. During import, you can authorize a source check and one map of the identical payload for up to three minutes. Later uses, including answering and tutoring, have their own previews. Local visit notes stay on the device.

In two synthetic comparisons, ordinary Agentaus chat identified the central rules and correctly explained which answer still applied after a revision. OwnIt links answers, assistance and source versions to the next learning action. Disputing or removing a linked answer can withdraw the derived evidence. The experiments used scripted answers and did not measure human learning. [Comparison and engineering evidence](docs/PRODUCT-ACCEPTANCE.md)

[Reviewer guide](docs/SHOWCASE.md) · [Project progress](docs/PROJECT-UPDATE.md) · [Feedback prompts](docs/FEEDBACK.txt)

## Development

`npm test` runs the Node and local HTTP checks. Install development dependencies with `npm ci` and use an installed Chrome for `npm run test:browser:v18`. That command replays saved provider responses. Browser suites for earlier workflows remain in `package.json`. [Contributions and release workflow](CONTRIBUTING.md)

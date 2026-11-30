# OwnIt

[简体中文使用指南](README.zh-CN.md)

[Screening snapshot · V1.8.1](https://github.com/ElliotCui1017/OwnIt/tree/a0e41ba2e833013c51cd4814d22e0c1dceed46b6)

[Finding decisions from natural language · results and limits](docs/DECISION-LOCATION.md) · [Language support](docs/LANGUAGES.md)

OwnIt helps you manage **Understanding Debt**, the gap between what your AI-assisted work can do and what you can explain, predict or safely change. Bring a function, analysis or decision memo and say what you are responsible for. Learn the decision that matters, leave a check for work you delegate, and stop when your evidence covers your goal. When the work changes, reopen the original answer and see which decisions need a fresh check.

## Learn an entire project ZIP

Open **Open project ZIP** on the home page. OwnIt builds a local project reading from the original documentation, definitions, imports and tests. Ask in ordinary language, continue the discussion and save your own explanation when you wish. Upload later revisions inside the same project to revisit earlier lessons and their sources. ZIP import uses Python 3.9+ and Node 24 with SQLite FTS5. Windows users can install an optional on-device Chinese/English tutor. Agentaus remains available with exact previews. [Getting started, checks and limits](docs/ZIP-TUTOR.md)

## Study a selected excerpt

Open the workspace and write the decision in your own words. Choose **Use an excerpt** if you have the material, or **Find material in a folder** if you still need to locate the rule. Both carry your question forward. To see an example first, choose **See a worked example**. When you pause, the workspace reopens the decision you last visited. **My evidence** links each saved answer to the original attempt. [Workspace](http://127.0.0.1:4328/) · [Browser observations and tradeoffs](docs/WORKSPACE-QUALITY.md)

## Find the rule in a folder

Describe a change, a surprising result or a responsibility. Compare source passages and choose the conditions that govern your outcome. The initial search stays local. You can add a clue or preview an optional goal-only request for Agentaus search terms. Save the passages you choose and open a separate sharing preview to study them. [Import a folder](http://127.0.0.1:4328/?scan=1) · [Study the running OwnIt source](http://127.0.0.1:4328/?scan=ownit)

## Learn the OwnIt project

In the running app, open **Projects → Learn the OwnIt project**. Start with the path of an import, then choose the responsibility you want to take on. Six units link public source lines to individual questions, sessions and evidence. You can also group your own saved work into a local path. [Open the local project](http://127.0.0.1:4328/?project=ownit) · [Source, experiments and limitations](docs/PROJECT-PATHS.md)

## Start with the three-minute demo

Open `docs/try/index.html` in a browser. If you are reading this on GitHub, use **Download raw file** on the linked page, then open the downloaded file. The standalone demo runs without installation, a server or a key. Select English or Simplified Chinese in the header, switch goals, work through a fictional decision, and see what happens when evidence is set aside. The labels distinguish preset choices from historical Agentaus replies. [Standalone demo](docs/try/index.html) · [Three-minute speaking notes](docs/DEMO.md)

## Try your own work locally

Install Node.js 24 or later with npm. Download and extract the source ZIP, or clone this repository. Open a terminal in the folder containing `package.json`. Install Python 3.9+ for ZIP import. [Download V2.0.0](https://github.com/ElliotCui1017/OwnIt/archive/refs/tags/v2.0.0.zip)

```sh
npm start
```

Open the address printed in the terminal. The default [workspace](http://127.0.0.1:4328/) and the [longer workshop replay](http://127.0.0.1:4328/?demo=1) both open before you connect a key. If port 4328 is occupied, set `PORT` and open the new address printed in the terminal. For a first live session and a later return, use the [external trial guide](docs/EXTERNAL-TRIAL.md).

Use the header language menu to choose English or Simplified Chinese for the interface. English is the default and supported language for new Agentaus responses. A scripted live trial used Chinese material and a Chinese answer with English AI output. When an English technical term is unfamiliar, choose **Help me understand → Unpack a term or sentence**, then add the term as written and ask in either language. The usual sharing preview shows your question and the learning language before you send. Simplified Chinese AI output is experimental. [Language support and validation](docs/LANGUAGES.md)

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

`npm test` runs the Node and local HTTP checks. Run `node scripts/check-reviewer-links.js` and `node scripts/build-static-demo.js --check` to verify reviewer links and the checked-in demo. Install development dependencies with `npm ci` and use an installed Chrome for `npm run test:browser:bilingual`. It checks language preferences, consent, failed-response recovery, past sessions and the offline demo using fixtures and saved responses. [Contributions and release workflow](CONTRIBUTING.md) · [GitHub Actions](https://github.com/ElliotCui1017/OwnIt/actions/workflows/quality.yml)

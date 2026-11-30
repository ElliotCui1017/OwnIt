# Working on OwnIt

Run the server with Node 24+. The runtime uses built-in HTTP, SQLite and fetch. Browser development tests use Playwright Core and an installed Chrome. The project owner defined the problem, learning goals, responsibility and acceptance criteria. Codex assisted with design, implementation, test cases, verification and documentation.

Keep the source evidence, learner input, hypothetical changes and model interpretation distinguishable. Preserve failed cases and old transcripts. Practice with help and independent application have different evidentiary value. Use isolated databases and synthetic materials for testing. Reuse saved responses when the question is about application behavior.

## Development and release

`main` is the long-term product branch. Verify changes against a disposable database and an extracted source distribution before promoting a revision to the managed host. The current release is `v2.0.0`. The V1.14.0 image remains available for rollback. ZIP analysis requires Python 3.9+ on PATH. [V2 project tutor](docs/ZIP-TUTOR.md). [Workspace review and verification](docs/WORKSPACE-QUALITY.md). Local versions `v1.13.0`, `v1.12.0`, `v1.11.0`, `v1.10.0`, `v1.9.1`, `v1.9.0`, `v1.8.1` and `v1.8.0` are managed rollback points. [Project import and release evidence](docs/DECISION-LOCATION.md)

For a source distribution, use PowerShell 7.4+ in a Git checkout. The packager selects committed source, examples, tests, experiments and the public reviewer documents. It excludes Git history, local environment files, personal SQLite databases, installed dependencies and internal delivery notes. Use a fresh destination.

```powershell
./scripts/package.ps1 -Revision HEAD -Destination ./OwnIt-source.zip
```

Extract to a new folder, run `npm test`, and start the service. The recorded workshop should open without a credential. Check the exact package and the intended audience before publishing. The project owner selects repository visibility, distribution terms and submission destination. The project source currently has no selected licence. Playwright Core is a development dependency. The V2 runtime includes the MIT-licensed Babel parser and uses the Python standard library. The optional model and inference binary are installed separately in the private local directory.

## One stable local service

From the long-term checkout on Windows, `./scripts/stable.ps1 -Revision HEAD` stages a committed image and serves it at 127.0.0.1:4328 using the checkout's `.local/stable/ownit.sqlite`. `-Action Status` checks the manifest against the listener. Starting the same revision reuses the process. A switch to another managed revision drains new writes, checks for in-flight requests and makes a verified database backup before stopping the old process. The launcher records the selected commit and checks the new host over HTTP. Keep the stable environment file in the checkout. A source ZIP can also run directly with `npm start`.

After changing credentials for the managed host, stop it explicitly and start the same revision again so the new process reads the configuration. Before restoring a saved database, stop the intended host or use a separate `OWNIT_DB` and a different `PORT` for verification.

To return to an earlier managed release with compatible storage, supply its commit to the same command. For a pre-manager release or an incompatible database, stop the managed host, choose the old source and start it on the same port with its own database or a separate verified backup copy. Use `node scripts/workspace-copy.js restore SOURCE NEW_DESTINATION` for copies. Never replace an existing personal database. The frozen screening demo can run independently.

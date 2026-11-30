# Learn from a complete project ZIP

Install Node.js 24 and Python 3.9+, extract the source and run `npm start`. Open the printed loopback address and choose **Open project ZIP**. The project opens with a local first lesson, coverage counts and a list of skipped files and unresolved imports. Read it without a key. [Local workspace](http://127.0.0.1:4328/)

To ask a live question, use your own Agentaus API key in the server's private `.env` and restart. Ask in plain English and choose your learning depth. OwnIt uses up to two Agentaus requests for a new question. The first previews the learner's question and a bounded catalog, and the second previews the selected excerpts. A follow-up can reuse the source selection and send one request. Use **Search across the project** when changing subject or looking for further evidence. [Key setup](../README.md#connect-agentaus-to-study-your-own-work) · [Recorded walkthrough](zip-review.html)

Code, paths, recent exchanges and the question can be sensitive. Check the exact data in each preview. You can cancel, turn off recent discussion sharing or exclude a file from the next request. Requests already sent reach Agentaus. Importing a ZIP, viewing the first lesson and using **Quick source reading** are local operations.

Tutor citations show the source path and line range for the selected project version. Open the source material to see its content fingerprint. The tutor can miss a relevant file or overgeneralize from an example. Check the cited range and use a fresh search if the deciding rule is absent. A model response requires a configured server key, an explicit preview approval and a finished Agentaus reply.

Save a note in your own words or, where an actual test contains a legible literal expectation, record a prediction before opening the original expectation. Upload an updated ZIP from within the same project. OwnIt retains previous versions, discussions and notes, and shows which referenced material still matches the original. Branches that depend on changed files may need a fresh review.

## Local analysis and limits

- The archive reader works on member bytes in a bounded subprocess. It skips linked or encrypted entries, hidden configurations, credential-like files and common build and dependency folders. Limits include a 96 MiB upload, 30,000 entries, 6,000 retained files, 640 KiB per file and 32 MiB of eligible source. Coverage includes the reasons for skipped files. The project is never executed.
- Babel analyzes JS, TS and JSX. Python uses the standard library AST. Other supported files are read as text. SQLite stores source, version hashes, syntax ranges, import references and the full-text index. Dynamic imports, externally supplied data, deployment behavior and some language features can remain unresolved.
- The tutor combines indexed text, documented terms, static imports and Agentaus query expansion. It sends bounded excerpts and binds the returned citations to the stored original ranges. The app can show an evidence gap. Correct source binding gives the learner a way to check an explanation, and semantic correctness still varies.
- Data and backups are local plaintext SQLite files. Excerpt sessions, evidence and pre-existing ZIP discussions reopen without regenerating their text. The controlled launcher makes a verified backup before switching a stable revision. [Releases and backups](../CONTRIBUTING.md)

[Screening evidence and limits](SCREENING.md) · [Historical V2.0.0 trials](../experiments/zip-tutor/results.md)

# Try OwnIt on one decision

Download the current source ZIP linked in the README. The original internship screening snapshot has its own permanent link there. You can open `docs/try/index.html` in a browser to try the preset workshop and see how an answer survives a revision. The static demo requires no account, installation, server or key. For a trial on your own work, use the local app.

## Start the local app

1. Extract the ZIP. Install Node.js 24 or later with npm, then open a terminal in the folder containing `package.json`.
2. Run `npm start`. Visit the [local workspace](http://127.0.0.1:4328/). The longer [workshop replay](http://127.0.0.1:4328/?demo=1) runs without credentials.
3. For live learning, obtain an Agentaus key. Copy `.env.example` to `.env` in the same source folder and fill in `AGENTAUS_API_KEY=` in that private file. Stop the server with Ctrl+C and run `npm start` again. Refresh the same browser tab. Use one local server at a time. If port 4328 is already in use, set another `PORT` for your trial and use the address printed in the terminal. [Setup details](../README.md)

## First visit

1. Pick one function, analysis or decision memo with a decision you genuinely need to explain or change. Use a short excerpt you have permission to share with Agentaus. Start at the [workspace](http://127.0.0.1:4328/). Write your question once. Choose **Use an excerpt** to paste it or **Find material in a folder** to find a passage. For a folder, compare the conditions in the candidate passages, save your chosen path locally, then open the unit you want to study. For an installation check, use the [fictional reading-room memo](../experiments/final-import/reading-room.txt).
2. Choose **Find my learning priorities**. Inspect the exact outgoing fields before approving. Uncheck related sources you want to leave out. During import you can allow the source check alone or also allow a map of the same material. Later tutoring and assessment have their own previews. If you cancel or restart, reopen the same tab for the draft.
3. Open the suggested decision. Note what you expect before asking for help. Open **Help me understand** and write where you got stuck. **Find the rule behind the result** adds a request to identify the rule, observations and missing information. Inspect the preview before sending. **Pause this visit** takes you back to the workspace, even before your first answer. Once ready, take a fresh check on changed conditions without help on that task. If you ask for help, record that choice. Keep the original answers and inspect the judgment’s source. Finish when the evidence covers your goal or when you have spent enough time for this visit.

## Return once when the work changes

Open the [workspace](http://127.0.0.1:4328/) in the same installation. On the saved work choose **Add a revision** for an edit, or **Apply this to other work** for a different artifact. Compare the result with the original. Open the earlier answer to decide whether it helps with the new decision. A voluntary return check is useful if you want to see what you can still explain without reopening the lesson.

Use the [feedback prompts](FEEDBACK.txt) to record where you struggled, what helped, what you could do in a new case, and what the app made harder. A later note can say which old evidence you used or why you did not come back. Keep the template privately. Share a condensed version with the person who invited you through the channel you already use. Include incomplete attempts and disagreements. There is no upload form or tracking in the demo. The live app stores its local records in SQLite and sends only the data approved in its Agentaus previews.

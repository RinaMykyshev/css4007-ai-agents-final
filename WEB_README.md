# StudyPilot web workspace

## Windows launch
1. Extract this archive to a normal folder.
2. Install Node.js 22+ if necessary. No npm packages or installation are needed.
3. Double-click `START_WEB.bat`, or open a terminal in this folder and run `npm run web`.
4. Open http://127.0.0.1:3000 in a browser. Keep the terminal open.

## Offline demo vs Live AI
Offline demo uses a scripted model, but runs the actual StudyPilot tools, state machine, permission checks and verification. It is not real LLM tool selection and should not be presented as such. Five selectable scenarios demonstrate planning, human approval, prompt injection, service failure and bounded execution. The data is synthetic. Demo is the default when no model is configured; it uses fixed scenarios. The separate rule-based planner has been removed.

For genuine model-selected tool calls, open the in-app model settings or copy your existing private `.env` from the original project's final folder to this project root (or copy `.env.example` to `.env` and configure your provider). Select **Live AI** and enter your own goal. Restart the server only when updating .env. The key stays on the server. Do not commit or share the .env. The server was tested offline; real provider access depends on your local configuration.

## Architecture
The browser sends a goal to the local Node server, which calls the original `runAgent` function with a streamed `Trace` implementation. Trace events are delivered as newline-delimited JSON; the UI displays observable actions, not hidden reasoning. A write approval waits for a decision from the browser (90-second timeout, denial by default); approved output is saved to an isolated run folder and may be downloaded. Trace export is available in the UI; complete run traces are also saved under `logs/`. The original agent can mark a plan completed when a requested save is denied; the web UI separately surfaces that write as blocked. The core agent and its tests are preserved.

This server is intended for a single local demonstration and binds only to 127.0.0.1; it is not a hosted multi-user production service.

Run `npm test` and `REQUIRED_WEEK=17 npm run validate` (on Windows PowerShell: `$env:REQUIRED_WEEK='17'; npm run validate`).

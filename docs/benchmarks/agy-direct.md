# Direct live learner test

13 December 2026 · Windows · AGY CLI 1.5.29 · gemini-4-neon-low

## Try it

Close other AXIOM windows. Double-click **AXIOM Live.cmd** in the built checkout or run `npm.cmd run start:live`. Look for **AGY · Live**. The backtick key opens the question box. Enter submits, Escape interrupts a pending turn and F11 toggles fullscreen. Each submission uses the signed-in CLI allowance and may make up to two extra requests for corrections. Opening the app alone does not submit anything.

Use ordinary practice questions. AXIOM sends the question, current live scene without timeline frames, cue IDs, recent context and any retry feedback to the signed-in CLI. The CLI can keep its own conversation history. The live scene persists in live-scene.json separately from Studio. A restart restores the scene. Recent dialogue lives in memory.

## Observed run

The Electron test entered a question through the learner console asking for the force triangle for 6 kN east and 8 kN up. AGY created three arrows and a right-angle mark. The resultant was 10 kN at 53.1° above east.

![Initial live diagram](agy-direct-1.png)

The follow-up reversed the vertical component. The same three arrow IDs remained, the two affected vectors became (0, −8) and (6, −8), and AGY added an angle arc. A third request was interrupted. Relaunch restored revision 2.

![Live follow-up](agy-direct-2.png)

This test used no operator, mock response, prewritten scene or manual command transfer. The first horizontal caption crowds the vertical arrow and some callout endpoints float away from their subjects. Preview checks visibility and declared constraints. It cannot establish the correctness of every explanation.

## Transport and limits

The desktop launches the official signed-in CLI per attempt in a fresh temporary workspace with an app-defined custom agent listing only finish, no inherited MCP, session permission denials and a narrow Windows environment. Only the desktop applies validated Studio commands. No HTTP operator is opened. The CLI still advertises a broad catalog on startup. The app checks agent, workspace, model and review mode, rejects unexpected stream events including tool steps and never supplies permission approvals. Stream rejection cannot prove that the CLI itself is isolated. Keep the original empty-catalog adapter separate. This mode is for trusted personal practice.

The current budget is 100 seconds per CLI attempt with a 110-second process guard, a 1 MiB stream ceiling and at most two corrected proposals. A malformed draft, obsolete turn or failed inspection cannot overwrite the displayed scene. A verbal clarification can leave it unchanged. The coach receives up to six recent turns. No provider-native resume is required. Escape stops local processing. Remote billing after interruption is unverified.

Run `node tests/live-desktop.mjs` for the offline failure checks. Add `--live` to spend real quota on the two-turn benchmark. Results can vary. The test uses an isolated app profile. See [headless transport](https://antigravity.google/docs/cli/headless/) and [custom agents](https://antigravity.google/docs/subagents/).

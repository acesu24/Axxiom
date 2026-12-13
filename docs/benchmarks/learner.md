# AXIOM learner view with Studio rendering

The learner mode opens the original AXIOM shell with its particle startup. A question entered through **Ask AXIOM** or backtick closes the prompt. An external coach can read it over loopback MCP and respond with editable scene commands and a short explanation. The general viewport draws in the same shell and projects notes near the model. When a saved scene is present, the learner view reopens it.

## Run the local coach

After installing dependencies and building, set `AXIOM_OPERATOR_TOKEN` to a random 32–128 character base64url token and run `npm.cmd run start:coach`. Use a native MCP client at `http://127.0.0.1:47831/mcp` with `Authorization: Bearer <token>`. Set `AXIOM_OPERATOR_PORT` to use another port.

1. Read the pending question with `coach_read`. It includes the question's turn ID.
2. Read the authored scene with `scene_inspect` and the latest drawn view with `scene_observe`.
3. Call `coach_respond` with the turn ID, scene `baseRevision`, validated `commands`, and short explanation `text`. An empty command list gives a text-only response.
4. Read `scene_observe` again to check the new revision and rendered result.

The learner mode accepts scene writes through a pending turn. The authoring workbench continues to support direct scene edits. Both read and write the same `studio-scene.json` in the application profile. The pending question and most recent reply belong to the running session.

## Verification

Run `npm.cmd run test:learner` after building. The Windows Electron test covers the particle startup, keyboard submission and prompt closure, attached floating labels, a camera follow-up, interruption, stale and duplicate responses, text-only replies, and a narrow viewport. It reopens the scene in the learner view after restart and then reads the same saved scene in the workbench. [Test](../../tests/learner-desktop.mjs)

For the recorded lesson, a simulated student entered five questions about the Margallos 2026 Statics suspended plate in Situation 5. Codex built the plate and cables, showed the location of A in a side view, added tension arrows, compared the signed z components from above, and drew the **3,117 N** resultant. Each answer was tied to a rendered revision. The recording captured the learner UI and used separate narration.

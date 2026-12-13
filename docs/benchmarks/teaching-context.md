# Teaching context across follow-ups · 12 December 2026

A coach can attach a goal, assumptions, important objects and constraints to the saved Studio scene. These fields travel with the scene through local recovery and history. The original learner interface stays unchanged.

## Coach workflow

Call coach_read with `{"includeContext":true}`. In addition to the pending question and previous reply, context includes the current revision, selected object ID when available, saved lesson and up to six recent accepted turns. Each turn contains the question, answer and up to twelve changes to quantities with matching names and units. Read scene_inspect and scene_observe for the full current model and view. The default coach_read shape remains available without the flag.

Include this command with the initial geometry and model in coach_preview. Place inspect last.

```json
{
  "op": "lesson",
  "lesson": {
    "goal": "Show how cone dimensions change at constant volume.",
    "assumptions": ["No material is added or removed."],
    "focus": [{"id":"pile","role":"Stockpile"}],
    "hold": ["volume"]
  }
}
```

- Hold captures full computed values and unit strings from the resulting model. The saved hold list contains name, value and unit. When authoring a replacement send names only. Values are compared within 1e-9 times the greater of one and the original magnitude.
- Focus preserves IDs. An object can be reshaped, sectioned or hidden. It cannot silently be deleted and replaced under the same ID. The app does not infer that two shapes represent the same engineering concept.
- Optional checks lists named model checks whose definitions must survive. The engine verifies them against the resolved geometry and values. These checks and held quantities apply to the committed result and sampled changed motion intervals.
- Omit the lesson command on ordinary follow-ups. To intentionally change constraints, explicitly replace the lesson and carry forward the goals and constraints that still apply. Use `{"op":"lesson","lesson":null}` to release the lesson. Clearing an active lesson requires an explicit release or replacement in the same batch.
- Clearing starts a new recent-turn list. Questions and answers stay in memory for the session. Do not copy personal information into persistent lesson fields. Cancelled turns, failed edits and private drafts add no history.

## Evidence

Run `node tests/cele-round.mjs --context` and repeat with `--narrow` after building. The scripted local MCP coach submitted all six [stockpile turns](stockpile.md) through private preview and single-use presentation in Windows Electron at 1500 × 900 and 900 × 900, with reduced motion. Both runs passed with no reported view issues.

At the section turn, an attempted edit changed the protected 4π m³ volume to 10 m³. Both preview and direct submission rejected it. The scene, pending turn and recent context were unchanged. The coach later explicitly added equal-volume and sum checks, then recovered the original 2 m radius from the earlier quantity change. The restored cone retained the split.

The [unit tests](../../tests/teaching-context.test.ts) cover replacement, invalid references, changed check definitions, a transient violation between matching endpoints, bounded memory and on-disk restoration without the transcript. Type checks, the build, 87 automated tests and windowed mock launch passed. This is coach-declared context. Free-text assumptions are descriptive, and the coach still decides when a student's question calls for a new assumption. Live AGY was skipped.

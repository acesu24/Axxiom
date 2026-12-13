# Automatic camera recovery · 12 December 2026

A coach can request bounded retries in the same [private preview](coach-preview.md). Add the following optional field to coach_preview alongside turnId, baseRevision, commands and text.

```json
{"recovery":{"fit":true,"orbit":true}}
```

End the commands with inspect. The first pass honors that inspection exactly. When a target is partially covered, clipped, small or outside, fit permits a second inspection with diagram framing. When a target remains partially or completely blocked, orbit permits a direction change. Explicit diagram:false and allowOrbit:false remain locked. An omitted recovery policy preserves the single attempt. No strategy is enabled twice. The limit is one original plus two private retries.

Only the final inspection command can change. Each retry runs the original verification again before rendering. The result includes attempts with strategy, status and reason, plus next.tool and next.action. The returned view belongs to the last attempt. Only ready results include a single-use previewId. Inspect the result and call coach_present to commit. The app does not submit a draft automatically.

| Result | Recommended next tool |
| --- | --- |
| Stale question or revision | coach_read |
| Verification failure | scene_verify after correcting the commands |
| Unavailable viewport | scene_inspect and restore the viewport |
| Locked angle, unresolved obstruction, label or pin | coach_preview after revising the explanation or framing |
| Ready | coach_present |

The policy preserves geometry, checks, camera coordinates, question and explanation. It never moves a load, changes a formula, unlocks a fixed pin, hides a blocker or authorizes an overlay. The coach still decides whether to cut or isolate a model and whether the chosen angle supports the lesson.

## Verification

Run `node tests/learner-desktop.mjs --preview` after building. Windows Electron, temporary profile, scripted local MCP coach, reduced motion.

- At 1500 × 900 and 900 × 900 the bearing was blocked by the panel. With recovery enabled a single preview call went from review to ready by orbiting. The observed published camera matched the reviewed camera. An explicit front lock prevented orbit.
- At 900 × 900 the two loader end blocks initially reported partial obstruction. Diagram fitting alone cleared both. Cancelling the ready preview prevented publication.
- A part inside a closed casing stayed unresolved after orbit. The result suggested a section and supplied no presentation ID. A missing target routed to scene_verify.
- The unit suite simulated repeated partial obstruction across all three attempts. The original commands and learner revision stayed unchanged.

This is deterministic feedback handling. It does not establish autonomous AGY reasoning or assess the student's understanding. Each renderer attempt has its own timeout. A failed draft can require a new coach decision.

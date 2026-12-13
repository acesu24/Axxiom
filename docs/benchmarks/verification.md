# Phase 10 · Engineering verification

The coach can now dry-run a proposed scene with `scene_verify` using the same baseRevision and commands as an edit. Read ok, message, revision, checks (final model names) and samples (interior times successfully checked). A failed constraint can also identify check, cue and fraction. Correct the proposal before sending it through coach_respond or scene_apply. Dry runs leave the scene, pending question, history and disk intact. Saving independently runs the same verification even when the coach skips the dry run. The dry run cannot guarantee that a later revision still matches, that a file can be saved or that the resulting image is legible.

## Authoring checks

Place checks alongside inputs, formulas and bindings in a model. The [pipe fixture](continuity.json) includes these examples.

```json
[
  {"name":"flow","left":[{"product":["A","V"]}],"right":{"quantity":"Q"}},
  {"name":"bore","left":[{"lengthOf":"diameter"}],"right":{"quantity":"D"}}
]
```

Add up to 16 named checks. Sum up to eight signed terms on the left, with one term on the right. Use quantity for a named input or derived value, product for two named quantities, value and unit for a constant, or lengthOf for an actual dimension or polyline in metres. For example, sum signed vertical force quantities against a zero in N. Choose eq (default), gte or lte and an absolute tolerance in the right term's units (default 1e-7). Duplicate names, unsupported units, incompatible dimensions and missing quantities fail validation.

The [unit table](../../src/shared/engineering-checks.ts) supports common length, area, volume, time, velocity, acceleration, flow, force, moment, pressure, angle and ratio units. Examples include mm and m, L/s and m³/s, kN and N, degrees and radians. Unit checks use declared term units. AXIOM does not infer every formula's dimensions, choose a physical law or prove that a coach's assumptions are correct. A consistent pair of incorrect equations can still pass. Prefer comparing a calculated value to separately derived geometry or a known invariant.

## Motion and recovery

The authoring engine checks the resolved model and cue endpoints. Before saving changed model intervals, the runtime checks tenths, intermediate input keys and midpoints between those times in saved and learner playback order. This gives 19 interior samples for the [bridge fixture](bridge-inputs.json). Static saved intervals are skipped on unrelated edits. Rendering still uses the existing fallback for invalid intermediate frames. Finite sampling can miss an error between samples and complex geometry may take longer to verify.

On Windows Electron with a scripted local MCP coach, the test inserted an incorrect gap term that vanished at both endpoints. At 25% of the motion AXIOM measured 1.2811 m on the vertical line against 1.9310 m in the formula. Both the read-only check and actual reply rejected the edit. The same question stayed pending at revision zero. The corrected batch passed all 19 interior samples and the learner replayed it at 1500 × 900 and 900 × 900.

Run `npm.cmd run check`, `npm.cmd test`, `npm.cmd run build` and `node tests/learner-desktop.mjs --inputs`. The [engineering tests](../../tests/engineering-checks.test.ts) also inject wrong pipe velocity, a mismatched diameter, unit errors and a singularity at 37.7% of a cue. They check signed force balance, moment conversion, stale revision rejection and preservation of the saved file and undo history. AGY was skipped.

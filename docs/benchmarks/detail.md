# Linked detail and comparison views

12 December 2026 · Windows Electron · scripted local MCP coach · reduced motion

The student asks to halve the outlet diameter and see both sizes up close. The coach saves the original outlet in a cue, edits D, then opens a detail view. The surrounding pipe, flow arrow, measurements and floating equation remain visible. At constant discharge of 0.4 m³/s, halving D from 1.2 m to 0.6 m reduces the area from 1.131 to 0.283 m² and increases mean speed from 0.354 to 1.415 m/s.

![Original outlet in cyan behind the smaller amber outlet](detail-overlay.png)

The learner can split the two sections and zoom both together. The two orthographic views share a scale and follow the main camera orientation. Both shapes are centered independently, so compare shape and orientation here and use the main scene for translation.

![Same scale comparison](detail-split.png)

A follow-up sets D to 0.9 m. The current area updates to 0.636 m² while the reference remains 1.131 m².

![Follow-up at 800 by 720](detail-small.png)

## Coach contract

Apply [the pipe model](equations.json) and then [the comparison commands](detail.json). The optional scene field and command use the existing v1 envelope. The detail object requires an existing solid ID and title. Omit reference for a single close-up. For comparison supply a saved cue ID containing the same solid ID. The optional quantity must exist in both models with identical unit strings. The coach chooses overlay or split as the starting mode. The reference follows the named cue, so recapturing that ID replaces the baseline. Close the detail with `{"op":"detail","detail":null}` before deleting its reference, or do both in the same transaction.

The learner display and private preview use the shared solid triangulation, cut and world transform. The inset uses comparison colors. The learner can change zoom and layout without writing history. Observe the current ID, mode and zoom in `scene_observe` under `view.views[0].detail`. A missing detail report prevents private preview approval. The main inspection still measures the main viewport. The inset requires an additional WebGL context and supports one solid at a time. Groups, notes, dimensions, particle clouds and arrows cannot serve as the detail subject.

## Verification

- TypeScript checks and build passed. Vite still warns about chunks above 600 kB.
- All 91 tests passed, including persistence round-trip, reference integrity and invalid command rejection.
- Ran `node tests/learner-desktop.mjs --detail` after building. Verified private preview, presentation, mode and zoom readback, unchanged stored scene after interactions, follow-up values and dismissal. Inspected idle and active screenshots at 1500 × 900 and 800 × 720.
- Launched with npm start in mock mode and ran `node tests/desktop.mjs` including fallback. Live AGY was skipped. This replay tests the harness with authored commands. It does not measure independent coach planning.

# Multiple controls in one learner scene

13 December 2026 · Windows Electron · scripted MCP coach · reduced motion

The learner asks to control the deck angle and water level independently. Cyan marks the deck tip and amber marks the water surface. The two inputs drive the same computed tip clearance. Each release saves a single verified adjustment.

![Deck at 24 degrees and water 0.85 m below the hinge](multi-start.png)

| Gesture | Deck angle | Water relative to hinge | Tip clearance |
| --- | ---: | ---: | ---: |
| Initial scene | 24° | −0.85 m | 2.96 m |
| Lift the deck | 43° | −0.85 m | 4.38 m |
| Raise the water | 43° | −0.10 m | 3.63 m |
| Lower the deck | 0° | −0.10 m | 0.10 m |
| Lower the water | 0° | −1.50 m | 1.50 m |

![Raising the water while the deck stays fixed](multi-water.png)

For this 5.18 m leaf the vertical clearance is 5.18 sin(θ) minus the signed water level in metres. The 0.75 m water rise removes 0.75 m of clearance. This model uses the tip as the measurement point. It does not determine vessel passage or safe operating limits.

![Both controls and the clearance at 800 by 720](multi-small.png)

## Coach interface

See [the commands](multi.json). The existing explore command accepts an optional additional array of up to three more controls. All controls require distinct input names, distinct labels and valid step sizes. Each may use a different [handle](handles.md) or a slider alone. A handle with `{"id":"levelTag","anchor":true}` follows a note's bound 3D anchor, including changes in object size and position. This keeps the water handle on the surface as the channel fills.

All controls share one scene revision. Only one gesture can edit it at a time. Dragging uses the other inputs at their committed values. A completed edit keeps the camera steady and refreshes the available paths. Use the sliders or their keyboard controls for precision when projections are close. The runtime rejects edits to hidden inputs, stale revisions and protected lesson inputs.

The viewport reports projected handles by input name and target ID in `views[0].handles`. The primary handle ID remains available for earlier clients. Private preview asks for review if a requested handle has no usable projection. Projection alone cannot prove a clear path at every possible combination of values.

With `includeContext:true`, `coach_read` includes the last six saved learner adjustments since the preceding accepted coach reply. Each contains its revision and up to twelve changed quantities. The latest is also in `adjustment`. This history is session-only. The saved model values and control definitions survive restart.

## Replay

Run `node tests/learner-desktop.mjs --multi` after building. The test loads [the bridge model](bridge-inputs.json), omits the decorative lamps and four trim strips, then appends [the two controls and camera](multi.json). The original wide shot flagged small parts and partial deck occlusion. The closer view inspects the channel and both measurement pins. The revised private preview returned ready and the test presented that exact draft.

The replay checks both handle IDs, four successive edits, independently calculated clearance, unchanged timeline, the two-step coach readback and restart. Idle and active views were inspected at 1500 × 900 and 800 × 720. Two controls were tested in Electron. The four-control limit was tested at the schema and model level. Live AGY was skipped.

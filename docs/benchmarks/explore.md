# Learner-controlled dimensions

13 December 2026 · Windows Electron · local scripted MCP coach · reduced motion

The student asks to vary the pipe diameter. The coach provides a floating slider. The learner can drag, use the arrow keys or jump to either end with Home and End. The cyan reference stays at 1.2 m. At constant discharge of 0.4 m³/s, increasing the outlet diameter increases area and reduces mean speed.

| Outlet diameter | Area | Mean speed |
| --- | --- | --- |
| 0.60 m | 0.283 m² | 1.415 m/s |
| 0.90 m | 0.636 m² | 0.629 m/s |
| 1.20 m | 1.131 m² | 0.354 m/s |

![Dragging the outlet diameter to the midpoint](explore-drag.png)

![Returning to the minimum on an 800 by 720 window](explore-small.png)

## Authoring

Concatenate [pipe model](equations.json), [comparison](detail.json) and [exploration](explore.json) in one coach response. The optional v1 scene field uses the following command.

```json
{"op":"explore","explore":{"name":"D","label":"Outlet diameter","step":0.01}}
```

Choose a model input with finite minimum and maximum. The positive step must reach both endpoints and the current value in at most 10,000 intervals. Give the control a short label. Model units carry through to the readout. A lesson cannot hold the exposed input fixed. Remove the control with `{"op":"explore","explore":null}` when replacing the model or moving to a value outside its increments. Clearing the scene removes the control.

## Behavior and evidence

The renderer previews local edits using shared scene validation. Preview frames stay out of coach reports and history. On release, a narrow IPC call supplies only revision, input name and value. The runtime reconstructs the edit, retains the inspection targets and runs the existing verification and persistence path. Failure restores the saved scene. The control is disabled during pending questions and playback. Each keyboard change is its own edit.

After a saved adjustment the previous caption clears. The next `coach_read` with `includeContext:true` can report the latest adjustment on this revision and up to twelve changed quantities with matching units. That summary lives in memory. The scene, slider and saved reference persist across restart.

Run `node tests/learner-desktop.mjs --explore` after building. The replay checks private preview, a real pointer drag, live area and speed before release, a single saved revision, coach readback, rejection of an unexposed input, keyboard edits, pending-turn protection, a follow-up and restart. Idle and active views were inspected at 1500 × 900 and 800 × 720. Live AGY was skipped.

One input can be exposed at a time. The slider operates on authored parameters. Free dragging of arbitrary mesh vertices is outside this feature. Authoring a range does not prove every value is physically meaningful. Provide model checks and choose ranges appropriate to the lesson.

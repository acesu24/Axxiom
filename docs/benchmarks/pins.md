# Annotation visibility · 12 December 2026

A coach can request up to eight distinct anchored notes on the current revision. Lock precise positions such as load application points. Permit a nearby visible surface only when the label describes the whole object.

```json
{"op":"inspect","targets":["pile","cap"],"diagram":true,"pins":[{"id":"volumeLabel","surface":true},{"id":"tip"}]}
```

After the camera settles, read `scene_observe` and check `view.views[0].inspection.pins` separately from text visibility. A pin can be clear, blocked, moved, outside or unavailable. A blocked or moved result includes the original blocker. A moved result also includes the presentation point in world coordinates. A new edit expires the request. Authored geometry, anchor, camera and following revisions stay intact.

The renderer casts a ray to the authored point against visible, nondecorative mesh surfaces with opacity at least 0.5. It can use a nearer face on the same object. For a different blocker it tries up to 40 nearby directions, requiring the intended owner to be the first hit and checking four surrounding rays for marker clearance. A failed search leaves the pin fixed. No other object's face can be substituted.

## Matched views

We deliberately rotated the [stockpile](stockpile.md) at the equal-volume step so the cap covered the base label's attachment. The label text stayed visible in both modes. The locked pin reported the cap as blocker. Allowing surface placement moved the pin to the exposed lower piece. The tip stayed clear. The next turn restored the original radius and expired inspection of the two pins.

| Locked | Surface placement |
| --- | --- |
| ![Base pin projected on the cap](pin-fixed.png) | ![Base pin on the lower piece](pin-surface.png) |

Windows Electron with temporary profiles and scripted local MCP coach, reduced motion, 1500 × 900 and 900 × 900. Run `node tests/cele-round.mjs --fixed` and `node tests/cele-round.mjs --surface` after building. Repeat each with `--narrow`. All four six-turn runs passed. Saved objects, model, authored and observed camera matched between modes at both sizes. The build, type checks, 76 tests, mock desktop test with fallback and windowed mock npm start passed. AGY was skipped.

Pin checks are opt-in. This is a geometric estimate. Thin lines, particles, faint meshes and labels drawn in the DOM are outside the mesh test. A line connecting a label to its pin may still cross other geometry. The system cannot choose whether a precise teaching location may move on the coach's behalf.

# Coordinated input animation · 12 December 2026

A student asks how the distance from the drawbridge tip to the water changes when the bridge pauses but the water keeps rising. The [coach commands](bridge-inputs.json) attach two independent input tracks to the second cue. One sets angle in degrees, the other water level in metres relative to the hinge. A six-second illustration shows three phases of motion and a hold.

| Closed | Raised to 42° |
| --- | --- |
| ![Closed deck and 1.30 m gap](inputs-0.png) | ![Raised deck and 4.47 m gap](inputs-5.png) |
| **Same angle, higher water** | **Lowered partway** |
| ![Raised deck and 3.97 m gap](inputs-7.png) | ![Deck at 24 degrees with a 2.96 m gap](inputs-10.png) |

The tip follows a circle of radius 5.18 m about the hinge. At each sample the vertical line starts at the moving tip and ends at the water surface. The displayed distance is 5.18 sin(θ) minus water level, with degrees converted to radians. From 3.0 to 4.2 seconds the water rises from −1.00 m to −0.50 m. The gap falls by 0.50 m even though the deck angle holds. This is a kinematic example with prescribed water levels. The tip gap does not measure vessel clearance across the span.

## Authoring

Use the same model definition at adjacent cues. Change input values with set. On the arrival cue, add inputTracks such as this one.

```json
{"op":"cue_capture","id":"end","label":"Lower partway","durationMs":6000,
 "inputTracks":[{"name":"angle","keys":[{"at":0.2,"value":0},{"at":0.5,"value":42},{"at":0.7,"value":42}],"easing":[0,1]}]}
```

The previous and destination snapshots supply values at 0 and 1. Give up to eight distinct input names with up to twelve strictly increasing intermediate times each. Times are fractions of the cue duration. Repeat a value to hold. Easing supplies two normalized cubic control values per segment. Omit it for linear interpolation. Inputs without tracks retain linear timing. All inputs are sampled together before the model resolves. Bindings take precedence over ordinary object motion on the same field.

Use R to replay, K to pause or resume, and the arrow keys to step through the clip in tenths. The original saved state stays intact. Invalid names, duplicate tracks, invalid limits and incompatible models are rejected. A bad intermediate formula or shape can still cause the sampler to fall back to the previous cue. Independent input timing does not solve differential equations or infer physical laws.

## Verification

The [automated test](../../tests/input-tracks.test.ts) sampled 101 times in reverse order and independently compared geometry, water bounds and labels against the expected values. 78 tests, type checks and build passed. Windowed mock npm start launched. Windows Electron with a scripted local MCP coach ran the actual learner via `node tests/learner-desktop.mjs --inputs` after building. The test checked three live labels at five times each at 1500 × 900 and 900 × 900, then confirmed the saved scene was unchanged. AGY was skipped.

# Direct spatial manipulation

13 December 2026 · Windows Electron · local scripted MCP coach · reduced motion

The student can grab a glowing ring on a dimension or moving object. The dotted line follows the available movement. Dragging previews a change to the coach's chosen input. Release saves a verified edit, Escape cancels, and the arrow keys move one increment when the handle has focus. The slider remains available for precise adjustments.

## Narrowing pipe

![Handle at the upper diameter endpoint](handle-pipe.png)

The [pipe model](equations.json) and [saved cross-section](detail.json) use the first command in [handles.json](handles.json). The upper endpoint moves by half the diameter change because the outlet grows on both sides of its center. The model controls this relationship. At a 0.6 m diameter the area is 0.283 m². Dragging to 1.2 m previews 1.131 m². The original section stays fixed.

## Rotating drawbridge

![Before lifting the bridge](handle-bridge.png)

Apply the second example command after [bridge-inputs.json](bridge-inputs.json). The handle sits on the bridge leaf at a local point 5.18 m from the hinge. The student pulls the deck tip upward along the projected arc. The water level stays at −0.85 m relative to the hinge.

![Dragging to 43 degrees along the model trajectory](handle-lift.png)

The measured tip clearance rises from 2.96 m at 24° to 4.38 m at 43°, consistent with 5.18 sin(θ) + 0.85 m. The saved timeline stays unchanged.

![Raised bridge at 800 by 720](handle-small.png)

## Contract and limits

The optional v1 field `explore.handle` takes either a dimension ID and an endpoint named `from` or `to`, or an object or group ID and a local XYZ point. Use a visible target whose position changes with the exposed input. An object point follows its transform and its ancestors. For changing dimensions use a bound endpoint. A point on a stationary transform does not follow mesh deformation automatically.

AXIOM samples up to 26 input positions, including the current one, and projects them using the active camera. The nearest path segment gives a candidate value. The existing slider snaps it to the authored step. Preview and commit use the same bounded model and verification path as [slider exploration](explore.md). The viewport reports the projected handle ID. A private preview requests review when a requested handle lacks a usable projection. A clear, single-valued path works best. Overlapping projections and very tight bends can be ambiguous. A short, stationary or unavailable path leaves the slider available. Depth occlusion of the overlay is not measured.

One parameter drives the gesture. The coach supplies the binding, range, step and handle. This build does not infer constraints from arbitrary meshes.

## Verification

Run `npm run check`, `npm test`, `npm run build` and `node tests/learner-desktop.mjs --handles`. All 96 automated tests passed. The desktop replay covered a private pipe preview, label clearance, cancellation, pointer release, keyboard adjustment, the bridge arc, independent water level, calculated clearance and lowering the bridge at 800 × 720. Idle and active views were inspected at 1500 × 900 and 800 × 720. Vite still reports a chunk above 600 kB. Live AGY was skipped.

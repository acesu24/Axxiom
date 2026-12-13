# Globe to Studio

In the learner view the initial visual answer uses all 10,500 points of the original globe. The renderer freezes their current phase and projects them through the live camera. The projected principal axis and aspect ratio steer the paths and blend a vortex into a traveling wave. An optional coach path replaces this automatic route. Lines arrive first, followed by surfaces, Studio labels and the floating explanation. The nominal duration is 2.75 seconds.

The sampler walks visible Three.js mesh triangles and lines in the first displayed camera pose. It assigns particles by projected area and line length. It skips decorative grids. The transition uses one instanced draw on the original globe renderer. It does not alter model geometry or calculated values.

A new subject with no shared visible model IDs starts from the previous model. Keeping at least one such ID preserves continuity for camera and geometry edits. A reused ID can suppress the effect even on a large shape change. A saved scene, reduced motion or an unavailable particle renderer skips the effect. A resize or superseding revision releases the animation resources. The sampler can include occluded surfaces, so visibility and engineering measurements belong to the final Studio render.

## Directing a visual answer

Use the existing coach_respond tool. For a whole new subject, an optional flight object supplies 2–16 normalized screen points. The center is [0,0], positive Y points up and the bounds are ±1. The renderer samples a smooth spline, fans out the particles, and converges on the model. Duration accepts 800–6,000 ms and spread accepts 0.02–0.32. Omitting flight lets the projected model determine the motion.

For example, use this fragment in a response with the current turnId, baseRevision and explanatory text.

```json
{
  "flight": { "path": [[-0.6,-0.5],[0,0.6],[0.7,-0.2],[0,0]], "durationMs": 2100, "spread": 0.14 },
  "commands": [
    {"op":"clear"},
    {"op":"add","object":{"id":"tube","label":"Pipe","geometry":{"kind":"tube","outerRadius":0.7,"innerRadius":0.42,"length":3}}},
    {"op":"cue_capture","id":"closed","label":"Whole pipe","durationMs":100},
    {"op":"cut","id":"tube","cut":{"axis":"y","offset":0,"keep":"negative"}},
    {"op":"cue_capture","id":"open","label":"Section","durationMs":1400}
  ]
}
```

Capture at least two distinct cues in the same reply. Each duration after the first controls travel from the preceding pose. A scene holds up to 16 cues. End on the intended saved pose. Transform, camera, visibility, opacity, color and compatible cut changes interpolate using Studio. Topology edits can step between cues. Press Escape to skip. Restoring a scene opens its saved pose. The path and playback order belong to the reply and saved cues remain available in Studio.

## Verification

Run `npm.cmd run build` and `npm.cmd run test:learner` on Windows. The Electron test uses a local MCP client. It checks the particle stages on a plate and a hollow pipe, camera continuity, a narrow viewport, reduced motion, floating notes, stale responses and reopening the saved scene. Timings count animation callbacks and do not measure monitor refresh or GPU presentation.

The manual learner exercise used the Margallos suspended plate, an overhead camera follow-up and a pipe cutaway with flow arrows. The two subject changes used the same renderer. The overhead request kept the plate and changed only its camera.

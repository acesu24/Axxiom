# Visual inspection and camera correction

The coach names the geometry that matters for the current question. AXIOM checks those objects against the current viewport, plans a camera adjustment if necessary and measures the resulting view. The coach can read the result through `scene_observe`. The learner keeps the same scene, object IDs, parameters and annotation anchors.

## Example · a bearing behind a support

| Front view requested | A change of angle allowed |
| --- | --- |
| ![Front support hiding an amber bearing](inspection-front.png) | ![Both objects visible after changing the viewing angle](inspection-repaired.png) |

In the final 1500 × 900 learner run, the 256 × 115 depth mask measured zero visible bearing pixels from the front and 768 after the angle changed. Clear bearing samples increased from 0/9 to 9/9. The counts depend on the viewport and orientation.

The second reply uses the reported blocker and affected ID. The only new command is `inspect` with `allowOrbit` enabled. No object changes position or visibility. The coach provides no replacement camera coordinates.

To repeat the example from a blank Studio scene, submit the following batch in **Commands**. The initial camera deliberately places the two parts on one sightline.

```json
[
  {"op":"add","object":{"id":"screen","label":"Front support","finish":"concrete","position":[0,0,1.55],"geometry":{"kind":"box","size":[2.4,2,0.55]}}},
  {"op":"add","object":{"id":"bearing","label":"Rear bearing","finish":"steel","color":"#ffaf55","position":[0,0,-1.55],"geometry":{"kind":"cylinder","radius":0.82,"length":1}}},
  {"op":"camera","camera":{"eye":[0,0,8],"target":[0,0,0]}},
  {"op":"inspect","targets":["screen","bearing"]}
]
```

When the student wants to look behind the support, submit this follow-up.

```json
{"op":"inspect","targets":["screen","bearing"],"allowOrbit":true}
```

## Rules for a coach

- Append `inspect` to a batch in `coach_respond` or `scene_apply`. Select 1–8 distinct IDs for existing geometry or dimensions. Select a group's members instead of the parent. Notes have separate layout checks.
- Omit `allowOrbit` to preserve direction for sections, projections and other angle-sensitive explanations. AXIOM may center or change distance. Use `allowOrbit:true` when an oblique view is acceptable. Omit the entire command to preserve an intentional crop.
- Use the same scene revision and turn safeguards as other edits. Wait for a matching `view.revision`, then inspect `view.views[0]`. The top-level camera is authored. The nested camera is the actual rendered pose. If exact continuity is important, copy that nested camera into the next edit.
- A focus request is saved with its revision. A new authored edit clears it unless that edit includes a new request. Restoring the saved scene runs the check for the current viewport. Authored animation frames and comparison views keep their own cameras. Replaying the final model enables inspection again.
- Resize triggers a fresh fit unless the user has taken control by dragging or zooming. A camera adjustment does not create extra history entries, alter measurements, reveal deliberately hidden objects or grant the coach additional write access.
- When feedback still lists a blocker, choose an appropriate cutaway, isolate a part or ask which perspective would help. Preserve the requested section orientation. Do not claim that visibility establishes understanding.

## Reading the evidence

| Field on the rendered view | Interpretation |
| --- | --- |
| `warnings` | Optional list of outside, clipped or small bounds and measured label overlap or clipping. These checks do not require a focus request |
| `inspection.before` | Issues estimated at the authored pose, with a blocker ID when available |
| `inspection.action` | `unchanged`, `reframed`, `orbited` or `manual` |
| `inspection.remaining` | Findings at the displayed pose. Partial or blocked means some or all tested rays encounter another opaque mesh. Hidden, outside, clipped, small and unconfirmed are distinct states |
| `inspection.samples` | Sightlines tested and clear for each target. Up to nine sites are chosen on the rendered geometry |
| `inspection.raster` | Optional width, height and per-target visible pixel counts from a depth-tested offscreen pass. The longest side is at most 256 pixels. Only opaque meshes participate. No image bytes are sent through MCP |

The planner uses world-space bounds and a finite set of camera directions. It prefers a gap between previously obstructing parts when possible. A trial view is rejected if its eye lies inside a non-target opaque object's bounding box. This conservative rule can reject a valid view through a void. The score cannot anticipate every useful angle.

The mask is a second check on the resulting view. A nonzero count confirms some opaque geometry reached that small render. It does not measure contrast, text comprehension, transparency or the fraction of the object visible. A thin feature may vanish at reduced resolution. Particles, lines, HTML labels, glow and the surrounding environment are excluded. Label checks use actual DOM rectangles and additional vertical placements for crowded anchors. Labels can still cover important geometry or collide with other interface elements.

## Verification

[Planner tests](../../tests/view-inspection.test.ts) cover offscreen, small, cropped, occluded, hollow, hidden and enclosed targets, transparent context, persistence and revision expiry. [Learner walkthrough](../../tests/learner-desktop.mjs) uses real Electron, WebGL and a deterministic authenticated local MCP client. It checks the locked view, permitted angle change, pixel counts, close-up recovery, narrow layout, manual zoom, unchanged authored objects and eleven notes sharing an anchor. Live AGY reasoning is outside this test.

[Close-up after fitting](inspection-fit.png) · [Narrow viewport](inspection-narrow.png) · [Implementation](../../src/shared/view-inspection.ts) · [Pixel check](../../src/renderer/visibility-mask.ts)


The [Studio operator test](../../tests/studio-operator-desktop.mjs) reads an outside warning for a distant object, asks to inspect its ID and checks that the depth mask contains visible pixels without modifying the authored camera. TypeScript, 71 automated tests, the production build and the learner, Studio and operator desktop runs passed on Windows. The build still warns about bundle size. An earlier stressed run skipped a formation phase. The animation now caps progress per frame to preserve the sequence after a stall.

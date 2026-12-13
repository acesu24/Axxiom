# Reusable drawing in Scene Studio

Scene Studio composes these objects through the same scene document. A follow-up can change a cut, update a curve, rescale the arrows, or replace the plotted samples with a `geometry` edit on the existing object ID.

## Walkthrough

| Student request | Studio edit | Evidence |
| --- | --- | --- |
| “Can you cut the box girder at an angle so I can see both hollow cells?” | Extrude one polygon with two internal loops. Enter the local normal `[1, 0, 2]` and retain the negative half at an offset of 0.58 m. | [Girder cross section](studio-oblique-girder.png) |
| “What would that same cut look like through the soil?” | Apply the identical `cut` command to the topsoil, sand, and clay objects. Their shared lateral frame and the normal's zero Y component keep the cuts aligned across the layers. | [Layered soil cross section](studio-oblique-soil.png) |
| “Where might seepage move? Make the arrows easier to compare.” | Draw an illustrative path from control points, place discrete vector samples beside it, and change their display scale from 0.9 to 1.15 m per mm/s. Sample positions and velocities stay fixed. | [Curve and vector field](studio-seepage-curve-field.png) |
| “Show hydraulic head over distance.” | Map illustrative observations into fixed distance and head ranges, label both axes with metres, and reopen the scene after restarting Studio. | [Hydraulic head plot](studio-hydraulic-head-plot.png) |

## Scene data

The inspector supports axial and custom plane normals. Profile coordinates are entered one `x, y` pair per line. In the holes field, a blank line starts a new loop. Each hole must sit strictly inside the outline and remain separate from the other holes.

This command changes a solid with the ID `girder` and works for a box, cylinder, tube, or profile. The normal is local to the object. Studio normalizes it before applying the offset. The negative side retains points whose projection onto the unit normal is at or below the offset.

```json
{ "op": "cut", "id": "girder", "cut": { "normal": [1, 0, 2], "offset": 0.58, "keep": "negative" } }
```

To add data and path objects through the Commands panel or `scene_apply`, put one of these geometry shapes inside an `add` command's object. A curve uses centripetal Catmull–Rom interpolation in metres. Plot data must stay inside both axis ranges and have increasing X values. Set `allowJumps` for a vertical step defined by a pair of points with the same X. A field uses the same display scale for every vector. Plot width and height are in scene metres.

```json
[
  { "op": "add", "object": { "id": "path", "label": "Sketch path",
    "geometry": { "kind": "curve", "points": [[0, 1, 0], [1, 0.45, 0], [2, 0, 0]], "samples": 48 }
  } },
  { "op": "add", "object": { "id": "head", "label": "Head by distance", "position": [3, 0, 0],
    "geometry": { "kind": "plot", "width": 3, "height": 1.5,
      "x": { "label": "Distance", "unit": "m", "min": 0, "max": 3 },
      "y": { "label": "Head", "unit": "m", "min": 0, "max": 2 },
      "points": [[0, 1.9], [1, 1.25], [3, 0.6]]
    }
  } },
  { "op": "add", "object": { "id": "field", "label": "Velocity arrows",
    "geometry": { "kind": "vectorField", "unit": "mm/s", "scale": 0.8,
      "samples": [{ "position": [0, 0, 0], "vector": [0.8, -0.3, 0] }, { "position": [1, 0, 0], "vector": [1.1, -0.35, 0] }]
    }
  } }
]
```

## Verification

Run `npm run build` followed by `npm run test:studio` to reproduce the walkthrough in Electron on Windows. The screenshots come from this test. Numerical fixtures check oblique cap area and winding, retained volume, empty tube bores, valid hole boundaries, fixed plot ranges, and proportional arrow lengths. The seepage examples use illustrative inputs. [Desktop test](../../tests/studio-desktop.mjs) · [Solid tests](../../tests/studio-solids.test.ts) · [Drawing tests](../../tests/studio-drawing.test.ts)

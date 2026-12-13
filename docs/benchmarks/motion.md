# Directing motion and choosing surfaces

The learner and the Studio timeline use one sampler. Give the same object an ID across two or more captured cues. Set tracks on the **arrival** cue. Omit tracks for ordinary linear travel and shortest-path rotation. The existing particle path in [Globe to Studio](swarm.md) controls entry into a subject separately.

## Directing the coach

This example fragment belongs in the commands array of a coach response. It assumes a solid named carrier already exists. The carrier moves along a cubic Bézier arc during the middle of the interval while turning once around its own Z axis.

```json
[
  {"op":"style","id":"carrier","finish":"steel","color":"#79adce"},
  {"op":"cue_capture","id":"start","label":"Start","durationMs":100},
  {"op":"transform","id":"carrier","position":[4,0,0]},
  {"op":"cue_capture","id":"arrive","label":"Arrival","durationMs":3000,
   "tracks":[{"id":"carrier","window":[0.1,0.9],"easing":[0,1],
              "handles":[[0,3,0],[4,3,0]],"spin":{"axis":"z","turns":1}}]}
]
```

* Each track targets one object or assembly. Use distinct IDs. A window is an increasing pair of fractions from 0 to 1. Before and after it the object holds its corresponding pose.
* Easing supplies two progress controls between 0 and 1. The endpoints of the cubic are 0 and 1. Use [0,1] for a smooth start and stop.
* Handles are the two intermediate control points in the parent's coordinate frame, measured in metres. Spin adds up to 12 signed complete turns around a local axis. Move an attached label by animating its anchor target.
* Geometry commands interpolate box sizes, cylinder and tube dimensions, profile extrusion lengths, arrows, matching curve and polyline control points, and matching plot and vector samples. Keep point order and count stable. Keep plot axes, field scale and units consistent. Capture topology changes separately.
* Timing and deformation are illustrative. A water surface, cable or rotating part follows authored data. The motion does not solve a flow or structural dynamics problem.

## Reviewing a lesson

With the question prompt closed, **R** replays the latest animated answer. **K** pauses or resumes. The arrow keys pause and step by one tenth of the clip. **Esc** restores the final model. Playback does not create new saved revisions. A new scene replaces the previous replay. Reduced motion goes directly to the final pose.

## Choosing surfaces

Choose Surface finish in Studio or pass finish on an add object's properties or a style command. Steel uses luminous bands, concrete uses a point lattice, timber uses parallel courses and water uses curved contours. Signal marks highlights and satin is the default. Use opacity separately for transparent water. Section cuts have amber hatching. Colors are interpreted as tints. [Visual language](visual-language.md)

## Reproducible checks

Run `npm.cmd test`, `npm.cmd run build`, `npm.cmd run test:learner` and `npm.cmd run test:studio`. The [bridge exercise](../../tests/bridge-motion.mjs) is made of ordinary commands. The water rises from a fixed base, the leaf rotates later, and an annotation follows the tip. The fixture demonstrates visual timing and materials. It is a schematic model with illustrative dimensions.

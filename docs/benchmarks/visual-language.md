# AXIOM visual language

The learner and Studio render the same model with shared surfaces, edge lighting and label placement. A new coach-created object inherits the style without extra commands. The idle globe, the scripted section and the horizon share the same color family. The bridge is an ordinary test scene, with no rendering code keyed to its subject, label or object IDs.

## Guidance for a coach

Start with the geometry, scale and relationships. Use the default satin finish for unclassified shapes. Use steel for members, concrete for supports, timber for decks, water for a liquid volume and signal sparingly for a marker. Set opacity explicitly when students should see through a volume. Use the same IDs and finishes across follow-ups.

- Cool contours and luminous points identify structure. Warm strokes mark sections, highlighted details and authored amber objects. The shader interprets the input color as a tint. It leaves the stored value unchanged. Label any category whose meaning depends on color.
- Use a note with an object anchor to track a moving part. The renderer draws the leader and pin. Use short labels and inspect the view after a camera change. Keep the explanation in the floating reply.
- Use a dimension for distance, a plot for numeric data and a vector field for scaled samples. Include units. An arrow's geometry encodes its magnitude and direction. Decorative bands and water contours move with the clip clock and do not encode speed, discharge or another physical result.
- Reuse the same scene when a student asks to look closer. The material patterns live in object coordinates. Pause and step through a clip to check moving annotations.

## Rendering and verification

[Surface patterns](../../src/renderer/surface.ts) distinguish materials using density, line direction and hue. [Radiance](../../src/renderer/radiance.ts) composites the model separately from the environment and text. [Callouts](../../src/renderer/callouts.ts) project notes to screen-size pins and choose placements with a penalty for overlap. Crowded views may still need a different camera or fewer notes.

Run `npm.cmd run build`, `npm.cmd run test:learner`, `npm.cmd run test:studio` and `npm.cmd run test:desktop` on Windows. The learner exercise renders the [bridge commands](../../tests/bridge-motion.mjs) at 1500 × 900. Compare the closed, 60% and raised views against the same poses from commit 2dcc9e3. Check the hinge, moving tip, water boundary and deck clearance. Inspect Studio's pipe cut, vector field, plot and comparison view separately. Check that the student can see the same values with reduced motion.

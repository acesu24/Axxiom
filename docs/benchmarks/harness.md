# Live harness review · 13 December 2026

Windows Electron with AGY CLI 1.5.29 and gemini-4-neon-low. Each original question started in a blank profile at 1280 × 720. No numbers, diagrams or topic-specific commands were supplied by the test. The model selected the illustrated cases. These questions live in the evaluation script only.

## Generation results

| Question | First run in this phase | Rerun after preview and prompt changes |
| --- | --- | --- |
| can you show me what happens in weirs | Failed after 3 attempts, obstruction and a small arrow | 2 attempts, 61.6 s |
| show me how resultant work | 1 attempt, 27.1 s | 1 attempt, 23.3 s |
| Why does a tangent tell me the slope of a curve? | Failed after 3 attempts, small and overlapping markers | 1 attempt, 33.4 s |
| Why does water push harder at the bottom of a tank? | 1 attempt, 26.2 s | Replayed locally |
| Why is a deeper beam harder to bend? | 2 attempts, 41.3 s | Replayed locally |

Times add the provider and private preview attempt durations through commit. They exclude the learner transition. The earlier [two-question benchmark](natural-questions.md) recorded 89 and 67 seconds. The latest examples finished sooner, but prompt content, provider load and model output vary. Three of five questions passed in the first run and three of three in a targeted rerun. Do not treat that as a general success rate. The build still depends on a remote model for new explanations.

## What was checked

The coach can emit a compact draw command. AXIOM expands it locally into an object and an optional anchored label. When the default midpoint of a vector is used, generated bindings move the pin with the vector. Changes still pass the complete Studio schema, model checks and private preview. Projection tests consider nearby solids, sampled arrow shafts, other labels, handles and leaders. Crowding remains possible. A close-up may be necessary for collinear vectors or nearly coincident points.

The renderer measures partly obscured targets alone and in context. A partial ray warning can be resolved only with at least 100 silhouette pixels, at least 98% of those pixels visible and at least half of three or more samples clear. The report retains the original finding. Complete blockage, absent labels and failed pin inspections remain blockers. This screen test cannot decide what a student understands.

Each live control is evaluated independently at its endpoints and a middle step before presentation. For ordinary diagrams without equation steps or detail quantities, a control must change a visible object or label at a sampled value. This does not exhaust every combination. For aligned water boxes and otherwise unbound water profiles sharing one vertical edge and the same extrusion depth, the runtime can bind the free part of the profile to the changing top surface. It preserves rigid geometry, explicit profile bindings and the fixed lower edge. This schematic interpolation is not a flow simulation.

### Fast follow-ups

When a learner names one existing control and supplies a value on its step grid in the same units, AXIOM can compute, verify, preview and present the change locally. “Change width to 2.5 m” took 119 ms from local handling through commit in one Electron test with the provider executable missing. This excludes typing and animation. New questions, ambiguous edits and requests for explanations still go to AGY.

The test suite passed 122 automated checks. The renderer build warned about bundle size. Electron replay scripts emitted a Three.js CommonJS deprecation warning.

## Replay evidence

The images below are local replays of captured AGY output after the label layout changes. Replays exercise the models and the same private renderer without another provider call. The original live weir rerun included model bindings for three outline vertices. The older unbound diagram was also replayed to test the automatic seam correction separately.

- [Low head](harness-low.png) and [high head](harness-high.png) show different upstream levels, falling profiles and discharge labels.
- [Vector addition](harness-force.png) shows a parallelogram. At zero degrees the vectors align, so arrows can overlap.
- [Tangent slope](harness-slope.png) shows a secant and tangent with adjustable spacing.
- [Tank pressure](harness-tank.png) shows the increase in indicated pressure with depth.
- [Beam depth](harness-beam.png) shows a rectangular section example with changing depth and second moment of area.

## Reproduce

Run `npm.cmd run build`, then `node tests/live-questions.mjs` to use real quota. Select cases with arguments such as `question-3 question-4`. Set AXIOM_QUESTIONS_DIR to keep runs separate. Use the same directory and `node tests/learner-desktop.mjs --questions question-1 question-2 question-3 question-4 question-5` to replay completed single-state captures. A different representation may require a different review. Missing or rejected captures must be counted as failures.

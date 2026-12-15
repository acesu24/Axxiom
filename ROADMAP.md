# AXIOM roadmap

[Universal visual harness](HARNESS.md) · [Benchmarks](BENCHMARKS.md) · [200-Question Live CELE Benchmark](docs/benchmarks/live-cele-200.md) · [Changelog](CHANGELOG.md). **All 12 phases of the Master Development Brief are now implemented and live-verified (Build 11):**
- **157 / 157 automated tests**, 0-warning code-split production build, and live Windows Electron + AGY CLI `1.5.30` verification across all 5 CELE pillars.
- **Phase 11 speedups achieved:** Median first-view latency reduced by 57% to **19.5s** (mean **29.1s**, under the 30s complex target; warm follow-ups as fast as **8.6s**; local slider/camera edits **< 200 ms**).
- **Phase 12 200-question unseen CELE benchmark completed:** **185 / 200 passed (92.5%)**, **HGE 50/50 (100%)**, **PSAD 50/50 (100%)**, **Ambiguous 25/25 (100%)**, **MSTE 47/50 (94%)**, **Multi-Turn Follow-Ups 17/17 (100%)**, with **0 visual/schema failures** (all 15 failures were transient provider/timeout blips, recorded honestly in [docs/benchmarks/live-cele-200.md](docs/benchmarks/live-cele-200.md)).
- **Phase 8 & 9 live-verified:** Persistent `.memory.json` learner mastery & misconception tracking + automatic strategy shifting (`intuitive-3d` → `cutaway-section` + live slider), and built-in `start:live` PNG/JPEG/WebP/multi-page PDF (≤ 10 MB) figure reconstruction with side-by-side **Source** comparison.

Optional future enhancements beyond the 12-phase core:
1. Standalone Windows `.exe` installer packaging (electron-builder / Squirrel) for one-click distribution.
2. Voice input / speech-to-text tutor interaction.
3. Optional local solver expansion (e.g., indeterminate 2D frames, RC beam design ACI/NSCP).

---

## Historical Roadmap Archive

[Visual coaching contract](docs/visual-harness.md) · [Five live questions and screenshots](docs/benchmarks/harness.md). AXIOM now checks control ranges, follows connected surfaces, places labels around geometry and measures partial visibility. All 122 automated tests passed.

Next, measure repeatability across new topics and multi-turn requests. Test linked geometry at combinations of control limits and improve first-view latency.

[Open-ended live questions](docs/benchmarks/natural-questions.md) · Both learner questions passed after one private correction each. The coach can revise individual commands using measured preview feedback, then try a simpler representation. Up to three CLI calls per question. All 115 automated tests passed.

Next, test previously unseen questions across subjects and check how each controlled quantity affects the whole diagram at its limits.

[Direct AGY coaching](docs/benchmarks/agy-direct.md) · Run `npm.cmd run start:live` or double-click **AXIOM Live.cmd**. The signed-in CLI generated and revised a force diagram through the app. Escape and scene restoration passed. All 112 automated tests passed. This opt-in mode uses real quota.

[Private plot layout and camera repair](docs/benchmarks/composition.md) · The coach can let AXIOM separate overlapping diagrams, reframe offscreen objects and fill a caption from model values before presentation. The replay covered a loaded beam at two window sizes and a camera-only correction. All 109 automated tests passed. Live AGY was skipped.

Next, check intermediate animation frames and slider extremes so a clear starting view stays readable during exploration.

[Surface fields and animated vectors](docs/benchmarks/fields.md) · Generated surfaces can show a continuous colour scale, hover readings and magnified displacement. The beam section and parallel-plate flow replays passed, including normal and reduced-motion pixel checks. All 106 automated tests passed. Live AGY was skipped.

[Live analytical diagrams](docs/benchmarks/live-diagrams.md) · Moving loads update reaction arrows, shear and bending moment. Formula plots share a cursor and follow model inputs. The desktop replay covered beam, hydrostatic and stress examples. All 102 automated tests passed. Live AGY was skipped.

[Multiple controls in one scene](docs/benchmarks/multi.md) · The coach can expose up to four bounded inputs. One gesture edits one input while the others stay fixed. A scripted Windows replay verified the deck and water handles, clearance, recent learner adjustments and restart. All 98 tests passed. Mock launch and fallback passed. Live AGY was skipped.

[Direct spatial manipulation](docs/benchmarks/handles.md) · Students can drag a dimension endpoint or a point on a moving object along its modelled path. Pipe and drawbridge replays passed with a scripted coach, along with all 96 automated tests.

[Learner-controlled dimensions](docs/benchmarks/explore.md) · The first slider replay exposed one bounded model input. Dragging updates geometry, equations and comparisons. Release saves one verified edit and makes its effects available to the coach. All 93 tests passed. The Windows desktop replay covered pointer and keyboard input, a follow-up and restart. Mock launch and fallback passed. Live AGY was skipped.

[Linked detail views](docs/benchmarks/detail.md) · The coach can magnify a solid and compare it with a saved cue. Students can overlay or split both shapes and zoom together. The narrowing pipe replay passed at two widths and all 91 tests passed.

[Floating equations and linked highlights](docs/benchmarks/equations.md) · Students can step through model formulas, substitute current values and see the related geometry highlighted. The narrowing pipe replay passed at two widths. All 89 automated tests passed.

[Teaching context](docs/benchmarks/teaching-context.md) · The scene can retain a lesson goal, assumptions, object roles, protected quantities and checks. The coach can read six accepted turns in session memory. Two six-turn stockpile replays and 87 automated tests passed.

[Automatic camera recovery](docs/benchmarks/preview-recovery.md) · Private preview can retry diagram framing and orbit with permission, report each attempt and recommend the next tool. The desktop exercise recovered the bearing and loader views and stopped at the enclosed part. All 84 automated tests passed.

[AI orchestration · private preview](docs/benchmarks/coach-preview.md) · The coach can review the final frame and replace a draft before presenting it. The scripted desktop coach recovered from a blocked view at two widths. Autonomous model planning and live AGY remain unverified.

[Phase 10 · Engineering verification](docs/benchmarks/verification.md) · The coach can dry-run commands with `scene_verify`. Saving checks declared constraints, compatible units and sampled model motion. The drawbridge exercise rejected a wrong intermediate result and accepted a corrected reply on the same turn. All 81 automated tests passed. Automatic inference of physical laws and stale solver dependencies remains open.

[Coordinated input animation](docs/benchmarks/input-motion.md) · Independently time model inputs and recompute dependent geometry and labels during playback. The drawbridge benchmark verifies a pause, a changing water level and a reversal.

The [first CELE follow-up study](docs/benchmarks/cele-01/README.md) identified four flagged views. [Diagram correction](docs/benchmarks/diagram.md) cleared three and retained the declared force overlay. The [five-follow-up study](docs/benchmarks/stockpile.md) exposed a hidden anchor. [Pin inspection](docs/benchmarks/pins.md) now checks fixed locations and can relocate whole-object annotations.

Scene Studio has editable solids, arbitrary section planes, curves, plots, vector fields, attached dimensions, and assemblies. The milestones below develop that workspace into a visualizer for an AI coach. [Aim and philosophy](docs/vision.md) · [Current build](docs/implementation-status.md)

1. **Assemblies and isolation.** Group existing objects and move the assembly without breaking its attached notes and measurements. Duplicate it, isolate a member, and restore the rest of the scene. [Verification](docs/benchmarks/assemblies.md)
2. **Teaching timeline.** Stage object motion, cut reveals, camera moves, and fades. Pause, slow down, replay, and compare the first and final cues. [Verification](docs/benchmarks/timeline.md)
3. **Scene inspection.** Report stable IDs, selection, effective visibility, rendered camera framing, and committed changes. A live local test client used the viewport report to edit the selected bearing and confirm the result. [Verification](docs/benchmarks/observation.md)
4. **Reusable drawing operations.** Cut a two-cell girder and a soil model with the same oblique plane command. Sketch a seepage path with a curve, change the arrow scale independently of the sample data, and plot hydraulic head with explicit units and ranges. [Verification](docs/benchmarks/drawing.md)
5. **Verified calculations.** Use the selected solid to calculate its full section properties. Solve reactions and generate shear and moment diagrams for an ideal simply supported beam. The returned geometry carries the computed values into the live scene. [Verification](docs/benchmarks/calculations.md)
6. **Provider-independent operator.** Build the scene, select a section in Studio, and let the client use the rendered selection to decide which object to analyze. Confirm the edit in the viewport and recover the scene after a client disconnect and app restart. [Verification](docs/benchmarks/calculations.md)
7. **Live AI coach.** Codex used MCP to build a retaining wall in Studio and respond to a follow-up received after its first render. The learner view now uses its temporary prompt and floating notes to run the same loop. [Studio evaluation](docs/benchmarks/coach.md) · [Learner evaluation](docs/benchmarks/learner.md)

8. **Shared visual language.** Learner and Studio use common materials, anchored labels and lighting. [Renderer guide](docs/benchmarks/visual-language.md)
9. **Freeform construction and feedback.** Build a curved passage, use projected bounds to choose a camera, revise the original shape and construct a folded roof. [Checkpoint and evidence](STATE.md)

10. **Parametric scenes and expressions.** Bind named quantities to geometry, measurements, plotted samples and notes. Verify one diameter edit through motion, undo and reload. [Seven examples and assumptions](docs/benchmarks/parameters.md)
11. **Procedural geometry.** Generate lofts, revolutions, Boolean combinations, mathematical surfaces and point fields. Bind bend, twist and slice controls to the same inputs. [Construction tests](tests/procedural.test.ts)

12. **Visual inspection and correction.** Find cropped or blocked geometry, choose a better camera within an explicit viewing constraint, measure visible pixels and report unresolved issues. [Verification](docs/benchmarks/inspection.md)

## Next evaluation

Give a coach unfamiliar problems across MSTE, HGE and PSAD, then change an assumption without warning. Check the model, units, observed view and explanation at each revision. Record genuine limitations separately from authoring errors.

A model connection integrated into the app, source retrieval, additional CELE domains, voice input, and desktop packaging follow the verified local-coach loop.

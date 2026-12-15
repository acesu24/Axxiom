# AXIOM current build

**Build 24** optimizes the built-in Native MCP harness and telemetry: adds a compact 4-tool Native MCP profile (`slim: true`, `10,224 B` vs. full 17-tool external MCP kept unchanged for Codex/Claude/Antigravity), shared turn-scoped retry budgets across pooled `McpServer` instances (`src/runtime/mcp-turn-budget.ts`, max 3 `scene_exec` attempts + 8-step host runaway guard), compact ~300 B diagnostics with on-demand `includeScreenshot`/`includeFullView`, empirically selected `26,000`-token session recycling (`8k / 14k / 26k` sweep), experimental safe-drain `--axiom-mcp-early-complete` (normal lifecycle default), process-delta `stream-json` usage accounting, and 11-dimension telemetry with independent Neon vs. Hydrogen benchmarks. All **197 / 197 automated tests**, TypeScript check, Vite build (0 warnings), and Windows Electron `test:learner` + `test:operator` suites passed. [Build 24 Benchmark Report](benchmarks/build24-native-mcp-optimization.md).

The learner now has [ten coordinated palettes](benchmarks/palettes.md). Switching a theme updates the environment, particles and active lesson materials without changing the scene revision. The Windows theme test, TypeScript checks, production build and 193 automated tests passed.

The [learner opening](benchmarks/opening.md#startup-and-replay) now waits for focus and pauses while hidden. Settings → Replay Opening is available in the learner window. The original particle animations, text box and saved lesson data are unchanged.

**Build 23** evolves AXIOM's MCP and inference architecture with a QuickJS WASM sandboxed spatial programming engine (`src/runtime/spatial-script.ts`, `scene_exec`), Unreal-inspired tiered engine reflection (`src/runtime/engine-reflection.ts`, `engine_reflect`), warm `McpServer` pooling, granular per-stage turn telemetry (`src/runtime/telemetry.ts`), warm delta prompt compression, progressive stage reporting, deterministic label/plot/expression repair (`pow()`, `round()`, `sign()`), and full Native CLI MCP enablement. All **191 / 191 automated tests**, TypeScript check, Vite build (1.15s, 0 warnings), and Windows Electron `test:learner` + `test:operator` suites passed. [Research](research/mcp-architecture-evolution.md) · [Security Threat Model](decisions/0004-programmable-spatial-engine-security.md) · [Before/After Benchmarks](benchmarks/mcp-evolution-results.md).

**Build 22** gives Axiom and Alaya [different entrances](benchmarks/opening.md#build-22). Axiom spirals inward and rebounds. Alaya rises from below and weaves two ribbons around its core. Both continue through the floor, greeting and control reveal.

**Build 21** gives Alaya a smaller globe and two woven particle ribbons. Both models respond to all five palettes. [Compare the themes](benchmarks/opening.md#build-21).

**Build 20** replaces the winged model with [Alaya](benchmarks/opening.md#build-20), a blue plasma core surrounded by two moving rings. The original Axiom globe remains the default.

**Build 19** keeps the original learner opening. Three approaching steps, a chime and a local “Axiom Lab activated.” announcement precede the reveal. Choose Axiom (default) or Ayala under Settings → 3D Graphics & Performance → Axiom Models. [Timing and visual design](benchmarks/opening.md#build-19).

Three [standalone opening studies](../concepts/openings/README.md) are available for comparison.

[Build 18](benchmarks/opening.md) adds a timed learner startup sequence. The existing globe and horizon render the shot. The voice clip and effects play locally. TypeScript checks, production build, 169 automated tests and the Electron opening check passed.

[Build 15](benchmarks/derivation-flow.md) reuses the timeline sampler for transitions between equation cues, with side-by-side equations and a particle core during coach requests. The visual changes leave saved scene data and the model evaluator unchanged.

**Build 13** adds a separate lighting update for settled views, local KaTeX and refreshed material finishes. [Renderer verification](benchmarks/lesson-materials.md) includes a motion test that compares an opaque surface before and after toggling reduced motion.

[Build 11 visual comparison](benchmarks/vector-assets.md) covers the shared arrow geometry, shader, field symbols and measurement marks. The scene schema, calculations and saved vector coordinates are unchanged.

[Universal visual harness](../HARNESS.md) · [Benchmarks](../BENCHMARKS.md) · [Changelog](../CHANGELOG.md). Added bounded agentic deterministic tool execution in `LiveCoach`, `scene_measure`, `scene_capabilities`, named/auto-clear snapshots (`scene_snapshot`/`scene_restore`), joint multi-control limit corner checks, auto-surface pins for default `draw` tags, compact scene digests, and expanded local fast-path controls. All **130 automated tests**, production build, and Windows Electron `test:learner` passed.

[Visual coaching contract](visual-harness.md) · [Five live questions and screenshots](benchmarks/harness.md). AXIOM now checks control ranges, follows connected surfaces, places labels around geometry and measures partial visibility. All 122 automated tests passed.

[Open-ended live questions](benchmarks/natural-questions.md) · Both learner questions passed after one private correction each. The coach can revise individual commands using measured preview feedback, then try a simpler representation. Up to three CLI calls per question. All 115 automated tests passed.

[Direct AGY coaching](benchmarks/agy-direct.md) · Run `npm.cmd run start:live` or double-click **AXIOM Live.cmd**. The signed-in CLI generated and revised a force diagram through the app. Escape and scene restoration passed. All 112 automated tests passed. This opt-in mode uses real quota.

[AGY 1.5.29 test](benchmarks/agy-live.md) · Authenticated generation and operator-assisted presentation passed for a synthetic two-turn question. Direct app integration remains blocked by tool preflight.

[Private plot layout and camera repair](benchmarks/composition.md) · The coach can let AXIOM separate overlapping diagrams, reframe offscreen objects and fill a caption from model values before presentation. The replay covered a loaded beam at two window sizes and a camera-only correction. All 109 automated tests passed. Live AGY was skipped.

[Surface fields and animated vectors](benchmarks/fields.md) · Generated surfaces can show a continuous colour scale, hover readings and magnified displacement. The beam section and parallel-plate flow replays passed, including normal and reduced-motion pixel checks. All 106 automated tests passed. Live AGY was skipped.

[Live analytical diagrams](benchmarks/live-diagrams.md) · Moving loads update reaction arrows, shear and bending moment. Formula plots share a cursor and follow model inputs. The desktop replay covered beam, hydrostatic and stress examples. All 102 automated tests passed. Live AGY was skipped.

[Multiple controls in one scene](benchmarks/multi.md) · The coach can expose up to four bounded inputs. One gesture edits one input while the others stay fixed. A scripted Windows replay verified the deck and water handles, clearance, recent learner adjustments and restart. All 98 tests passed. Mock launch and fallback passed. Live AGY was skipped.

[Direct spatial manipulation](benchmarks/handles.md) · Students can drag a dimension endpoint or a point on a moving object along its modelled path. Pipe and drawbridge replays passed with a scripted coach, along with all 96 automated tests.

[Learner-controlled dimensions](benchmarks/explore.md) · The first slider replay exposed one bounded model input. Dragging updates geometry, equations and comparisons. Release saves one verified edit and makes its effects available to the coach. All 93 tests passed. The Windows desktop replay covered pointer and keyboard input, a follow-up and restart. Mock launch and fallback passed. Live AGY was skipped.

[Linked detail views](benchmarks/detail.md) · The coach can magnify a solid and compare it with a saved cue. Students can overlay or split both shapes and zoom together. The narrowing pipe replay passed at two widths and all 91 tests passed.

[Floating equations and linked highlights](benchmarks/equations.md) · Students can step through model formulas, substitute current values and see the related geometry highlighted. The narrowing pipe replay passed at two widths. All 89 automated tests passed.

[Teaching context](benchmarks/teaching-context.md) · The scene can retain a lesson goal, assumptions, object roles, protected quantities and checks. The coach can read six accepted turns in session memory. Two six-turn stockpile replays and 87 automated tests passed.

[Automatic camera recovery](benchmarks/preview-recovery.md) · Private preview can retry diagram framing and orbit with permission, report each attempt and recommend the next tool. The desktop exercise recovered the bearing and loader views and stopped at the enclosed part. All 84 automated tests passed.

[AI orchestration · private preview](benchmarks/coach-preview.md) · The coach can review the final frame and replace a draft before presenting it. The scripted desktop coach recovered from a blocked view at two widths. Autonomous model planning and live AGY remain unverified.

[Phase 10 · Engineering verification](benchmarks/verification.md) · The coach can dry-run commands with `scene_verify`. Saving checks declared constraints, compatible units and sampled model motion. The drawbridge exercise rejected a wrong intermediate result and accepted a corrected reply on the same turn. All 81 automated tests passed. Automatic inference of physical laws and stale solver dependencies remains open.

[Coordinated input animation](benchmarks/input-motion.md) · Independently time model inputs and recompute dependent geometry and labels during playback. The drawbridge benchmark verifies a pause, a changing water level and a reversal.

[Annotation visibility](benchmarks/pins.md) · A coach can check anchored notes and allow whole-object pins to relocate on the same visible surface. Four six-turn replays passed at two widths. Exact points stay locked by default.

[Five consecutive follow-ups](benchmarks/stockpile.md) · Two desktop runs preserved the stockpile through six revisions, including an equal-volume split and a return to the original radius. A coach corrected one obscured anchor after visual review.

[Diagram correction](benchmarks/diagram.md) · The coach can request a whole-diagram fit, reduce perspective overlap and declare foreground arrows. Both desktop widths produced 11/12 views without findings. The force overlay remains visible in the report.

[CELE follow-up study](benchmarks/cele-01/README.md) · Six in-place revisions passed continuity checks. Four of twelve views require visual review. The study includes an offline gallery generator and a strict desktop replay.

**Current milestone — [visual inspection and camera correction](benchmarks/inspection.md).** The [parametric scene tools](benchmarks/parameters.md) remain available. See the [dated build state and screenshots](../STATE.md). AXIOM opens the original particle shell and can connect to an external local coach. The coach draws with the Studio engine in the learner viewport. The authoring workbench and scripted parallel-axis preview remain available. [Aim and philosophy](vision.md)

The learner view now includes an open 3D environment, model-dependent particle motion, coach-defined paths and playback of Studio cues captured in one reply. The [shared renderer](benchmarks/visual-language.md) applies luminous contours, surface patterns, hatched sections and anchored callouts in both Studio and the learner view. [Particle transition tests and limitations](benchmarks/swarm.md)

[Motion and surface controls](benchmarks/motion.md) add per-object paths, easing, spin, compatible geometry changes and five additional mesh finishes. The learner can replay and step through the current clip.

The [freeform geometry benchmark](benchmarks/freeform.md) covers editable triangle surfaces, circular sweeps with variable radii, sectioning, motion and coach viewport estimates. The desktop exercise uses a deterministic MCP client.

## Run it

Run these commands from the repository root in PowerShell with Node.js 22.12 or later.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run start:studio
```

Scene Studio opens an empty scene on first launch and restores the latest committed scene on later launches. The palette, inspector, and camera controls work without a provider. Press backtick to apply structured scene commands as a batch. Use `npm.cmd run start:mock` for the scripted fullscreen tutor preview. `npm.cmd start` selects the existing AGY adapter. [Operator walkthrough](benchmarks/studio.md) · [Launch details](../README.md)

Run `npm.cmd run start:coach` with a local operator token to use the original learner interface with a connected MCP coach. Ask with backtick or **Ask AXIOM**, inspect the scene by dragging or zooming, and interrupt with **Esc**. Scene ownership and persistence are shared with Studio. [Learner walkthrough](benchmarks/learner.md)

## What Scene Studio can do

| Area | Working behavior |
| --- | --- |
| Parameters | Define named inputs and derived quantities. Bind numeric fields and note text. Update a model through the Studio inspector or a single MCP command. Inspect evaluated quantities and units. |
| Geometry | Add boxes, solid cylinders, hollow tubes, custom extrusions, variable-radius sweeps and indexed triangle surfaces. Generate lofts, revolutions, Boolean combinations, equation surfaces and particles. Build a profile from 3–64 XY vertices, including concave corners, with up to eight interior voids. Add arrows, polylines, and annotations. Add smooth curves, numeric plots, and scaled vector fields through Commands or MCP. |
| Object editing | Select an object in the viewport or list. Change position, rotation, label, color, opacity, and visibility. Replace geometry or remove the object. Stable IDs identify the same object across edits. |
| Assemblies | Group siblings, including existing groups. Moving or fading a group affects its branch. Copy a branch with fresh IDs and remapped internal references. Ungroup or reparent while preserving world poses. |
| Isolation | Focus the viewport on a selected object or group and its related guides. Restore the other objects with **Show all**. The complete scene remains in the object list. |
| Teaching timeline | Capture up to 16 named scene cues. Preview object and camera motion, compatible cuts, and fades. Play, pause, replay, seek, change speed, and show the first and final cues side by side. Cues restore with the authored scene. |
| Sections | Cut a box, cylinder, tube, or custom extrusion along a local axis or a custom plane normal. Set the signed offset and select the retained side. The cut remains attached to the object as it moves or rotates, and the cap preserves interior voids. |
| Dimensions and notes | Measure between world points or object-local anchors. Attach notes to a local point on another object. Guides follow the reference object and its group transforms. The viewport and inspector use the same calculated distance in metres. |
| Camera | Orbit and zoom by hand. Frame a selected object from isometric, front, top, or right views. Commands can set the eye and target directly. The view persists with the scene. |
| Command batches | Submit one command or a batch of up to 64 commands. Edits use the current scene revision. An invalid operation or outdated revision leaves the committed scene intact. A batch is one undoable edit. |
| Persistence and history | Save one studio scene in the local app profile. Restore objects and camera after restart. Undo and redo up to 32 recent edits during the active session. The tutor uses its own checkpoint. |
| Tool interface | The restricted preload allows scene edits, commit notifications, and viewport reports. The same scene session serves MCP inspection, editing, and history calls. |
| Live inspection | An opt-in local MCP client can read `scene_observe`, apply edits, and check the rendered selection, camera, and object visibility at the resulting revision. |
| Calculation tools | Read full transverse section area, centroid, and centroidal area moments from an inspected solid. Solve vertical reactions, shear and bending moment for a simply supported beam with point and uniform loads. Attach the returned notes, arrows, and plots using scene commands. |

The scene contract uses metres and radians in commands. The inspector displays rotation in degrees. Cylinders and tubes run along their local Z axis. Coordinates and geometry are bounded by validation, and the scene supports up to 120 objects. [Scene contract](../src/shared/studio.ts) · [Editable scene architecture](decisions/0003-editable-scenes.md)

## What the tutor preview can do

The explicit mock launches the fullscreen Three.js particle environment and opens a hidden question console on backtick. It demonstrates the area form of the parallel axis theorem on a rectangular section. The learner can orbit the view, move the parallel axis, interrupt a mock turn, and resume the saved lesson after restart. A scripted follow-up responds to a linear-distance misconception.

The displayed rectangular area and area moments are computed deterministically for parallel X or Y axes. In the tested example, doubling the offset from 0.2 m to 0.4 m changes the transfer term from 0.0096 m⁴ to 0.0384 m⁴. The centroidal term stays at 0.0032 m⁴. [Tutor verification](benchmarks/desktop.md) · [Calculation](../src/shared/engineering.ts)

## What this build cannot do yet

| Area | Current boundary |
| --- | --- |
| Built-in language tutor | The learner prompt sends questions to an external local MCP coach. A built-in model connection and automatic problem or PDF import remain pending. |
| Live AGY tutoring | The previously checked AGY 1.5.9 reported native tools outside the permitted tutor boundary. The adapter stopped before sending the student message. Live tutoring through AGY remains unverified. |
| Broader geometry and animation | Prismatic solids use a single extrusion direction. Circular sweeps follow a 3D curve. Both support one cut plane per object. Triangle meshes and procedural surfaces support open clipping without caps. Boolean operands are limited to boxes, cylinders and spheres. General mesh import remains future work. The timeline treats structural changes and incompatible cut planes as discrete arrivals. |
| Engineering analysis | Section analysis uses the full local XY cross section. Beam analysis covers ideal end supports with static downward point and uniform loads. Result annotations and plots are generated from the model at the time of calculation, so engineering input changes require recalculation. Deflection, stress, and flow simulation remain pending. |
| Student memory | Studio and the local learner view share one saved scene. The learner prompt and latest reply are session state. The separate tutor preview restores one session per provider. Named scene files and longer-term student context remain pending. |
| Distribution and accessibility | Launch is from source on Windows. Scene Studio requires WebGL for the 3D viewport and reports when it is unavailable. The separate tutor preview has a 2D fallback. A packaged installer, voice input and narration, and broader platform testing remain pending. |

[AGY research](research/agy.md) · [Known issues](known-issues.md)

## Verification

The latest Windows verification passed TypeScript checks, the production build, and all 71 automated tests. After building, run `npm.cmd run test:learner` to verify the merged learner workflow. Studio, operator, calculations, and the scripted desktop preview have separate Electron tests.

- The automated suite covers stale viewport reports, timeline sampling, assembly transforms, cut volume and cap area, profile validation, drawing scales, section and beam calculations, persistence, and in-process MCP calls.
- The Studio desktop walkthrough revised beam and pipe cutaways, then authored a custom I-section and checked an attached measurement as the section moved and rotated. The checks also covered undo, redo, a narrow viewport, and restart. [Profile and dimension evidence](benchmarks/profiles.md)
- The assembly walkthrough moved a grouped beam and its supports, checked its attached note and changing dimension, isolated a support, then restored and duplicated the assembly. [Assembly evidence](benchmarks/assemblies.md)
- The timeline walkthrough staged a beam cut and movement, verified pause and half speed, compared two views, and restored the cues after restart. [Timeline evidence](benchmarks/timeline.md)
- A local MCP client distinguished objects with matching labels using the live selection and confirmed its edit in the viewport. [Inspection evidence](benchmarks/observation.md)
- The Studio desktop walkthrough used the same oblique cut on a two-cell girder and layered soil, drew a curved seepage path and scaled arrows, and restored a labelled hydraulic-head plot after restart. [Drawing evidence](benchmarks/drawing.md)
- A local MCP client read the student's live section selection, displayed checked properties and beam diagrams, and recovered the authored scene after restarting Studio. [Calculation and operator evidence](benchmarks/calculations.md)
- Codex built a retaining wall through the live MCP connection. After a simulated student asked to see pressure and overturning, Codex changed the viewpoint, added visual guides, and verified the revised viewport. [Live coach evaluation](benchmarks/coach.md)
- Codex walked the Margallos plate through five questions submitted from the learner prompt. The test observed each rendered revision and checked that the plate and cables kept their IDs and geometry. Separate Electron checks covered cancellation, restart, and an 800 px-wide window. [Learner evaluation](benchmarks/learner.md)
- The original desktop mock walkthrough passed, including the rendering fallback. The latest verification did not run AGY.
- The beam and pipe scenes are authoring evidence. Their commands live in the desktop test, and the studio launches without preloaded lessons. [Studio screenshots and verification](benchmarks/studio.md) · [Desktop tests](../tests/studio-desktop.mjs)

## What is closest to the intended product

Codex now operates the general scene from the learner’s temporary prompt. The next product step is embedding a model connection and evaluating the resulting workflow on more civil engineering problems. [Roadmap](../ROADMAP.md)

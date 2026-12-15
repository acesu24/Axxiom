# AXIOM architecture

**Build 24 — Native MCP Optimization & 11-Dimension Telemetry:** [Benchmark Report](docs/benchmarks/build24-native-mcp-optimization.md). Added a compact 4-tool built-in Native MCP profile (`slim: true`, `10,224 B` vs. full 17-tool external MCP kept unchanged for Codex/Claude/Antigravity), shared turn-scoped retry budgeting across pooled `McpServer` instances (`src/runtime/mcp-turn-budget.ts`, max 3 `scene_exec` attempts + 8-step host loop guard), compact diagnostics with on-demand `includeScreenshot`/`includeFullView`, empirically selected `26,000`-token Native MCP session recycling, experimental safe-drain `--axiom-mcp-early-complete` (normal lifecycle default), process-delta `stream-json` usage accounting, and 11-dimension turn telemetry with independent Neon vs. Hydrogen benchmarks. **197 / 197 automated tests**, `npm run check`, `npm run build` (0 warnings), and Windows Electron `test:learner` + `test:operator` passed.

**Build 23 — MCP Architecture Evolution & Programmable Spatial Engine:** [Research & Audit](docs/research/mcp-architecture-evolution.md) · [Security Threat Model](docs/decisions/0004-programmable-spatial-engine-security.md) · [Before/After Benchmarks](docs/benchmarks/mcp-evolution-results.md). Added a QuickJS WebAssembly (`quickjs-emscripten@0.32.0`) programmable spatial execution engine (`src/runtime/spatial-script.ts`) with the `ax.*` procedural/solver API, an Unreal-inspired tiered engine reflection registry (`src/runtime/engine-reflection.ts`, `engine_reflect`), atomic single-call MCP execution (`scene_exec`), warm `McpServer` pooling (`src/desktop/studio-operator.ts`), granular per-stage turn telemetry (`src/runtime/telemetry.ts`), progressive UI stage reporting, warm delta prompt compression, deterministic label/framing/visibility hardening (`pow()`/`round()`/`sign()`, plot auto-framing, 2D callout repulsion), and Native CLI MCP compatibility fixes. **191 / 191 automated tests**, production build (0 warnings), and Windows Electron `test:learner` + `test:operator` suites passed.

[Universal visual harness](HARNESS.md) · [Benchmarks](BENCHMARKS.md) · [Capabilities](CAPABILITIES.md) · [Limitations](LIMITATIONS.md). `LiveCoach` now supports bounded agentic tool execution (`beam_analyze`, `section_analyze`, `scene_measure`, `scene_verify`, `scene_capabilities`, `scene_snapshot`), joint multi-control limit corner verification, compact scene prompt digests, auto-surface pins for default `draw` tags, expanded deterministic local edits/camera presets, and named/auto-clear scene snapshots. All **130 automated tests** and the Windows Electron learner walkthrough passed.

[Visual coaching contract](docs/visual-harness.md) · [Five live questions and screenshots](docs/benchmarks/harness.md). AXIOM now checks control ranges, follows connected surfaces, places labels around geometry and measures partial visibility. All 122 automated tests passed.

[Open-ended live questions](docs/benchmarks/natural-questions.md) · Both learner questions passed after one private correction each. The coach can revise individual commands using measured preview feedback, then try a simpler representation. Up to three CLI calls per question. All 115 automated tests passed.

[Direct AGY coaching](docs/benchmarks/agy-direct.md) · Run `npm.cmd run start:live` or double-click **AXIOM Live.cmd**. The signed-in CLI generated and revised a force diagram through the app. Escape and scene restoration passed. All 112 automated tests passed. This opt-in mode uses real quota.

AXIOM is a Windows desktop spatial tutor for civil engineering and engineering mathematics, initially aimed at CELE review. The first lesson is the area form of the parallel axis theorem. The app starts with a procedural particle entity and opens a one-line console on demand.

| Boundary | Responsibility |
| --- | --- |
| Electron main and preload | Profile, session lifecycle, local persistence, narrow IPC |
| Runtime | Provider contract, cancellation, bounded context, lesson direction, MCP tool dispatch |
| Shared domain | Versioned scene contract, section properties, simply supported beam statics, SI quantities |
| Three.js renderer | Procedural particles, section geometry, named anchors, camera transitions, input and accessible readouts |

A tutor turn receives the current section, solver facts when a scene exists, a bounded recent transcript, and the latest student input. The provider returns a declarative lesson beat. The orchestrator validates it and dispatches the scene operation through the AXIOM tool catalog. The tool resolves dimensions and computes the displayed values. A cancelled or superseded turn cannot commit a beat. Renderer controls that change the axis distance use the same deterministic solver.

Axial direction is explicit. The rectangle is in the XY plane, width along X and height along Y. An X-parallel axis moves along Y. A Y-parallel axis moves along X. The signed displacement places the line. Its magnitude is the perpendicular distance in the theorem. Scene geometry uses metres and area moments use m⁴.

Scene Studio uses a separate, general scene document alongside the first lesson. Objects have stable IDs, local geometry, transform and appearance. Positions are in metres and command rotations are in radians. The same scene commands compose solids, paths, plots, field samples, and notes across topics.

Solids share an XY footprint extruded along local Z. A profile may have disjoint internal voids. The section algorithm clips the surface and tiles the cap using intersections with triangular prisms, preserving concavities and voids. A cut accepts a named local axis or a normal vector and uses a signed metre offset along the unit normal. Earlier scenes continue to accept the original axial format.

Curves store local control points. Plots retain their numeric ranges, labels, and units independently of scene dimensions. Vector fields link sample magnitude to arrow length through a common scale. The renderer and framing logic use the same mappings.

Dimensions store two anchors and derive their Euclidean length after resolving each point in world coordinates. An object anchor uses the object's position and rotation. The inspector and viewport use the same calculation.

The Studio scene graph stores optional group parent IDs. A shared transform resolver composes nested local poses and supplies the same coordinates to the viewport, notes, dimensions, and camera framing. Grouping and ungrouping preserve world poses. Copying a group remaps references inside its branch. Isolation changes the effective view of a scene while preserving authored objects and their visibility settings.

The timeline stores immutable stage snapshots in the scene document, with up to 16 cues. A deterministic sampler computes preview transforms, compatible cuts, fades, and camera pose from elapsed time. The viewport reads these transient states directly. Playback, scrubbing, and before-and-after comparison leave the authored revision intact. [Timeline walkthrough](docs/benchmarks/timeline.md)

The inspector and structured command console submit revision-checked batches through a sandboxed preload. The main process validates and saves each batch before publishing the new scene, and the renderer derives meshes and camera motion from that committed state. The same state and operations have an in-process MCP interface. [Editable scene decision](docs/decisions/0003-editable-scenes.md)

An opt-in loopback MCP connection uses the same Studio session. External commits publish through Electron IPC. The renderer reports a bounded, revision-tagged observation with the actual camera, selection, and per-view visibility evidence. Authored state and the rendered observation are available independently. [Live inspection](docs/benchmarks/observation.md)

The local coach launch uses the original learner shell and the Studio scene document. The particle renderer runs during idle. Once there is a model, the shell displays the Studio renderer and projects the authored notes in the learner style. The learner preload submits and interrupts questions and reports rendered views. The local coach reads the pending turn and current scene through MCP. Its reply pairs a short explanation with a revision-checked edit. The runtime serializes question submission, cancellation, and replies. A successful visual reply appears after the learner viewport draws that revision. [Learner walkthrough](docs/benchmarks/learner.md)

Read-only calculation tools return both numerical results and scene geometry. Section analysis uses the requested revision and the selected solid's full local XY cross section. Beam analysis takes an explicit model of loads and end supports. The scene tools place the results where the coach chooses, and an edit to engineering inputs requires fresh solver results. [Calculation walkthrough](docs/benchmarks/calculations.md)

[Risk register](docs/known-issues.md) · [Roadmap](ROADMAP.md) · [Implementation status](docs/implementation-status.md)

## Learner animation

The learner coordinates a temporary instanced draw in the suspended globe renderer. Studio supplies projected lines and triangles from its own scene graph. Only the final Studio view is reported to the coach. [Lifecycle and verification](docs/benchmarks/swarm.md)

The horizon uses its own Three.js camera and geometry. It responds to idle pointer movement and Studio orbit without contributing to selection, measurements or model samples. The desktop sends validated learner state before the committed scene so a matching revision can use its path and captured cue order. Timed previews use the existing Studio sampler. Newer revisions, Esc, resize and reduced motion clear temporary playback. The final committed geometry remains editable.

## Teaching context

[Lesson metadata](docs/benchmarks/teaching-context.md) is optional in the version 1 scene. The shared engine resolves held values and validates protected scene references. The runtime checks changed motion intervals. LearnerCoach retains six accepted turns in memory and returns them only when requested through coach_read. The transcript is excluded from the scene file.

## Private coach preview

The [preview workflow](docs/benchmarks/coach-preview.md) verifies a draft against a cloned scene and runs a separate learner-sized render. Readback is matched by draft ID and validated against the proposed revision. The coach queue remains available for cancellation while the renderer works. Only a ready, single-use draft may be committed through coach_present. The original direct reply route remains available.

## View inspection

An optional per-revision inspection request names scene objects and specifies whether the viewing direction may change. A [deterministic planner](src/shared/view-inspection.ts) evaluates geometric samples and camera fits against the shared world transforms. The renderer applies a presentation-only adjustment and rechecks the drawn view with rays, DOM rectangles and an [opaque ID mask](src/renderer/visibility-mask.ts). The runtime validates reports, including the revision, target IDs and pixel budgets. Only counts and diagnostics cross the bridge. The planner cannot submit scene mutations. [Coach contract](docs/benchmarks/inspection.md)

## Parameter resolution and procedural construction

The optional model in each version 1 stage holds named inputs, formulas and field bindings. [Expression parsing](src/shared/expression.ts) compiles bounded arithmetic into pure evaluators. [Parameter resolution](src/shared/parameters.ts) checks dependencies, copies affected objects and writes only existing numeric fields or note content. The scene engine validates resolved data before committing. Cue capture freezes definitions with the scene. Compatible cue interpolation computes outputs from sampled inputs. Studio's inspector and the authenticated coach send the same commands. MCP observations return calculated quantities with declared units.

[Procedural construction](src/shared/procedural.ts) keeps recipe data in the scene. It produces bounded triangle or point samples for validation, framing, clipping and display. Boolean combinations use three-bvh-csg with local primitive operands. Particle travel is a display effect driven by signed speed, clip time and reduced motion. Avoid treating the display as a flow or structural solver. [Usage and limitations](docs/benchmarks/parameters.md)

## Freeform construction and feedback

The version 1 geometry union accepts indexed triangle surfaces and circular sweeps. [Sweep sampling and validation](src/shared/studio-sweep.ts) supply the points used for framing and [section construction](src/shared/studio-solids.ts). The distinction between cuttable geometry and a constant local XY section keeps sweeps out of the prismatic section solver. The [timeline](src/shared/studio-timeline.ts) interpolates matching stations or vertices.

The renderer reports optional projected bounds in [viewport observations](src/shared/studio-observation.ts). These belong to one drawn revision and stay out of saved geometry. The coach can use them to choose the next view. [Build state](STATE.md) · [Command examples](docs/benchmarks/freeform.md)

# AXIOM build state · 14 December 2026

**Build 24 (Native MCP Optimization, Turn-Scoped Budgets & 11-Dimension Telemetry)** adds a compact 4-tool Native MCP profile (`scene_exec`, `engine_reflect`, `coach_read`, `scene_snapshot` — `10,224 B` vs. >38 KB for full external 17-tool MCP, which stays untouched for Codex/Claude/Antigravity), shared turn-scoped retry budgeting across pooled `McpServer` instances (`src/runtime/mcp-turn-budget.ts`, max 3 `scene_exec` attempts + host-level 8-step runaway termination), compact ~300 B machine-readable diagnostics (`92 B` on 1-shot `presented`) with on-demand `includeScreenshot`/`includeFullView`, empirically selected **`26,000`-token** Native MCP session recycling (`8k / 14k / 26k` sweep), experimental safe-drain `--axiom-mcp-early-complete` (0.00s post-present gap, normal lifecycle default), exact process-delta usage accounting across persistent AGY streams, and 11-dimension telemetry with independent Neon vs. Hydrogen benchmarks. All **197 / 197 automated tests**, `npm run check`, `npm run build` (0 warnings), and Windows Electron `test:learner` + `test:operator` passed. [Build 24 Benchmark Report](docs/benchmarks/build24-native-mcp-optimization.md).

**Build 23 (MCP Architecture Evolution & Programmable Spatial Engine)** adds a QuickJS WASM sandboxed spatial execution runtime (`src/runtime/spatial-script.ts`, `ax.*` API executing in 10–86 ms locally), Unreal-inspired tiered engine reflection (`src/runtime/engine-reflection.ts`, `engine_reflect`), single-call atomic MCP `scene_exec`, warm `McpServer` pooling, granular per-stage turn telemetry (`src/runtime/telemetry.ts`), progressive HUD stage streaming, warm delta prompt compression, deterministic 2D label repulsion + plot framing + `pow()`/`round()`/`sign()` math support, and full Native CLI MCP enablement. All **191 / 191 automated tests**, `npm run check`, `npm run build` (1.15s, 0 warnings), and Windows Electron `test:learner` + `test:operator` passed. Live AGY benchmarks cut mean tokens **-56.5%** (`54,932 → 23,886`), p50 tokens **-78.7%** (`38,092 → 8,124`), complex procedural 3D latency **-49.5%** (`72.87s → 36.80s`), lifted unseen cross-domain (`cross-orbital`) from **FAIL → 23.30s Round-1 PASS**, and lifted Native MCP from **0/2 → 3/5** incl. multi-turn follow-up. [Research](docs/research/mcp-architecture-evolution.md) · [Security Threat Model](docs/decisions/0004-programmable-spatial-engine-security.md) · [Benchmark Results](docs/benchmarks/mcp-evolution-results.md).

**Build 18** adds a skippable 9.45-second opening. The learner window uses the current theme, local sound settings and system motion preference. Press Escape or click to skip. Backtick opens the console directly. [Opening evidence](docs/benchmarks/opening.md).

**Build 15** moves the derivation to the right of the scene and connects successive equations, highlights and 3D poses. A pulsing globe accompanies the wait for a new lesson or a follow-up. [Evidence and limitations](docs/benchmarks/derivation-flow.md).

**Build 13** adds ongoing material animation after scene formation, graduated sliders, updated plots and local LaTeX in coaching text and labels. [Visual evidence and limitations](docs/benchmarks/lesson-materials.md). The deterministic model still supplies the derivation steps and numeric results.

**Build 11** updates the shared renderer for vectors, dimensions and callouts. Existing and newly generated scenes receive the same styling without prompt changes. [Comparison and verification](docs/benchmarks/vector-assets.md).

[Universal visual harness](HARNESS.md) · [Benchmarks](BENCHMARKS.md) · [Animation & Derivation Proof](docs/benchmarks/derivation-and-animation.md) · [200-Question Live CELE Benchmark](docs/benchmarks/live-cele-200.md) · [Changelog](CHANGELOG.md). Completed **Build 17 — Slash Commands, AXIOM Settings, 5 Live Spatial Themes & Globe Sound FX**: added 12 local slash commands (`/home`, `/settings`, `/theme`, `/help`, `/sound`, `/replay`, `/undo`, `/reset`, `/snapshot`, `/restore`, `/source`, `/fullscreen`) with live `/` autocomplete, a persistent Settings modal (themes, ambient/FX volumes, 3D render quality, soft shadows, living horizon, SI/Imperial units), 5 real-time spatial themes (**Cyan Abyss**, **Emerald Observatory**, **Obsidian Gold**, **Aurora Violet**, **Blueprint Cobalt**) updating CSS + 3D `Horizon` + AXIOM globe shaders simultaneously, and globe interaction SFX (`globeReturn`, `globePulse`, `globeHover`, `themeShift`). **163/163 automated tests**, production build (0 warnings), and Windows Electron `test:learner` passed.

Build 7 baseline ([5-Pillar Live CELE Benchmark](docs/benchmarks/live-cele-batch.md)): real-time PCF soft directional shadows, static & animated 3D collision detection, multi-primitive CSG Boolean chains (up to 8 operands), inferred solid caps on cut triangle meshes, ASCII OBJ/STL 3D mesh import (`scene_import_mesh`), PDF attachment ingestion in `coach_read`, compact shorthand & `autoPresent` in MCP `coach_preview`, and `scene_read_snapshot` in MCP.

[Visual coaching contract](docs/visual-harness.md) · [Five live questions and screenshots](docs/benchmarks/harness.md). AXIOM now checks control ranges, follows connected surfaces, places labels around geometry and measures partial visibility. All 122 automated tests passed.

[Open-ended live questions](docs/benchmarks/natural-questions.md) · Both learner questions passed after one private correction each. The coach can revise individual commands using measured preview feedback, then try a simpler representation. Up to three CLI calls per question. All 115 automated tests passed.

[Direct AGY coaching](docs/benchmarks/agy-direct.md) · Run `npm.cmd run start:live` or double-click **AXIOM Live.cmd**. The signed-in CLI generated and revised a force diagram through the app. Escape and scene restoration passed. All 112 automated tests passed. This opt-in mode uses real quota.

[Live AGY test](docs/benchmarks/agy-live.md) · Two signed-in CLI calls produced a force triangle and incremental edits. Both revised views reached Electron through a test operator. The built-in adapter still rejects the CLI tool list before sending a question.

[Private plot layout and camera repair](docs/benchmarks/composition.md) · The coach can let AXIOM separate overlapping diagrams, reframe offscreen objects and fill a caption from model values before presentation. The replay covered a loaded beam at two window sizes and a camera-only correction. All 109 automated tests passed. Live AGY was skipped.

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

[Annotation visibility](docs/benchmarks/pins.md) · A coach can check anchored notes and allow whole-object pins to relocate on the same visible surface. Four six-turn replays passed at two widths. Exact points stay locked by default.

[Five consecutive follow-ups](docs/benchmarks/stockpile.md) · Two desktop runs preserved the stockpile through six revisions, including an equal-volume split and a return to the original radius. A coach corrected one obscured anchor after visual review.

[Diagram correction](docs/benchmarks/diagram.md) · The coach can request a whole-diagram fit, reduce perspective overlap and declare foreground arrows. Both desktop widths produced 11/12 views without findings. The force overlay remains visible in the report.

## Current local build · CELE follow-up benchmark

The [six-scene study](docs/benchmarks/cele-01/README.md) exercised the local learner with Codex as coach. All six follow-ups preserved the existing objects. Twelve views passed numerical and geometry checks. Four raised visual flags. The renderer stayed unchanged during the study.

## Visual inspection and camera correction

The [inspection walkthrough](docs/benchmarks/inspection.md) adds a coach-directed check for up to eight targets. The original front view keeps the requested direction and identifies which part blocks the bearing. When rotation is allowed, AXIOM finds a clear angle, measures the visible geometry and reports any remaining problems. The model and authored camera remain intact. Dragging or zooming overrides the correction.

The output is geometric and layout feedback. It cannot determine whether the student understood the lesson. AI coaching with AGY remains unverified.

## Parametric scenes and advanced geometry

The local source now extends commit `a7c77c3` with reusable mathematical relationships and generated geometry. The coach can define independent inputs, derived values and bindings through the existing Studio and learner tools. In Studio, **Parameters** exposes the same inputs and calculated readouts. The learner keeps the temporary prompt, floating replies and original globe.

[Run the examples](docs/benchmarks/parameters.md) · [Scene contract](src/shared/studio.ts) · [Arithmetic evaluator](src/shared/expression.ts) · [Dependencies](src/shared/parameters.ts) · [Construction](src/shared/procedural.ts) · [Known limitations](docs/known-issues.md)

### What changed

- One `set` command for the outlet diameter now updates pipe, water, bore dimension, speed arrow, moving outlet markers, numerical labels and graph. With Q fixed at 0.4 m³/s, reducing the outlet from 1.20 m to 0.60 m quarters the outlet area and quadruples mean speed. The 1.50 m inlet stays fixed. Markers wrap inside each straight section. This is an illustration of steady continuity.
- The stage stores formulas with their inputs and units. Object bindings resolve on edit, restore and compatible timeline samples. An invalid batch cannot overwrite the last accepted scene. A different model structure steps at the next cue. Unbound annotations and historical cues keep their authored values.
- The same commands cover a circle area curve, hydrostatic pressure, a uniformly loaded simply supported beam, survey grade and a lateral soil pressure example. These are example inputs to a shared evaluator. Solver accuracy beyond the stated instructional cases remains unverified.
- Generated geometry adds simple polygon lofts, surface and solid revolutions, two-primitive Boolean union, intersection and difference, sampled XYZ surfaces and point fields. Local twist, bend and cutting-plane offsets can follow parameters. Triangle clipping leaves open boundaries. There is no general CAD kernel, stress analysis or computational fluid dynamics solver.
- The expression language supports bounded arithmetic with named dependencies. Formula authors remain responsible for engineering assumptions, dimensions, correct conversion and appropriate physical models. Geometry validation does not certify an explanation.

### Verification and handoff

Windows Electron, Node 22.23.5. TypeScript checks, 71 automated tests and a production build passed. The local coach walkthrough uses a deterministic MCP client. Studio and the mock desktop preview have separate tests. AGY was skipped. The previous provider boundary issue remains open. The build reports a bundle size warning for the shared rendering code.

The next evaluation should use unfamiliar CELE questions and unscripted follow-ups. Require the coach to identify a confusing representation, inspect the rendered revision, choose an alternative and preserve the underlying quantities.

---

## Historical checkpoint · a7c77c3

The remaining sections describe the earlier freeform build. Its stated gaps, test counts and proposed next milestone are historical. The current behavior is documented above.

**Status — working local visual harness with an external coach.** A coach can construct a scene from geometry, inspect how it appears, and revise the same objects when the student asks a follow-up. The learner can ask from the globe, watch the model form and step through motion. Live AGY tutoring and reliable coverage of arbitrary CELE questions remain unverified.

This snapshot covers the changes since commit `2dcc9e3`. The repository contains the source, tests and selected screenshots. Build output, dependencies, profiles, student sessions and access tokens stay outside Git.

[Run locally](README.md) · [Teaching philosophy](docs/vision.md) · [Architecture](ARCHITECTURE.md) · [Detailed status](docs/implementation-status.md) · [Risks](docs/known-issues.md) · [Roadmap](ROADMAP.md)

## What this build demonstrates

The goal is to let a coach change the explanation when a student says “I still don't understand.” A successful follow-up should preserve relevant objects, introduce a useful new representation and leave the result legible. A static gallery would not satisfy that goal.

### A continuous two-question example

| First question | Follow-up |
| --- | --- |
| Show a curved passage. | Slice it lengthwise and halve the outlet diameter. |
| ![Whole curved passage](docs/benchmarks/passage-whole.png) | ![Narrowed passage with cut wall and labels](docs/benchmarks/passage-cut.png) |

1. A deterministic MCP client constructs a hollow sweep called `passage` with five stations. It reads the drawn revision and projected size.
2. For the follow-up it uses the measured width to choose the camera distance. If the projected box uses less than 52% of the viewport width, the test moves closer. This threshold belongs to the example.
3. The client keeps the ID, cuts through local Z = 0 and captures two cues. The outlet bore radius changes from 0.52 m to 0.26 m. The inlet bore radius remains 0.70 m. The resulting internal diameters are 0.52 m and 1.40 m respectively.
4. The test reads back the saved geometry and checks the projected box for clipping. The diameter labels are authored from the example values. The app does not automatically bind them to later geometry edits.

This demonstrates editable shape, motion and a feedback loop. It makes no prediction about pressure, velocity, discharge or physical wall deformation. The question sequence and command choices are scripted in the [learner test](tests/learner-desktop.mjs).

### A different shape from the same interface

![Folded roof assembled from four triangles](docs/benchmarks/folded-roof.png)

Six local vertices and four indexed triangles describe the folded plate. A coach can replace vertices to create a new form without adding a roof renderer. This surface has no inferred thickness, material strength or structural analysis.

### Shared visual identity

![Same drawbridge before and after the shared renderer update](docs/benchmarks/bridge-visual-comparison.png)

The original globe and tiled horizon surround a scene drawn by the shared learner and Studio renderer. Surface patterns, cool edges, warm section hatching, soft light and anchored note leaders apply across subjects. A coach chooses the object, finish, tint and teaching emphasis. Appearance does not determine engineering properties. Water contours and arrow bands illustrate motion without encoding a measured speed. [Visual language](docs/benchmarks/visual-language.md) · [Motion](docs/benchmarks/motion.md)

## What a coach can do today

| Capability | Working behavior | Boundary |
| --- | --- | --- |
| Construct | Boxes, cylinders, tubes, profile extrusions with holes, curves, paths, meshes and circular sweeps | No general Boolean solids, arbitrary profile lofts or imported CAD workflow |
| Modify | Replace geometry under stable IDs, transform, group, duplicate, isolate, frame, hide and restore | Changing an ID or topology may break continuity. Dependencies between arbitrary parameters are absent |
| Explain | Anchor notes, measure between points, add arrows, vector fields and numeric plots with units | Anchors follow object poses. Local points and authored values may need updating after a shape edit |
| Reveal | Cut supported solids and sweeps along a local axis or oblique plane | One plane per object. Triangle meshes are surfaces and cannot be cut as closed solids |
| Animate | Capture up to 16 cues, vary camera, pose, opacity, geometry, path, easing and spin. Replay or step through the learner clip | Compatible geometry interpolates. Other changes can switch at a cue. Motion does not enforce collision or physics constraints |
| Inspect | Read authored objects, selection, changes, rendered camera, visibility samples and projected bounds | Bounding boxes can overestimate a shape and exclude HTML labels. A visible sample does not prove the whole explanation is clear |
| Compute | Full local XY section properties for supported prismatic solids. Reactions, shear and bending moment for supported simply supported beam cases | Solver coverage is limited. Recompute after input changes. Sweeps and meshes have no automatic section analysis |
| Persist | Restore the last saved scene and timeline in the same profile. Undo and redo up to 32 edits during a Studio session | No named lesson library, persistent undo stack or longitudinal student model |

## Construction contract

- [Version 1 scene schema](src/shared/studio.ts) uses metres and radians, up to 120 objects per stage and up to 64 commands per edit batch. Existing scenes remain readable. Older builds may reject the new geometry kinds.
- [Sweep generation](src/shared/studio-sweep.ts) accepts 2–17 stations separated by at least 5 mm between neighbors. Use an outer radius at each station. Include a smaller bore radius everywhere for a hollow sweep. The sampled path uses centripetal Catmull–Rom interpolation, six spans per interval and 32 sides. Tight bends may intersect themselves.
- Meshes accept 3–512 vertices and 1–1,024 zero-based triangular faces. Missing references, unused vertices and degenerate faces are rejected. The validator does not guarantee a watertight surface or consistent face orientation.
- Mesh and sweep construction share a conservative 65,000-face budget per stage before clipping. For interpolation preserve mesh connectivity and vertex correspondence, or preserve sweep station count and bore presence. Intermediate shapes can still fold.
- [Examples and authoring instructions](docs/benchmarks/freeform.md) cover commands, cut conventions and viewport feedback. Author these shapes through the command panel or MCP. Studio has no dedicated vertex editor.

## How tutoring works

1. The learner opens `npm.cmd run start:coach`. Backtick or **Ask AXIOM** opens a temporary prompt. Submitting hides it. The learner sees the scene and a short floating explanation.
2. An attached native client calls `coach_read` for the pending turn, `scene_inspect` for the authored state and `scene_observe` for recent changes and the drawn view. Without a client the question waits.
3. The client can use `section_analyze` or `beam_analyze` within their supported assumptions. It sends `coach_respond` with the turn ID, base revision, commands and explanation. An empty command list gives a text-only answer. An interrupted, superseded or stale reply cannot overwrite the current turn.
4. Read `scene_observe` again and match the reported revision. The view may be pending. Optional framing reports width and height in viewport pixels plus possible clipping. Bounds can be absent when the box crosses the camera plane. Use feedback to plan the next edit.
5. Studio operator mode offers `scene_apply` and `scene_history` for direct authoring. Learner writes require a pending turn. The two modes share saved scene data. They do not provide unrestricted autonomous edits after the learner reply.

The local endpoint uses authenticated loopback MCP. See [connection steps](docs/benchmarks/learner.md) and [tool definitions](src/runtime/studio-tools.ts). Keep bearer tokens out of source control.

### Provider status

The [earlier Codex evaluation](docs/benchmarks/coach.md) shows an external AI revising a retaining wall after a follow-up. The [Margallos plate exercise](docs/benchmarks/learner.md) covered five questions. These are narrower demonstrations than a blind evaluation across MSTE, HGE and PSAD.

AGY was not used in this checkpoint. The [recorded AGY investigation](docs/research/agy.md) found a startup capability boundary issue. A usage reset alone does not resolve it. Recheck the provider boundary and authentication before claiming integrated tutoring. The mock preview and external coach are separate modes.

## Reproduce and verify

Use Windows PowerShell and Node.js 22.12 or newer. Run in the repository root.

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
npm.cmd run test:learner
```

For manual authoring use `npm.cmd run start:studio`. For the learner use the [token and launch instructions](README.md#axiom-learner-view). The learner test starts its own Electron instance, local authenticated client and temporary profile.

| Evidence | Result and scope |
| --- | --- |
| TypeScript and production build | Passed on Windows with Node.js 22.23.5. Rechecked before publication |
| Automated tests | 49 passed, zero failed or skipped. [Freeform tests](tests/studio-freeform.test.ts) cover bore and section area, invalid inputs, persistence and midpoint interpolation |
| Final learner walkthrough | Passed with a deterministic MCP client on Windows Electron. Covered startup, follow-ups, resize, interruption, rejected stale replies, sweep, roof, bridge, restart and Studio readback |
| Visual inspection | Whole passage, longitudinal cut, roof, globe and narrow learner view inspected. See screenshots above |
| Other checks | Studio and mock desktop walkthroughs passed during the preceding visual pass. Those runs preceded the final freeform changes. Separate operator and calculation desktop suites were not rerun for this checkpoint |

Earlier desktop runs saw intermittent timing and resize failures. The Studio test now waits for the displayed revision and verifies the stored revision. The learner test checks transitions separately for new subjects and same-object edits. A passing run does not establish consistent timing on other hardware.

## Next milestone and acceptance criteria

**Proposed next step — parametric relationships.** Give the coach a way to change one named value and keep dependent geometry, labels and checked calculations synchronized.

- Change the outlet diameter once. Verify the bore, attached dimension and displayed value agree after playback, undo and reload.
- Reject inconsistent dimensions and dependency cycles without committing a partial scene.
- Test unfamiliar questions and unplanned follow-ups in MSTE, HGE and PSAD. Record where a missing construction tool, a calculation gap or a coaching choice causes failure.
- Evaluate AGY separately when available. Require a successful connection, a fresh question, an unscripted revision, visual readback, interruption and recovery before marking live tutoring ready.

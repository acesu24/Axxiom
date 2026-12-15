# AXIOM Capabilities

Current verified capabilities as of **14 December 2026 (Build 23)** — **191 / 191 automated tests passing**, Windows Electron `test:learner` and `test:operator` passing.

## 0. Programmable Spatial Execution & Engine Reflection *(Build 23)*
- **QuickJS WASM spatial programs (`src/runtime/spatial-script.ts`, MCP `scene_exec` & LiveCoach `{"program":"..."}`):** AI authors compact JavaScript using the `ax.*` API (loops, `ax.ring`, `ax.grid`, `ax.linspace`, `ax.vec`, seeded `ax.rand`, primitives, curves, lofts, revolves, booleans, surfaces, particles, plots, inline `ax.solveBeam` / `ax.solveCele` / `ax.measure`, reactive `ax.model`, `ax.explore`, `ax.cue`, `ax.explode`, `ax.inspect`) executing locally in 10–86 ms with strict WASM memory, timeout, stack, command (160), and payload isolation.
- **Unreal-inspired engine reflection (`src/runtime/engine-reflection.ts`, MCP `engine_reflect`):** Tiered on-demand capability discovery (`discovery`, `signatures`, `detail`, `scene_query`) with cached compact digests and extensible capability registration (`v2.0.0`).
- **Granular turn telemetry & progressive UI stages (`src/runtime/telemetry.ts`):** Measures `agyInitMs`, `ttftMs`, `modelInferenceMs`, `scriptExecMs`, `validationMs`, `previewRenderMs`, retries, and per-round tokens while streaming live stage feedback to the learner HUD.
- **Configurable AI HUD styles & 3D orientation gizmo:** 4 output text styles (`hud`, `subtitle`, `draggable`, `editorial`), 5 live themes, 12 local slash commands, and non-obtrusive corner X/Y/Z axis orientation gizmo with view-snap.

## 1. Geometry & Visual Representations
- **Primitives & extrusions:** Boxes, cylinders, hollow tubes, arbitrary XY profiles with up to 8 interior voids, oblique/axial section planes with capped voids.
- **Freeform & procedural:** Indexed triangle meshes (up to 512 vertices / 1,024 faces), variable-radius hollow/solid circular sweeps, lofts, revolutions, two-primitive CSG Booleans (`three-bvh-csg`), parametric XYZ surfaces, particle fields, bend/twist modifiers.
- **Diagrams & fields:** Arrows, polylines, Catmull–Rom curves, labeled numeric plots with live formula traces, scaled vector fields with pulse animation, surface scalar color maps and magnified displacement.
- **Annotations & assemblies:** Object-anchored notes with intelligent label placement, world/object Euclidean dimensions, hierarchical groups, branch duplication, and object/group isolation.

## 2. Deterministic Engineering & Parametric Models
- **Reactive model graph:** Named inputs with limits/units, bounded arithmetic formulas, object/note bindings, dependency cycle detection.
- **Deterministic solvers:** Full transverse XY section properties (`section_analyze`) and simply supported beam statics (`beam_analyze` / `model.beam`) with reactions, shear, and bending moment diagrams.
- **Verification:** Unit-aware declared `model.checks`, timeline motion interval sampling (`scene_verify`), independent single-control sampling, and **joint multi-control limit corner verification** (all $2^k$ extreme corners for up to 4 controls).

## 3. Agentic Tool Harness & Visual Self-Correction
- **Bounded agentic tool loop in `LiveCoach`:** AGY can invoke deterministic AXIOM tools (`beam_analyze`, `section_analyze`, `scene_measure`, `scene_verify`, `scene_capabilities`, `scene_snapshot`) within a strict 2-call tool budget before issuing a visual draft.
- **Private preview & recovery:** Renders proposed drafts off-screen at learner size, checks ray occlusion, opaque ID silhouette coverage, pin visibility, plot overlaps, and automatically retries diagram fit, permitted orbit, and plot recomposition (`stack`/`beside`/`frame`).
- **Auto-surface pin inspection:** Default `draw` tags automatically opt into whole-object surface pin relocation while preserving locked explicit pins.

## 4. Interactivity, Persistence & Fast Follow-Ups
- **Learner controls:** Up to 4 simultaneous bounded sliders, direct 3D spatial drag handles, floating MathML equation steps with linked highlights, and linked close-up/split detail views.
- **Local fast-path (<200 ms, 0 provider calls):** Handles direct assignments (`set/change/adjust <x> to <val>`), limits (`min`/`max`), relative edits (`increase/decrease by`, `double`/`halve`), and camera presets (`front/top/side/iso view`, `zoom in/out`).
- **Spatial memory & checkpoints:** Revision-checked undo/redo (32 edits), named scene snapshots (up to 8, auto-captured before `clear`), teaching context (`lesson` goals/assumptions/held quantities), and bounded recent turn & adjustment memory.

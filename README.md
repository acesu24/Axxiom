# AXIOM

**A programmable 3D learning environment for AI-guided engineering education.**

AXIOM is a local-first desktop workspace where an AI coach can build, inspect, and revise interactive engineering models while a student learns. Instead of explaining a concept only through text or static diagrams, the coach can construct geometry, expose variables, move the camera, animate a process, and respond to follow-up questions by editing the same scene.

The project begins with civil engineering and engineering mathematics, with a particular focus on preparation for the Philippine Civil Engineers Licensure Examination (CELE). The longer-term goal is a reusable visual teaching instrument for other STEM disciplines.

**Working research prototype · TypeScript · Three.js · Electron · Model Context Protocol (MCP)**

[Build state and screenshots](STATE.md) · [Live Codex evaluation](docs/benchmarks/coach.md) · [Architecture](ARCHITECTURE.md) · [Roadmap](ROADMAP.md) · [Current limitations](docs/implementation-status.md)

## Why AXIOM?

A student can know a formula without understanding what it describes. When a student asks “Why does this wall overturn?” or “What happens if I halve this pipe diameter?”, a conventional explanation may require another diagram or a completely new example.

AXIOM treats the **visual scene as persistent conversational context**. An AI coach can preserve the objects the student already understands, change the representation around them, and verify that the new explanation is visible. Students retain control of the camera and can explore the model directly.

## In action

### Live Codex + MCP demonstration

Codex connected to the authenticated local MCP interface, constructed a retaining wall and soil model, and verified that the scene rendered. When a simulated student asked why increasing lateral pressure tends to overturn the wall, Codex inspected the existing objects, changed to a side view, added pressure and overturning arrows, corrected an overlapping caption, and checked the rendered revision. The wall and soil retained their original object identities.

| Initial explanation | Follow-up in the same scene |
| --- | --- |
| ![Initial retaining wall and footing](docs/benchmarks/studio-retaining-wall-initial.png) | ![Retaining wall with lateral pressure and overturning arrows](docs/benchmarks/studio-retaining-wall-followup.png) |

[Read the live evaluation and engineering assumptions →](docs/benchmarks/coach.md)

### Interactive engineering models

| Live analytical diagrams | Surface fields and displacement |
| --- | --- |
| ![Moving beam load with reaction, shear and moment diagrams](docs/benchmarks/diagram-probe.png) | ![Beam deflection and cross-section stress field](docs/benchmarks/field-beam.png) |
| [Moving loads and linked plots](docs/benchmarks/live-diagrams.md) | [Stress fields and animated vectors](docs/benchmarks/fields.md) |

These screenshots come from documented desktop benchmarks. The beam and field examples use stated analytical models, not a general-purpose finite-element or CFD solver.

## What works today

| Capability | Implementation and evidence |
| --- | --- |
| Agent-operated scene editing | Local MCP tools for inspecting scenes, applying structured edits and checking rendered revisions. [Operator walkthrough](docs/benchmarks/observation.md) |
| Persistent spatial context | Stable object identities, assemblies, undo/redo and local recovery across restarts. [Assemblies](docs/benchmarks/assemblies.md) |
| Parametric geometry | Named inputs, derived expressions, reactive bindings, procedural solids, cuts and editable meshes. [Parameters](docs/benchmarks/parameters.md) |
| Student exploration | Bounded sliders and direct spatial handles that update linked geometry, formulas and diagrams. [Handles](docs/benchmarks/handles.md) · [Multiple inputs](docs/benchmarks/multi.md) |
| Engineering calculations | Section properties, ideal simply supported beam reactions, shear and moment plots, and documented closed-form teaching examples. [Calculations](docs/benchmarks/calculations.md) |
| Visual feedback | Camera framing, occlusion checks, anchored annotations and permission-aware view correction. [Inspection](docs/benchmarks/inspection.md) |
| Animated explanations | Particle-to-model transitions, teaching timelines, object motion, coordinated input changes and replay. [Animation](docs/benchmarks/swarm.md) · [Timeline](docs/benchmarks/timeline.md) |
| Engineering verification | Dry-run checks for declared constraints, units and sampled motion before accepting a revision. [Verification](docs/benchmarks/verification.md) |

## Architecture at a glance

```mermaid
flowchart TD
    S[Student question or interaction] --> C[External AI coach]
    C -->|Authenticated local MCP| M[Scene tools and observation]
    M --> V[Scene validation and engineering calculations]
    V --> E[Shared editable scene state]
    E --> R[Three.js renderer]
    R --> L[Learner view and Scene Studio]
    L -->|Viewport feedback and follow-up| M
    L -->|Direct learner controls| E
```

The scene engine is independent of the inference provider. Studio can run without AI; a compatible external MCP coach can operate the same workspace. The learner retains manual control of the view.

[Architecture decisions and implementation](ARCHITECTURE.md)

## Development status

As documented in the **13 December 2026** build state, the latest surface-field benchmark reported **106 passing automated tests**, alongside Windows Electron replays and reduced-motion visual checks. A separate live Codex evaluation demonstrated an unscripted retaining-wall follow-up; a six-scene CELE study reported six preserved-scene revisions, with four of twelve views flagged for visual review.

These are documented prototype results, not a claim of universal tutoring accuracy. Live AGY tutoring remains blocked by provider capability validation; fully autonomous lesson planning, broader engineering coverage, and classroom effectiveness have not been established.

[Detailed verification and known issues](STATE.md) · [Risk register](docs/known-issues.md)

## Next six months — development goals

| Period | Planned focus | Target outcome |
| --- | --- | --- |
| Month 1 | Reliability and evaluation | Broaden unfamiliar CELE questions and multi-turn scene regression tests; improve visual and numerical error reporting. |
| Month 2 | Agent orchestration | Harden the MCP observation–edit–verify loop, recovery behavior and safe tool boundaries. |
| Month 3 | Engineering coverage | Extend validated reusable teaching models across structural, geotechnical, hydraulic and engineering mathematics topics. |
| Month 4 | Adaptive learning | Improve lesson context, linked equations, misconception-driven follow-ups and learner exploration. |
| Month 5 | Usability and access | Explore problem import, voice input, accessibility and desktop packaging. |
| Month 6 | Evaluation and release preparation | Document reproducible benchmarks, test with learners where feasible, and prepare a usable public prototype release. |

Codex is both a development collaborator and an evaluated external operator for AXIOM. Extended access would support implementation, regression testing, architecture reviews and experiments with agent-driven visual teaching. The milestones above are proposed goals, not completed features.

[Full technical roadmap](ROADMAP.md) · [Teaching philosophy](docs/vision.md)

## Run locally

**Requirements:** Node.js 22.12 or newer. The documented desktop verification uses Windows and PowerShell.

The following sections retain the original setup commands and technical walkthroughs.

## Check what the student can see

A coach can ask AXIOM to keep selected parts in view, report obstructions and change the angle when permitted. The learner retains manual camera control. [Before and after, command examples and limitations](docs/benchmarks/inspection.md)

## Change a scene with one input

[Parameter and geometry guide](docs/benchmarks/parameters.md) · [Pipe model](docs/benchmarks/continuity.json) · [Five procedural examples](docs/benchmarks/procedural.json)

The current build adds a shared expression evaluator, reactive scene bindings and generated geometry. In Studio, load a command batch with **Commands**, then use **Parameters** to edit a diameter, span or other input. The coach can submit the same edit over MCP. Example batches clear the current workspace. Use a separate profile for experiments.

## AXIOM learner view

The local coach mode opens the original particle startup. Press backtick to ask a question. The prompt closes after submission, and the existing Studio renderer draws the coach's scene with floating notes and a short explanation. The workbench and learner view open the same saved scene.

```powershell
npm.cmd ci
npm.cmd run build
$env:AXIOM_OPERATOR_TOKEN = node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
npm.cmd run start:coach
```

Connect a native MCP coach client to the local endpoint with the token from the launching environment. The app holds the current question while it waits for the coach. [Connection and verification](docs/benchmarks/learner.md)

The learner globe floats above a three-dimensional tiled horizon. Its particles follow the shape of the incoming model or a path supplied by the coach. Timed Studio cues can then animate a cut, model, camera or assembly. Press Esc to skip to the final pose. Camera changes keep the current object in place. [Animation and verification](docs/benchmarks/swarm.md)

[Coach motion and materials](docs/benchmarks/motion.md) covers independent motion tracks, replay controls, surface finishes and a working bridge example.

[Freeform construction](docs/benchmarks/freeform.md) covers variable-radius sweeps, editable triangle meshes and viewport framing feedback.

[Visual language for coaches](docs/benchmarks/visual-language.md) describes the shared surface styles, colors, markers and annotation placement that every new scene inherits.

## Scene Studio

Scene Studio opens an empty workspace for composing and editing 3D explanations. Use the object palette, inspector, cuts and camera controls, or press backtick to enter a batch of structured commands. Each batch edits the current scene. The latest scene is saved locally.

Use **Profile** to extrude a custom outline and **Dimension** to measure between world points or points attached to objects. An attached endpoint follows the object’s position and rotation. [Profile and dimension walkthrough](docs/benchmarks/profiles.md)

Profiles can have internal voids. Cut solids along a local axis or enter a custom plane normal. Use Commands or the local MCP interface to add curves, data plots, and scaled vector fields alongside the solids. [Drawing walkthrough and command examples](docs/benchmarks/drawing.md)

Mark sibling objects and choose **Group marked** to move them as an assembly. **Duplicate** copies an assembly with its internal references. **Isolate** focuses on a selected object or group, and **Show all** restores the view. [Assembly walkthrough](docs/benchmarks/assemblies.md)

Capture named cues in the teaching timeline. Play, pause, change the speed, scrub to a detail, or show the first and final views side by side. [Timeline walkthrough](docs/benchmarks/timeline.md)

An opt-in local MCP connection can inspect the student's selection and rendered view, apply an edit, and check that Studio drew the new revision. [Operator walkthrough](docs/benchmarks/observation.md)

The operator can also compute transverse section properties and simply supported beam reactions. Studio accepts the returned annotation, reaction arrows, shear plot, and bending-moment plot as scene objects. [Calculation walkthrough](docs/benchmarks/calculations.md)

In a live evaluation, Codex operated Studio through MCP and responded to a follow-up by turning the same retaining wall and adding pressure arrows. [Before and after](docs/benchmarks/coach.md)

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run start:studio
```

Scene Studio uses the local scene engine and runs without an inference provider. [Studio controls and evidence](docs/benchmarks/studio.md)

The build verification includes automated tests and Windows desktop checks for Studio editing, MCP inspection, calculations, and restart recovery. [Verification commands and results](docs/implementation-status.md#verification)

## Scripted tutor preview

Use Node.js 22.12 or newer. From this directory, run:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run start:mock
```

Press the backtick key or click **Ask AXIOM**. Enter **Teach me the parallel axis theorem**. Drag to orbit and move the axis-distance slider to see the area moment recalculate. Ask **I think the transfer is linear and it will double** to exercise the preview's corrective teaching beat. **Esc** interrupts a running turn, and **F11** toggles fullscreen.

Mock mode is explicitly labeled **Mock runtime** in the app. It uses local, deterministic teaching fixtures and keeps its session separate from the AGY session.

## AGY

`npm start` selects the official AGY CLI adapter. It uses the standard Windows installation path or an absolute `AXIOM_AGY_PATH` pointing to `agy.exe`. The adapter checks the capabilities reported by an isolated tutor instance before forwarding student text. AGY 1.5.9 fails that check on this machine. The live provider remains blocked at startup validation. [AGY findings](docs/research/agy.md)

## Verify and resume development

- `npm run check` checks the renderer and desktop TypeScript.
- `npm test` runs engineering, MCP, interruption and persistence tests.
- `npm run test:desktop` runs the Electron interaction and captures evidence in `test-results/`.
- `npm run test:studio` exercises authoring, assembly edits, and timeline playback in Electron. It captures evidence in `test-results/studio/`.
- `npm run test:operator` exercises the live operator connection and checks the rendered result in Electron.
- `npm run test:learner` exercises the original learner shell with the local coach and Studio renderer.
- [Architecture](ARCHITECTURE.md), [studio walkthroughs](docs/benchmarks/studio.md), and [risk register](docs/known-issues.md).

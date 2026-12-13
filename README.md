# AXIOM

AXIOM is a local-first 3D workspace for explaining civil engineering concepts. A coach can build and revise a scene as the student asks to see more.

[Build state and screenshots](STATE.md) · [Aim and teaching philosophy](docs/vision.md) · [Current build and limitations](docs/implementation-status.md) · [Roadmap](ROADMAP.md)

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

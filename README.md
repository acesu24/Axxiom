# AXIOM — 3D Visual Intelligence & Concept Visualization Harness for Engineering Students

<p align="center">
  <img src="build-resources/icon.png" alt="AXIOM Logo" width="108" />
</p>

<p align="center">
  <strong>A programmable, local-first 3D spatial learning harness for engineering concept visualization, interactive derivations, and Civil Engineering (CELE) review.</strong>
</p>

<p align="center">
  <code>Windows Desktop App (v1.0.0)</code> ·
  <code>Three.js 3D Engine</code> ·
  <code>QuickJS WASM Programmable Sandbox</code> ·
  <code>Model Context Protocol (MCP)</code> ·
  <code>AGY CLI AI Driver</code>
</p>

---

## What Is AXIOM?

Engineering students often memorize formulas without ever *seeing* what those equations physically describe — why a retaining wall overturns, how shear and bending moment shift along a beam, what happens inside a cut pipe when diameter halves, or why hydrostatic pressure builds linearly with depth.

**AXIOM is a 3D visual harness and concept visualization workspace** built for engineering students — especially Civil Engineering students and Philippine **CELE** (Civil Engineers Licensure Examination) reviewees studying **MSTE**, **HGE**, and **PSAD**, as well as STEM learners exploring physics, math, and geometry.

Instead of giving you static textbook images or walls of chat text, AXIOM turns an AI coach into an active 3D spatial instrument:
- Ask any engineering concept question in plain language — no 3D CAD commands required.
- Watch the 3D model materialize from AXIOM's particle globe with live dimensions, forces, cutaways, plots, and animations.
- Drag sliders and 3D handles to test *"what if I double the load or cut this in half?"* and watch geometry, equations, and plots update together in under **200 ms** locally.
- Ask follow-up questions (*"Bring me closer to the crest"*, *"Slice it lengthwise"*, *"Show why that formula has a ½"*) while keeping the exact same 3D objects on screen.

---

## Important: AI Driver, Requirements & Current Limits

> [!IMPORTANT]
> **AI Integration Notice — AGY CLI Primary Driver**
>
> AXIOM is a **visual 3D harness and orchestration engine**, not a bundled cloud LLM service.
> - **Built-in Live AI mode (`AXIOM.exe` / `npm run start:live`) primarily uses Google Antigravity CLI (`agy.exe` / AGY CLI) as its AI driver and orchestrator.**
> - **Zero credentials are bundled** in AXIOM or this repository. Live AI generation uses your own locally installed, signed-in AGY CLI (`%LOCALAPPDATA%\agy\bin\agy.exe`, or a custom path via `AXIOM_AGY_PATH`) and consumes your own AGY model quota.
> - **Alternative AI Drivers (MCP):** You can also connect **external MCP clients** (such as Codex, Claude, or Antigravity IDE) to AXIOM's authenticated local **17-tool MCP server** (`--axiom-operator`) without using the built-in AGY driver.
> - **Works Offline Without AI:** **Scene Studio** (`--axiom-studio`), the **Interactive Mock Tutor** (`--axiom-mock`), local sliders/3D handles, camera orbit, snapshots, and deterministic calculators all run **100% locally with no AI provider required**.

### Honest Technical Limitations (v1.0.0)
- **AI latency depends on the upstream provider:** Local QuickJS geometry execution takes `10–86 ms` and local slider updates take `<200 ms`, but generating a brand-new 3D scene via AGY CLI takes roughly **12–60 seconds** depending on the chosen model (`gemini-4-hydrogen-low`, `gemini-4-neon-low`, etc.), prompt complexity, and whether a retry is needed.
- **Analytical & instructional engineering models (not full FEA/CFD):** Built-in deterministic solvers verify stated analytical equations (beams, cross-sections, weirs, hydrostatic pressure, Rankine earth pressure, Mohr's circle, 2D trusses, survey curves). AXIOM is a concept-learning and problem-visualization instrument — not a replacement for certified finite-element analysis (FEA), CFD, or structural design sign-off software.
- **Occasional AI script retries on complex prompts:** Because AXIOM generates original 3D programs on the fly rather than pulling from hardcoded templates, complex prompts can occasionally hit the 3-attempt verification budget if the AI emits an invalid binding path or helper syntax.
- **Platform:** Official v1.0.0 packaged installers target **Windows 10/11 (x64)**. Because this is an independent open-source release without a paid EV code-signing certificate, Windows SmartScreen may display *"More info → Run anyway"* on first launch.

---

## Visual Showcase

| Continuous 3D Follow-Up (Retaining Wall → Pressure & Overturning) | Live Moving Loads, Shear & Bending Moment Diagrams |
| :---: | :---: |
| ![Retaining wall follow-up with lateral earth pressure and overturning arrows](docs/benchmarks/studio-retaining-wall-followup.png) | ![Moving beam load with live reactions, shear and bending moment plots](docs/benchmarks/diagram-probe.png) |

| Arbitrary Physics Bending & Step-Locked Derivations | Multi-Page PDF / Problem Figure 3D Reconstruction |
| :---: | :---: |
| ![Step-locked derivation with geometric reasoning, unit cancellation, and 3D highlighting](docs/benchmarks/build13-deriv-step2.png) | ![Reconstructed 3D cantilever beam from a multi-page engineering review PDF](docs/benchmarks/phase9-pdf-page2.png) |

| Longitudinal Cutaways & Reactive Continuity | 10 Live Spatial Themes & Customizable HUD |
| :---: | :---: |
| ![Cutaway pipe showing reduced outlet diameter and flow labels](docs/benchmarks/passage-cut.png) | ![AXIOM 10 coordinated spatial themes and particle globe](docs/benchmarks/theme-gallery.png) |

---

## Everything Included in the AXIOM Harness

### 1. Programmable 3D Spatial Engine (`QuickJS WASM` Sandbox)
- **Full 3D Geometry Construction:** Boxes, cylinders, hollow tubes, spheres, cones, arrows, polylines, smooth parametric curves, extruded concave profiles with interior voids, variable-radius sweeps, multi-section lofts, surfaces of revolution, parametric XYZ equation surfaces, indexed triangle meshes, and **ASCII OBJ/STL 3D mesh import**.
- **Solid Operations & Cutaways:** Multi-primitive **CSG Booleans** (union, intersection, difference up to 8 operands) and axial or oblique **section cutaways** with hatched cut faces and inferred solid caps.
- **Algorithmic & Procedural Generation:** Sandboxed `QuickJS WebAssembly` runtime (`16 MiB` memory cap, `750 ms` timeout, zero filesystem/shell/network access) letting the AI write loops, rings (`ax.ring`), grids (`ax.grid`), vector math, custom parametric assemblies, and up to 160 atomic commands per scene in `10–86 ms`.
- **Fields, Flows & Engineering Visuals:** Continuous scalar heat maps / stress contours, scaled 3D vector fields, animated streamlines / particle flows, 2D analytical plots with shared live cursors, linked detail/split-view magnifiers, and world/object-anchored dimension lines.

### 2. Deterministic Civil Engineering & CELE Solvers
All engineering quantities are calculated deterministically rather than guessed in free text:
- **PSAD (Structural Analysis & Design):** Simply supported beam reactions, shear $V(x)$, bending moment $M(x)$, and deflection diagrams; transverse XY cross-section area, centroid, and centroidal moments of inertia ($I_x, I_y, I_{xy}$); Mohr's circle & principal stresses; 2D truss joint & member forces.
- **HGE (Hydraulics & Geotechnical):** Open-channel & weir discharge, hydrostatic pressure distributions & resultants, Rankine active/passive lateral earth pressure.
- **MSTE (Mathematics, Surveying & Transportation):** Vertical parabolic curves, horizontal circular curves, survey grade & geometry, plus arbitrary mathematical functions (`pow`, `sqrt`, `sin`, `cos`, `tan`, `abs`, `round`, `sign`, etc.).

### 3. Live Reactive Mathematics & Step-Locked Derivations
- **Interactive Sliders & 3D Handles:** Up to 4 linked bounded sliders per scene plus direct 3D drag handles on dimensions and moving objects — updating geometry, formulas, and analytical plots locally in `<200 ms`.
- **5-Part Step-Locked Derivations:** Each derivation step pairs (1) geometric physical *"why"*, (2) symbolic KaTeX/MathML algebra, (3) live substituted numbers, (4) unit-cancellation trail (e.g., $\text{kN}\cdot\text{m} \times \text{m} / \text{m}^4 = \text{kPa}$), and (5) **color-coded hover-to-3D highlighting** + synced 3D camera/animation cues.
- **Arbitrary Physics Choreography:** Up to 16 named animation cues with `inputTracks`, progressive construction, exploded views, pause/replay (`[R]`), and timeline scrubbing.

### 4. Visual Self-Correction & Private Preview Verification
Before showing a generated 3D scene to the student, AXIOM renders a private learner-sized preview and automatically checks:
- Ray-cast occlusion and opaque-ID pixel silhouette visibility
- 2D callout / label overlap with automatic label repulsion
- Viewport framing, clipping, and automatic diagram fit / permitted orbit recovery
- Multi-control joint limit-corner stability (verifying parameter extremes before committing)

### 5. Problem Figure & Multi-Page PDF Reconstruction
- Attach or paste a **PNG, JPEG, WebP screenshot, or multi-page PDF** problem sheet directly in the AXIOM prompt bar.
- AXIOM extracts dimensions, supports, loads, and units to build an editable 3D reconstruction with a toggleable **Source Figure comparison panel** (`/source`).

### 6. Dual MCP Architecture (External 17-Tool + Slim 4-Tool Native)
- **External MCP Operator (`--axiom-operator`):** Full authenticated loopback HTTP **17-tool MCP interface** (`scene_exec`, `engine_reflect`, `scene_apply`, `scene_inspect`, `scene_observe`, `scene_measure`, `scene_verify`, `scene_capabilities`, `scene_snapshot`, `scene_restore`, `scene_history`, `section_analyze`, `beam_analyze`, `cele_analyze`, `coach_read`, `coach_preview`, `coach_present`, `coach_respond`) for **Codex, Claude, and Antigravity IDE**.
- **Built-In Native MCP (`--axiom-live-mcp`):** Optimized **4-tool slim profile** (`10,224 B` schema payload — `>70%` smaller), shared turn-scoped retry budgets (max 3 attempts), compact ~300 B diagnostics with on-demand screenshots (`includeScreenshot: true`), and `26k`-token warm session recycling.

### 7. Immersive Spatial UI, Themes, Sound & Slash Commands
- **Chatless Fullscreen 3D Canvas:** Interactive **XYZ orientation gizmo**, soft shadows, living animated horizon, and Axiom / Alaya particle globes.
- **10 Live Spatial Themes:** Cyan Abyss, Emerald Observatory, Obsidian Gold, Aurora Violet, Blueprint Cobalt, and 5 additional coordinated palettes (updating UI, horizon, globe, and scene accents live).
- **4 AI Output Styles (in `/settings`):** Floating Glass Telemetry Card (HUD), Cinematic Centered Subtitle, Draggable/Dockable Insight Card, and Minimalist Editorial Rail.
- **Procedural Mystery Web Audio Soundscape:** Ambient harmonic drone + subtle spatial interaction FX with independent volume sliders and mute (`/sound`).
- **Local Fast-Path & Slash Commands (`<100 ms`, 0 AI calls):**
  - `/home` — return to the AXIOM globe
  - `/model [name]` — browse and switch live AGY models on the fly (e.g., `/model hydrogen`, `/model neon`)
  - `/settings` — open themes, audio, 3D quality, output style, unit system (`SI`/`Imperial`), and model settings
  - `/theme <name>` · `/replay` · `/undo` · `/reset` · `/snapshot <name>` · `/restore <name>` · `/source` · `/sound` · `/fullscreen` · `/help`
  - Natural local edits like `"Set width to 2.5 m"`, `"Double load"`, `"Top view"`, `"Zoom in"` run instantly without waiting for the AI.

---

## Download & Quick Start (Windows Official Build v1.0.0)

### Option 1 — Official Windows Installer or Portable App (Recommended)
Download from the **[Releases](https://github.com/acesu24/Axxiom/releases)** page:
- **`AXIOM-Setup-1.0.0.exe`** — Standard Windows installer with Start Menu & Desktop shortcuts.
- **`AXIOM-1.0.0-portable.exe`** — Zero-install standalone executable.

**Launch modes:**
- **Double-click `AXIOM.exe`** — Launches the full Live 3D AXIOM Spatial Harness (uses your local signed-in **AGY CLI**).
- **`AXIOM.exe --axiom-studio`** — Launches **Scene Studio** (100% offline 3D authoring, parameters, cuts, and timeline).
- **`AXIOM.exe --axiom-mock`** — Launches the **offline scripted parallel-axis theorem demo** (zero AI needed).
- **`AXIOM.exe --axiom-operator`** — Starts the local authenticated MCP server (`AXIOM_OPERATOR_TOKEN`) for external AI coaches (Codex, Claude, Antigravity IDE).
- **`AXIOM.exe --axiom-live-mcp`** — Runs built-in Live AXIOM using the slim 4-tool Native MCP loop instead of Warm Programmable mode.

**Controls inside AXIOM:**
- `` ` `` (Backtick) or **Ask AXIOM** — Open prompt bar / slash commands
- **Drag / Scroll** — Orbit and zoom 3D model
- **Click X / Y / Z gizmo** — Snap orthographic camera view (double-click center to reset)
- **`R`** — Replay 3D animation · **`H`** — Toggle explanation card · **`Esc`** — Interrupt generation · **`F11`** — Toggle fullscreen

### Option 2 — Run or Build From Source
Requires **Node.js 22.12+** on Windows:

```powershell
git clone https://github.com/acesu24/Axxiom.git
cd Axxiom
npm.cmd ci
npm.cmd run build

# Full Live 3D Harness (requires signed-in AGY CLI)
npm.cmd run start:live

# Offline Scene Studio (no AI required)
npm.cmd run start:studio

# Offline Interactive Demo (no AI required)
npm.cmd run start:mock

# Package Windows Installer & Portable .exe into dist/
npm.cmd run package:win
```

### Connecting an External MCP Coach (Codex / Claude / Antigravity)
```powershell
$env:AXIOM_OPERATOR_TOKEN = node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
npm.cmd run start:coach
# Endpoint printed on startup: http://127.0.0.1:47831/mcp (Bearer token auth)
```

---

## Security & Verification

- **Strict Electron Isolation:** Renderer runs with `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, strict CSP, and custom `axiom://` protocol.
- **Sandboxed Programmable Scripts:** AI-generated `ax.*` scripts execute inside fresh `QuickJS WebAssembly` VMs with hard memory/stack/time limits and zero host/shell/FS/network access ([Security Threat Model](docs/decisions/0004-programmable-spatial-engine-security.md)).
- **Verified Regression & Benchmark Suites:**
  - `npm.cmd run check` — TypeScript check (0 errors)
  - `npm.cmd test` — **197 / 197 automated tests** (engineering solvers, sandbox escape resistance, MCP contracts, reactive bindings, preview repair, persistence)
  - `npm.cmd run test:learner` & `npm.cmd run test:operator` — Live Windows Electron desktop & MCP verification
  - Live CELE & MCP benchmarks documented transparently (including failed cases) in [BENCHMARKS.md](BENCHMARKS.md) and [docs/benchmarks/build24-native-mcp-optimization.md](docs/benchmarks/build24-native-mcp-optimization.md).

---

## Documentation Map

- **[ARCHITECTURE.md](ARCHITECTURE.md)** — Subsystem boundaries, rendering pipeline, and runtime contracts
- **[HARNESS.md](HARNESS.md)** — Universal 3D visual harness and 17-tool / 4-tool MCP reference
- **[CAPABILITIES.md](CAPABILITIES.md)** & **[LIMITATIONS.md](LIMITATIONS.md)** — What AXIOM can and cannot do
- **[BENCHMARKS.md](BENCHMARKS.md)** — Reproducible unit, desktop, 200-question CELE, and Native MCP telemetry results
- **[ROADMAP.md](ROADMAP.md)** · **[STATE.md](STATE.md)** · **[CHANGELOG.md](CHANGELOG.md)** · **[KNOWN_ISSUES.md](KNOWN_ISSUES.md)**

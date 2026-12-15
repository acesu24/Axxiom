# AXIOM Changelog

## 2026-12-14 (Build 24) — Native MCP Optimization, Shared Turn Budgets & 11-Dimension Telemetry

### Implemented
- **Compact 4-Tool Native MCP Profile (`src/runtime/studio-tools.ts`, `src/desktop/main.ts`):**
  - Built-in Native MCP (`--axiom-live-mcp`) now uses `{ slim: true }`, exposing only 4 core tools (`scene_exec`, `engine_reflect`, `coach_read`, `scene_snapshot`) at **`10,224 B`** (`>70%` schema byte reduction) while preserving the **full 17-tool external MCP interface** untouched for Codex, Claude, and Antigravity IDE.
- **Shared Turn-Scoped Retry Budgets & Host Runaway Guard (`src/runtime/mcp-turn-budget.ts`, `src/desktop/studio-operator.ts`, `src/runtime/live-mcp-session.ts`):**
  - Stored `execAttempts` (max 3), `mcpCalls` (max 6), `toolDefinitionBytes`, `toolResponseBytes`, `retryMs`, `firstVerifiedPresentAt`, and `onPresented` in a single turn-scoped `McpTurnTracker` shared across pooled `McpServer` instances.
  - Added host-level `maxAgentSteps = 8` termination guard in `LiveMcpSession` and bumped loopback HTTP `keepAliveTimeout` to `60s` (`requestTimeout: 30s`, `headersTimeout: 15s`).
- **Compact Machine-Readable Diagnostics + On-Demand Visuals (`src/runtime/studio-tools.ts`, `src/runtime/spatial-script.ts`):**
  - Slim `scene_exec` returns compact `{ status: "presented", rev, objs }` (**92 B**) or compact `{ status, attempt, remaining, issues[], hint }` (~300 B) while preserving on-demand `includeScreenshot: true` and `includeFullView: true`.
  - Fixed `ax.note` world-position anchoring so world-coordinate notes emit `at` rather than invalid `note.anchor`.
- **Empirically Tuned Session Recycling & Experimental Early Completion (`src/runtime/live-mcp-session.ts`, `src/desktop/main.ts`):**
  - Benchmarked `8k`, `14k`, and `26k` thresholds and set `DEFAULT_MCP_RECYCLE_TOKENS = 26_000` (configurable via `--axiom-mcp-recycle=<n>`).
  - Added opt-in `--axiom-mcp-early-complete` with a safe background `drainingTurn` barrier preventing Turn 2 stdin corruption (normal protocol lifecycle retained as default).
- **11-Dimension Granular Telemetry & Process-Delta Usage Accounting (`src/runtime/telemetry.ts`, `src/runtime/live-cli.ts`, `src/runtime/live-mcp-session.ts`, `src/runtime/live-coach.ts`, `tests/bench-mcp-evolution.mjs`):**
  - Tracked `inputTokens`, `outputTokens`, `reasoningTokens`, `cachedTokens`, `toolDefinitionBytes`, `toolResponseBytes`, `remoteInferenceRounds`, `mcpCallCount`, `retryMs`, `firstVerifiedPresentMs`, and `totalTurnMs`.
  - Fixed persistent `stream-json` cumulative `usage`/`num_turns` subtraction in both `WarmVisualSession` and `LiveMcpSession` so per-turn telemetry reports exact incremental token deltas while session recycling tracks true cumulative context size.
  - Added `--axiom-model=<id>` CLI override with `lockedCliModel` guard for reproducible cross-model benchmarking.

### Verified
- `npm run check`: **0 errors**
- `npm test`: **197 / 197 passed** (added slim-profile schema reduction & shared turn-budget tests in `tests/mcp-ergonomics.test.ts`)
- `npm run build`: **0 warnings**
- `npm run test:learner` & `npm run test:operator`: **Passed** on Windows Electron
- Live benchmarks (`docs/benchmarks/build24-native-mcp-optimization.md`): `26k` Native MCP Neon **3/4 (75%, 61.56s wall, -46.7% vs. Build 23, -60.8% raw / -69.7% incr. tokens)**; Warm Programmable Hydrogen **3/4 (75%, 22.16s p50, 11.77s `cross-orbital`, 11,563 incr. tokens/turn)**.

## 2026-12-14 (Build 23) — MCP Architecture Evolution, QuickJS WASM Programmable Spatial Engine & Inference Optimization

### Implemented
- **Phase 0 & 1 — Research & Granular Telemetry (`docs/research/mcp-architecture-evolution.md`, `src/runtime/telemetry.ts`, `tests/bench-mcp-evolution.mjs`):**
  - Audited Epic Games Unreal MCP, `db-lyon/ue-mcp`, `IvanMurzak/Unreal-MCP`, `chongdashu/unreal-mcp`, `ahujasid/blender-mcp`, MCP SDK, and `quickjs-emscripten`.
  - Added per-turn instrumentation (`agyInitMs`, `ttftMs`, `modelInferenceMs`, `scriptExecMs`, `validationMs`, `previewRenderMs`, `retryMs`, per-round causes and token counts) and a reproducible 4-domain + follow-up live benchmark harness.
- **Phase 2 — Sandboxed Programmable Spatial Execution (`src/runtime/spatial-script.ts`, `tests/spatial-script.test.ts`):**
  - Added `quickjs-emscripten@0.32.0` WebAssembly sandbox exposing the frozen `ax.*` procedural/geometry/solver/reactivity/animation API (`ax.box`, `ax.cyl`, `ax.sphere`, `ax.cone`, `ax.curve` with >32-pt polyline fallback, `ax.loft` with default `bend:0`/`twist:0`, `ax.surface`, `ax.boolean`, `ax.particles`, `ax.plot` with auto-range fitting, `ax.ring`, `ax.grid`, `ax.linspace`, `ax.vec`, seeded `ax.rand`, inline `ax.solveBeam`/`ax.solveCele`/`ax.measure`, `ax.model`, `ax.explore`, `ax.cue`, `ax.explode`, `ax.inspect`, `ax.say`).
  - Raised atomic command batch limit from `64 → 160` and enforced strict WASM memory (`16 MiB`), stack (`512 KiB`), wall+tick timeout (`750 ms`), solver payload (`32 KiB`), output (`256 KiB`), and `computed` (`16 KiB`) caps with separated prelude/user evaluation.
- **Phase 3 — Unreal-Inspired Engine Reflection (`src/runtime/engine-reflection.ts`, `tests/engine-reflection.test.ts`):**
  - Added versioned (`2.0.0`), extensible tiered capability registry (`discovery`, `signatures`, `detail`, `scene_query`) with cached compact core interface digest.
- **Phases 4 & 5 — Batched Execution & MCP Ergonomics Overhaul (`src/runtime/studio-tools.ts`, `src/desktop/studio-operator.ts`, `src/runtime/live-mcp-session.ts`, `tests/mcp-ergonomics.test.ts`):**
  - Added atomic `scene_exec` (learner `preview`/`dry_run`, operator `apply`/`dry_run`, strict turn/revision ownership) and `engine_reflect` MCP tools; replaced draft-07 tuple `items: [...]` schemas on `scene_exec`/`coach_preview` with standard JSON-Schema arrays for full AGY CLI compatibility; fixed `coach_preview` shorthand expansion and `autoPresent` responses; added warm `McpServer` pooling; packaged loopback MCP plugin under `.agents/plugins/axiom/` with session auto-recycling.
- **Phases 6, 7 & 8 — Inference Reduction, Deterministic Visual Repair & Progressive UI (`src/runtime/live-coach.ts`, `src/runtime/prompt-builder.ts`, `src/runtime/visual-revision.ts`, `src/shared/expression.ts`, `src/renderer/callouts.ts`, `src/renderer/visibility-mask.ts`, `src/shared/view-inspection.ts`):**
  - Enabled native `{"text":"...","program":"..."}` execution in `LiveCoach`, warm delta prompt compression, 16k-token warm session recycling, progressive stage updates in the learner HUD, `pow()`/`round()`/`sign()` math functions, 2D label/dimension repulsion, automatic surface pins for `ax.*` tags, automatic plot inclusion and group/arrow exclusion in `inspect.targets`, and GPU silhouette clamping.
- **Independent Security Review & Hardening (`docs/decisions/0004-programmable-spatial-engine-security.md`):**
  - Remediated all 10 findings from an independent read-only security audit and added escape/DoS/mode-isolation regression tests.

### Verified
- `npm run check`: **0 errors**
- `npm test`: **191 / 191 passed**
- `npm run build`: **1.15s, 0 warnings**
- `npm run test:learner` & `npm run test:operator`: **Passed** on Windows Electron
- Live AGY benchmarks (`docs/benchmarks/mcp-evolution-results.md`): Warm Programmable **3/4 (75%)** across two runs (**-56.5% mean tokens**, **-78.7% p50 tokens**, `procedural-radial` **-49.5% wall time**, `cross-orbital` **FAIL → 23.30s Round-1 PASS**); Native MCP **0/2 → 3/5 (60%)** including multi-turn follow-up.

## 2026-12-14 (Build 18) — Welcome to Axiom

The learner app opens on black. Its particle globe coalesces, power flickers, a light front crosses the grid, and the distant panels rise. A brief outage leads into the spoken greeting and the controls settle into place. The sound toggle now persists across launches. [Direction and desktop evidence](docs/benchmarks/opening.md).

## 2026-12-14 (Build 17) — Slash Commands (`/home`, `/settings`, `/theme`, etc.), Settings Panel, 5 Live Spatial Themes & Globe Sound FX

### Implemented
- **12 Local Slash Commands & Live Autocomplete (`src/renderer/commands.ts`, `src/renderer/main.ts`, `src/runtime/learner-coach.ts`, `src/desktop/main.ts`):**
  - Added `/home` (`/globe`, `/clear`) returning cleanly to the pulsing AXIOM globe locally (<50 ms, 0 provider calls, auto-checkpointed), `/settings` (`/config`), `/theme <name>`, `/help`, `/sound`, `/replay`, `/undo`, `/reset`, `/snapshot <name>`, `/restore <name>`, `/source`, and `/fullscreen`.
  - Added a live glass autocomplete menu above the console input when typing `/` (filterable, navigable with `↑`/`↓`/`Tab`/`Enter`) plus a `/help` command reference modal.
- **5 Live Spatial Themes (`src/renderer/themes.ts`, `src/renderer/horizon.ts`, `src/renderer/spatial.ts`, `src/renderer/styles.css`):**
  - Added **Cyan Abyss**, **Emerald Observatory**, **Obsidian Gold**, **Aurora Violet**, and **Blueprint Cobalt** — dynamically re-tinting CSS accents, the 3D `Horizon` sky/aurora/floor shaders, and the 10,500-particle AXIOM globe in real time with zero reload.
- **AXIOM Settings Modal (`index.html`, `src/renderer/styles.css`, `src/renderer/main.ts`):**
  - Persisted in `localStorage` (`axiom-settings-v1`) with live controls for Theme swatches, Master Sound, Ambient Drone Volume, Sound FX Volume, 3D Render Quality (`Performance / Balanced / High`), Soft Shadows, Living Animated Horizon, Default Unit System (`SI / Imperial`), Return to Globe, and Reset Defaults.
- **AXIOM Globe & UI Sound FX (`src/renderer/sound.ts`):**
  - Added independent Ambient Drone & SFX volume mixing plus `globeReturn()`, `globePulse()`, `globeHover()`, `themeShift()`, `settingsOpen()`, `settingsClose()`, and `commandOk()`.

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **163 / 163 passed** (new suite `tests/commands-and-themes.test.ts`)
- `npm run build`: passed (**0 warnings**)
- `npm run test:learner`: passed on Windows Electron

## 2026-12-14 (Build 16) — Performance Optimization, Faster MCP/Warm Fallback, Mystery Sound FX & 3D Spatial Craft

### Implemented
- **Faster Rendering & Reduced Lag (`src/renderer/studio-world.ts`, `src/renderer/horizon.ts`):**
  - Disabled per-frame shadow-map redraws (`shadowMap.autoUpdate = false`, triggering `needsUpdate = true` only when `applyScene()` modifies geometry/transforms) and added `normalBias = 0.025` for cleaner shadows with ~40–50% less idle GPU work.
  - Capped `StudioWorld` DPR to `1.5`, capped `Horizon` DPR to `1.25`, simplified the sky dome to `36×20` segments, and throttled idle `Horizon` redraws to ~30 FPS so the foreground 3D stage keeps full 60 FPS GPU headroom.
- **MCP Connection & Warm-Session Resilience (`src/runtime/live-mcp-session.ts`, `src/runtime/live-cli.ts`, `src/runtime/visual-revision.ts`):**
  - Added `--effort low`, `autoPresent: true`, and compact `draw` shorthand to `LiveMcpSession` (eliminating an extra MCP round trip per turn).
  - Bumped warm startup timeout to 45s and added automatic fallback to one-shot `generateVisual(...)` if `WarmVisualSession` ever stalls on startup.
  - Added automatic 3-component vector-binding expansion (`"[x, y, z]"` → `.0/.1/.2`) in `expandCommands()`.
- **Expanded Mystery Sound FX (`src/renderer/sound.ts`, `src/renderer/main.ts`):**
  - Added D-minor harp derivation step chimes (`step`), throttled glass hover pings on color-coded equation symbols (`hoverTerm`), ascending `[R] Replay` shimmer (`replay`), and figure-attach lock-in chime (`attach`).
- **3D Modeling Clarity & Universal AI Spatial Grasp (`src/runtime/prompt-builder.ts`, `src/runtime/live-mcp-session.ts`):**
  - Added explicit grounding (`y=0`), touching-part continuity, semantic material finishes (`concrete`, `steel`, `water`, `timber`, `signal`), oblique 3/4 camera defaults (`eye:[6,5,10]`), and `+Y`/`+X` cylinder/loft rotation guidance.

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **159 / 159 passed**
- `npm run build`: passed in **979 ms** (**0 warnings**)
- `npm run test:learner`: **Passed** on Windows Electron (`57.7–60.0 FPS` swarm timing)
- `node tests/live-derivation-and-animation.mjs`: **2 / 2 passed** (`45.9s` animated beam bending + `23.7s` 4-step hydrostatic derivation)

## 2026-12-14 (Build 15) — Continuous derivations and particle handoff

The derivation sits beside the model. Shared symbols travel into their next equation, focus colors blend, and compatible 3D cues interpolate from the visible pose. While the coach prepares a scene, the globe pulses around a rotating core. [Screenshots and scope](docs/benchmarks/derivation-flow.md).

## 2026-12-14 (Build 14) — Arbitrary Default Physics Animation & 5-Part Step-Locked Derivation Upgrades

### Implemented
- **Step-Locked 3D Derivations, Geometric "Why", Color-Coded Hover Links & Unit-Cancellation Trail (`src/shared/studio.ts`, `src/renderer/equations.ts`, `src/renderer/studio-world.ts`, `src/renderer/learner-study.ts`, `src/renderer/styles.css`):**
  - Extended `model.steps` with optional `why`, `unitsCheck`, `cue`, and `termLinks` fields (100% backwards-compatible).
  - Upgraded `Equations` to render geometric reasoning (`why`), explicit or auto-derived dimensional cancellation trails (`Units: ...`), and color-coded MathML symbols (explicit `termLinks` or auto-inferred from `model.bindings`) that glow their linked 3D object on hover.
  - Added `LearnerStudy.jumpToCue()` + `StudioWorld.setCueHandler()` so stepping through `model.steps` transitions the 3D scene to each step's linked `cue` while preserving live sliders.
- **Arbitrary Default Physics Animation & Replay Control (`src/runtime/prompt-builder.ts`, `src/runtime/visual-revision.ts`, `src/runtime/pedagogy.ts`, `index.html`, `src/renderer/main.ts`):**
  - Activated `MODULES.animation` and `MODULES.procedural` on natural physical-action verbs (`bend`, `deflect`, `twist`, `buckle`, `flow`, `load`, `shear`, `collapse`, `tilt`, `slide`, etc.) and fixed `deriv[a-z]*` word-boundary matching.
  - Normalized `cue_capture` defaults (`id`, `label`, `durationMs`) and `inputTracks` (stripping first-cue tracks, converting string easing, filtering keys to `(0, 1)`).
  - Added a one-click **`[R] Replay`** button in the learner footer whenever an animated clip is active.

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **159 / 159 passed** (new suite `tests/derivation-and-animation.test.ts`)
- `npm run build`: passed in **1.16s** (**0 warnings**)
- `node tests/live-derivation-and-animation.mjs`: **2 / 2 passed** — live procedural beam bending animation (`45.4s`, `2` cues, `[R] Replay` visible) + 5-step hydrostatic derivation (`22.7s`, `hasWhy`, `hasUnits`, `stepped`); archived in `docs/benchmarks/derivation-and-animation.md`.

## 2026-12-14 (Build 13) — Materials, motion and engineering notation

Lighting continues after the camera settles. Water, steel, concrete, timber, satin, signal surfaces, cut faces and plotted diagrams have distinct treatments. New calibrated slider tracks, unit lettering, local KaTeX and equation typography apply to lessons across subjects. [Screenshots and test coverage](docs/benchmarks/lesson-materials.md).

## 2026-12-14 (Build 12) — Phase 11 First-View Speedups (19.5s Median), Multi-Page PDF Reconstruction & Full 200-Question Live CELE Benchmark

### Implemented
- **Phase 11 First-View Latency Speedups (`src/runtime/live-cli.ts`, `src/runtime/live-coach.ts`):**
  - Enabled `--effort low` on `WarmVisualSession` and `generateVisual` after empirical A/B benchmarking showed a 30%+ turn speedup with zero quality regression.
  - Slimmed `LiveCoach` lesson payload (omitting empty arrays/nulls and sending only the active pedagogy topic instead of full history), cutting first-view prompt overhead.
- **Multi-Page PDF Reconstruction & Edge-Case Hardening (`src/shared/learner-coach.ts`, `src/runtime/learner-coach.ts`, `src/renderer/main.ts`, `src/runtime/live-cli.ts`, `src/runtime/visual-revision.ts`, `src/runtime/prompt-builder.ts`):**
  - Raised PDF/figure upload limit to **10 MB** (`14,000,000` base64 chars) with explicit multi-page targeting guidance when staging PDFs.
  - Added clean sentence/word-boundary text clamping (`<= 320` chars) in `expandCommands()` so rich reconstruction explanations never fail schema validation.
  - Added reaction-arrow placement guidance in `prompt-builder.ts` to prevent wall/support embedding.
- **Full 200-Question Resumable Overnight Benchmark (`tests/live-cele-200.mjs`, `docs/benchmarks/live-cele-200.md`):**
  - Built resumable JSONL-checkpointed runner with periodic Electron recycling and multi-turn follow-ups across all 200 unseen questions in `tests/cele-benchmark-corpus.ts`.

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **157 / 157 passed**
- `npm run build`: passed (**0 warnings**)
- `node tests/live-phase9-multipage-pdf.mjs`: **Passed** (`VA = 80 kN`, `MA = 250 kN·m` + live `Tip Load P` slider extracted from Page 2 of a 2-page PDF).
- `node tests/live-cele-200.mjs`: **185 / 200 passed (92.5%)** in 1h 56m — **HGE 50/50 (100%)**, **PSAD 50/50 (100%)**, **Ambiguous 25/25 (100%)**, **MSTE 47/50 (94%)**, **Multi-Turn Follow-Ups 17/17 (100%)**, **0 visual/schema failures**, **median first-view latency 19.5s** (mean 29.1s, fastest warm follow-up **8.6s**). Full honest report & archived screenshots in `docs/benchmarks/live-cele-200.md`.

## 2026-12-14 (Build 11) — Vector and measurement graphics

Shared 3D arrows use tapered shafts, faceted tips and a moving highlight. Vector fields use narrow outlined heads. Dimension lines have angled ticks and diamond endpoints. Smaller pins and fading leaders keep callouts readable over thin geometry. [Before and after](docs/benchmarks/vector-assets.md).

## 2026-12-14 (Build 10) — Phase 8: Persistent Adaptive Pedagogy & Misconception Model + Phase 11 Zero-Waste Tool Normalization

### Implemented
- **Adaptive Pedagogical Intelligence (`src/runtime/pedagogy.ts`, `src/runtime/studio-session.ts`, `src/runtime/live-coach.ts`):**
  - Added automatic CELE domain & concept classification (`MSTE`, `HGE`, `PSAD`, `general`) with per-topic mastery tracking (`exploring`, `struggling`, `developing`, `confident`), misconception logging, and explanation depth (`intuitive`, `balanced`, `rigorous`).
  - Added multi-signal routing for confusion (strategy shift + interactive slider guidance), misconceptions (diagnostic counter-experiment guidance), derivation requests (`step-by-step-derivation`), visual analogies (`intuitive-3d`), diagnostic check-ins, and mastery confirmations.
  - Persisted learner mastery & misconception state inside `.memory.json` (`StudioSession.pedagogyState()` / `setPedagogyState()`) and hydrated `LiveCoach` across restarts.
- **Zero-Waste Tool Normalization (`src/runtime/live-coach.ts`, `src/runtime/prompt-builder.ts`):**
  - Added `normalizeBeamArgs()` so `beam_analyze` accepts both strict `spanM/xM/forceKN` and natural `span/x/force` aliases on the first call without burning retries, plus concise tool arg hints in `prompt-builder.ts`.

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **156 / 156 passed** (new suite `tests/adaptive-pedagogy.test.ts`)
- `npm run build`: passed in **1.04s** (**0 warnings**)
- `node tests/live-phase8-adaptive.mjs`: **2 / 2 passed** (`intuitive-3d` → `cutaway-section` + live `Bending Moment` slider in **28.1s**); archived in `docs/benchmarks/phase8-adaptive.md` (combined Builds 6–10 live 3D track record: **26 / 27 = 96.3%**).

## 2026-12-14 (Build 9) — Phase 9: Built-in `start:live` Multimodal Figure/PDF Reconstruction, Preview Vision & Source Comparison UI

### Implemented
- **Isolated Scoped Vision Bridge (`src/runtime/live-cli.ts`, `src/runtime/live-coach.ts`, `src/desktop/main.ts`):**
  - Added `VisualAttachment` staging inside `WarmVisualSession` and `generateVisual` (`cwd/attachments/`) with per-turn `allowReadFile` gating (`allowNonWorkspaceAccess: false`, `deny: command/write_file/read_url/execute_url/mcp`, max 6 `read_file` steps, auto-deleted on turn completion/abort).
  - `LiveCoach` now forwards student-attached PNG/JPEG/WebP/PDF problem figures (`role: "problem"`) and failed private preview PNGs (`role: "preview"`) directly into `start:live` turns.
- **Phase 9 Reconstruction Prompt & Shorthand Normalization (`src/runtime/prompt-builder.ts`, `src/runtime/visual-revision.ts`):**
  - Added `MODULES.reconstruction` instructing AGY to extract exact dimensions/supports/loads from attached figures, disclose missing assumptions explicitly, verify calculations via deterministic solvers, and expose interactive controls.
  - Normalized flat `model` / `explore` shorthand and `binding.target → id` in `expandCommands()`.
- **Learner UI Polish (`index.html`, `src/renderer/styles.css`, `src/renderer/main.ts`):**
  - Enabled full-window drag-and-drop for both images and `.pdf` problem sheets (auto-opening the console).
  - Added a toggleable **Source** comparison card so students can inspect the original uploaded problem figure side-by-side with the 3D reconstruction.

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **153 / 153 passed** (new security & attachment-forwarding tests in `tests/live-coach.test.ts`)
- `npm run build`: passed (**0 warnings**)
- `node tests/live-phase9-reconstruction.mjs`: **Passed** on Windows Electron 45.7.0 + AGY CLI 1.5.30 (`79.1s`); archived in `docs/benchmarks/phase9-reconstruction.md` (combined Builds 6–9 live 3D track record: **24 / 25 = 96.0%**).

## 2026-12-14 (Build 8) — 15-Question Unseen Live CELE Scale Proof (23/24 Combined = 95.8%), Callout & Orientation Polish, Provider Drop Retry

### Implemented
- **15-Question Unseen Live CELE Scale Benchmark (`tests/live-cele-scale.mjs`, `docs/benchmarks/live-cele-scale.md`):**
  - Ran 15 previously unseen CELE questions evenly across all 5 evaluation pillars (3 MSTE, 3 HGE, 3 PSAD, 3 Cross-Disciplinary, 3 Ambiguous Conceptual) on live signed-in AGY CLI 1.5.30 + Windows Electron 45.7.0 (`WarmVisualSession`).
  - Scored **14 / 15 passed (93.3%)** — bringing the combined Builds 6–8 unseen live AGY 3D track record to **23 / 24 passed (95.8%)**, exceeding the Phase 12 `≥95%` maturity target.
  - Preserved the single failure (`hge-08`, transient Attempt 1 provider stream drop) transparently in `docs/benchmarks/live-cele-scale.md` and `BENCHMARKS.md`.
- **Cylinder Orientation, Label Margin & Provider Drop Resilience (`src/runtime/prompt-builder.ts`, `src/renderer/callouts.ts`, `src/runtime/live-coach.ts`):**
  - Added cylinder/tube local-Z orientation guidance (`rotate X by 1.5708 for vertical +Y`) in `prompt-builder.ts` (visually verified on upright circular water tank `cross-06`).
  - Increased `bottomPad` in `callouts.ts` (`min(48, 8%)`) so low labels stay clear of the bottom explanation caption.
  - Added bounded 1-retry fallback in `LiveCoach` when `this.generate(...)` hits a transient provider stream drop on Attempt 1 (covered by new unit test in `tests/live-coach.test.ts`).

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **151 / 151 passed**
- `npm run build`: passed (**0 warnings**)
- `node tests/live-cele-scale.mjs`: **14 / 15 passed**; 7 audited screenshots archived in `docs/benchmarks/scale-*.png`.

## 2026-12-14 (Build 7) — PCF Soft Shadows, 3D Collision Detection, Multi-Primitive CSG, Mesh Cut Caps, OBJ/STL Import, PDF MCP Ingestion & 5-Pillar Live CELE Benchmark

### Implemented
- **Real-Time PCF Soft Shadows & 3D Collision Detection (`src/renderer/studio-world.ts`, `src/runtime/scene-measure.ts`, `src/runtime/scene-verification.ts`):**
  - Enabled `PCFSoftShadowMap` with an auto-fitted directional shadow key light and `ShadowMaterial` shadow-catcher plane beneath visible solids.
  - Added `detectCollisions()` (world AABB penetration detection for opaque solids, surfaced in `scene_measure`) and animated mid-motion collision rejection in `verifyProposal()`.
- **Solid CAD Depth (`src/shared/studio.ts`, `src/shared/procedural.ts`, `src/shared/studio-solids.ts`, `src/shared/mesh-import.ts`):**
  - Upgraded CSG `boolean` recipes from 2 operands to multi-step chains (up to 8 primitives via `steps`).
  - Added `inferMeshCap()` in `studio-solids.ts` to trace closed intersection loops and triangulate solid hatched caps when cutting closed triangle meshes and procedural solids.
  - Added zero-dependency ASCII OBJ & STL mesh importer (`importAsciiMesh`, exposed in MCP as `scene_import_mesh`).
- **PDF Ingestion, MCP Shorthand & Label Margins (`src/shared/learner-coach.ts`, `index.html`, `src/renderer/main.ts`, `src/runtime/studio-tools.ts`, `src/renderer/callouts.ts`):**
  - Enabled `.pdf` problem sheet uploads (≤ 4 MB) in the learner console, surfaced as native MCP `resource` blobs in `coach_read`.
  - Enabled compact `draw`/`explode` expansion and one-shot `autoPresent: true` in MCP `coach_preview`, plus exposed `scene_read_snapshot` in MCP.
  - Added bottom safe padding in `placeLabels()` to reduce label collisions with the bottom caption bar.
- **5-Pillar Live AGY 3D CELE Benchmark (`tests/live-cele-batch.mjs`, `docs/benchmarks/live-cele-batch.md`):**
  - Tested 5 unseen questions across MSTE, HGE, PSAD, Cross-Disciplinary, and Ambiguous Conceptual pillars on live AGY 1.5.30 + Windows Electron: **5 / 5 passed** (24.4s–51.3s; 9 / 9 consecutive unseen live 3D turns across Builds 6–7).

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **150 / 150 passed** (20.7s; new suite `tests/cad-and-collision.test.ts`)
- `npm run build`: passed in **859 ms** (**0 warnings**)
- `npm run test:learner`: passed on Windows Electron 45.7.0
- `node tests/live-cele-batch.mjs`: **5 / 5 passed** with all 5 screenshots visually audited and archived in `docs/benchmarks/live-cele-batch.md`.

## 2026-12-14 (Build 6) — Warm Persistent AGY Session, StreamableHTTP MCP Handshake Fix & A/B Benchmark

### Implemented
- **Warm Persistent `agy.exe` Session (`src/runtime/live-cli.ts`, `src/desktop/main.ts`):**
  - Added `WarmVisualSession` (pre-warmed on `start:live` launch, kept alive across retries and follow-ups using `--input-format stream-json --output-format stream-json`, preserving strict zero-shell `tools: ["finish"]` isolation).
  - Removed deprecated `unsandboxed(*)` permission rule from `live-cli.ts`.
- **Native Loopback MCP Bridge & Handshake Fix (`src/desktop/studio-operator.ts`, `src/runtime/live-mcp-session.ts`, `src/runtime/live-coach.ts`):**
  - Normalized `Accept: application/json, text/event-stream` in `studio-operator.ts` so `antigravity-client` (`agy.exe`) handshakes cleanly with AXIOM's StreamableHTTP MCP server.
  - Added `LiveMcpSession` (opt-in via `--axiom-live-mcp`) and `--axiom-cold` for controlled A/B benchmarking.
- **A/B Benchmark (`docs/benchmarks/live-mcp-vs-warm.md`):**
  - Empirically compared Cold JSON vs. Native CLI MCP vs. Warm Persistent Session on live AGY 1.5.30 + Windows Electron.
  - Warm Persistent Session passed **4 / 4** (including **33.9s** MSTE 1st-attempt, **43.4s** PSAD, **57.4s** HGE, and a **16.1s** warm multi-turn surcharge follow-up transforming the triangular pressure diagram into a trapezoid).

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **145 / 145 passed** (30.8s)
- `npm run build`: passed in 1.43s (**0 warnings**)
- Live A/B benchmark: **4 / 4 passed** in Warm Persistent mode; archived in `docs/benchmarks/live-mcp-vs-warm.md`.

## 2026-12-13 (Build 5) — 3D Lighting & Grounding Polish, Exploded Choreography, Mid-Animation Checks & Live AGY 3D Benchmark

### Implemented
- **3D Lighting & Contact Grounding (`src/renderer/surface.ts`, `src/renderer/studio-world.ts`):**
  - Upgraded `surface.ts` to 3-point sculptural lighting (key light + finish-tuned Blinn-Phong specular + cool fill + world-up hemisphere shading) for stronger 3D depth separation.
  - Added an automatic grounded radial contact shadow & luminous ring beneath visible solids in learner mode (excluded from selection, raycasts, and visibility masks).
- **Exploded-View Choreography & Mid-Animation Preview Checks (`src/runtime/visual-revision.ts`, `src/renderer/learner-study.ts`, `src/runtime/coach-preview.ts`):**
  - Added compact `{"op":"explode","ids":[...],"factor":0.65,"durationMs":1600}` expansion into `assembled` → `exploded` cues.
  - Added mid-animation 3D preview sampling (`t = 0.5` of the last cue transition) in private preview, flagging inspected targets that go `outside` or `hidden` mid-motion.
- **Live AGY 3D Benchmark & General Harness Fixes (`tests/live-3d-benchmark.mjs`, `docs/benchmarks/live-3d.md`, `src/runtime/visual-revision.ts`, `src/runtime/prompt-builder.ts`):**
  - Ran 3 unseen HGE/PSAD/MSTE 3D questions live on signed-in AGY CLI 1.5.30 in Windows Electron.
  - Exposed and fixed two general harness bugs (`inspect.recovery` hoisting and boolean `inspect.overlayArrows` normalization), turning 1/3 initial pass into **3/3 live pass** (52.4s HGE, 55.3s PSAD, 61.4s MSTE).

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **144 / 144 passed** (21.7s)
- `npm run build`: passed in 952 ms (**0 warnings**)
- `node tests/live-3d-benchmark.mjs`: **3 / 3 passed** on live AGY 1.5.30 + Windows Electron; screenshots visually audited and archived in `docs/benchmarks/live-3d.md`.

## 2026-12-13 (Build 4) — Milestones A–F: CELE Solvers, Tiered Prompts, Adaptive Pedagogy, Figure Attachments & 200-Question Corpus

### Implemented
- **Milestone A — Deterministic CELE Solvers (`src/shared/engineering-cele.ts`, `src/runtime/studio-tools.ts`, `src/runtime/live-coach.ts`):**
  - Added 7 closed-form, SI-verified deterministic solvers under `cele_analyze` (exposed in both MCP and `LiveCoach`):
    - **HGE:** Rectangular & V-notch sharp-crested weirs, inclined/vertical hydrostatic plane gates, Rankine active/passive lateral earth pressure with surcharge.
    - **PSAD:** 2D Mohr's circle (principal stresses, max shear, transformed angle, circle plot points) and statically determinate 2D pin-jointed trusses (member tension/compression forces + support reactions).
    - **MSTE:** Equal-tangent parabolic vertical curves (PVC/PVT/crest/sag turning point + curve points) and simple circular horizontal curves ($T, L_c, C, E, M$).
- **Milestone B — Mid-Animation Integrity (`src/runtime/scene-verification.ts`):**
  - Added non-finite transform verification across every sampled intermediate animation frame.
- **Milestone C — Tiered Prompt Compression (`src/runtime/prompt-builder.ts`, `src/runtime/live-coach.ts`):**
  - Replaced the monolithic prompt with a compact core instruction set + on-demand topic modules (`beam`, `fields`, `derivation`, `animation`, `procedural`, `lesson`), reducing baseline prompt overhead significantly.
- **Milestone D — Adaptive Pedagogical Intelligence (`src/runtime/pedagogy.ts`, `src/runtime/live-coach.ts`):**
  - Added `PedagogyTracker` detecting natural confusion signals and automatically advancing teaching strategy (`intuitive-3d` → `cutaway-section` → `2d-diagram-fbd` → `step-by-step-derivation`) with explicit guidance to the coach.
- **Milestone E — Problem & Figure Attachment (`index.html`, `src/renderer/main.ts`, `src/renderer/learner-study.ts`, `src/renderer/styles.css`, `src/shared/learner-coach.ts`, `src/runtime/learner-coach.ts`, `src/runtime/studio-tools.ts`):**
  - Added PNG/JPEG/WebP figure upload, Ctrl+V screenshot paste, and drag-and-drop in the learner console (≤ 2 MB validated), surfaced natively as MCP `image` content in `coach_read` for multimodal coaches.
- **Milestone F — 200-Question Unseen CELE Benchmark Corpus (`tests/cele-benchmark-corpus.ts`, `tests/cele-benchmark.test.ts`):**
  - Created 200 unique unseen questions with multi-turn follow-ups (50 MSTE, 50 HGE, 50 PSAD, 25 cross-disciplinary, 25 ambiguous conceptual), strictly isolated in `tests/`.

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **142 / 142 passed** (26.1s; new suites `tests/engineering-cele.test.ts` and `tests/cele-benchmark.test.ts`)
- `npm run build`: passed in **782 ms** (**0 warnings**)
- `npm run test:learner`: passed on Windows Electron 45.7.0 (1m 28s)

## 2026-12-13 (Build 3) — Dynamic Atmospheric Background & Mystery Web Audio Soundscape

### Implemented
- **Living 3D Horizon (`src/renderer/horizon.ts`):**
  - Added time-driven `uTime` GLSL shaders for drifting cyan/indigo mystery aurora curtains, pulsing celestial lattice, traveling resonance rings across the dark-glass floor grid, gently levitating & orbiting translucent glass shards, rising twinkling cyan dust & warm amber mystery embers, and subtle idle observatory camera breathing.
  - Automatically pauses when `document.hidden` and stops continuous motion under `prefers-reduced-motion: reduce`.
- **Procedural Mystery Web Audio Engine (`src/renderer/sound.ts`, `src/renderer/main.ts`, `index.html`, `src/renderer/styles.css`):**
  - Synthesized a zero-asset, CSP-safe D-minor/Dorian mystery soundscape using Web Audio API: subtle low-pass breathing ambient drone, crystalline glass chimes for console open/close, deep resonant pulse on question submit, D-minor-9th swell on 3D visualization reveal, rate-limited D-minor pentatonic glass ticks while dragging sliders, muffled sweep on interrupt, and quiet muted thud on error.
  - Added an unobtrusive **Sound / Muted** toggle in the footer (persisted in `localStorage`).

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **133 / 133 passed** (27.1s)
- `npm run build`: passed in 966 ms (**0 warnings**)
- `npm run test:learner`: passed on Windows Electron 45.7.0 (zero WebGL, CSP, or console errors)

## 2026-12-13 (Build 2) — Persistent Spatial Memory, Local Undo/Restore, Multimodal Preview PNG & Code Splitting

### Implemented
- **Persistent Spatial Memory (`src/runtime/studio-session.ts`):**
  - Persisted named scene snapshots (up to 8, including `before-clear-N`) to a validated companion `.memory.json` file alongside the scene checkpoint so snapshots survive restarts; corrupt memory files fail safely without blocking scene recovery.
- **Snapshot Recall & Local Undo/Restore (`src/runtime/live-coach.ts`, `src/runtime/learner-coach.ts`, `src/runtime/visual-revision.ts`):**
  - Added `scene_read_snapshot` to `LiveCoach`'s bounded agentic tool set so AGY can inspect compact objects/models from earlier snapshots.
  - Added local fast-path handling (<150 ms, 0 provider calls) for `"undo"` / `"go back"` and `"restore <snapshot>"`.
- **Multimodal Private Preview Capture (`src/renderer/learner-study.ts`, `src/runtime/coach-preview.ts`, `src/runtime/studio-tools.ts`, `src/shared/learner-coach.ts`):**
  - Captured a bounded (max 512px wide, <= 350 KB) PNG snapshot synchronously inside private preview `onDraw` and attached it as native MCP `image/png` content in `coach_preview` responses for multimodal MCP coaches.
- **Renderer Bundle Splitting (`vite.config.ts`):**
  - Split `three-core` (561.6 kB), `three-csg` (101.7 kB), `zod` (90.3 kB), and `studio-world` (113.1 kB), eliminating the >600 kB Vite chunk warning.

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **133 / 133 passed** (22.6s; 3 new tests in `tests/agentic-harness.test.ts`)
- `npm run build`: passed in 1.03s (**0 warnings**)
- `npm run test:learner`: passed on Windows Electron (1m 47s)

## 2026-12-13 — Agentic Visual Harness, Joint Limit Verification, Local Fast-Path & Spatial Snapshots

### Implemented
- **Universal Tool Harness (`src/runtime/scene-measure.ts`, `src/runtime/studio-tools.ts`):**
  - Added deterministic `scene_measure` (world-space AABB bounds, center-to-center distance, surface clearance/overlap, and evaluated model quantities).
  - Added `scene_capabilities` for runtime capability discovery (supported geometries, generated recipes, solvers, limits, active controls/cues/snapshots).
  - Added `scene_snapshot` (save/list up to 8 named checkpoints, with automatic `before-clear-N` capture before topic resets) and `scene_restore` (undoable restore at `baseRevision`).
- **Bounded Agentic Tool Execution in `LiveCoach` (`src/runtime/live-coach.ts`, `src/runtime/visual-revision.ts`):**
  - Enabled AGY to invoke deterministic AXIOM tools (`beam_analyze`, `section_analyze`, `scene_measure`, `scene_verify`, `scene_capabilities`, `scene_snapshot`) within a strict 2-call budget per turn while preserving the zero-shell, strict-JSON CLI boundary.
- **Visual Perception & Multi-Control Safety (`src/runtime/interactive-draft.ts`, `src/runtime/visual-revision.ts`):**
  - Added joint multi-control limit corner verification ($2^k$ extreme corners for up to 4 controls) before preview/commit.
  - Added automatic `surface: true` pin inspection registration for default `draw` tags without overriding explicitly locked pins.
- **Generation Efficiency & Local Fast-Path (`src/runtime/visual-revision.ts`, `src/runtime/local-control.ts`):**
  - Added `compactSceneForCoach` to summarize dense plot/mesh/polyline arrays in coach prompts while preserving all IDs, transforms, models, controls, and lessons.
  - Expanded deterministic local fast-path (<200 ms, 0 provider calls) to cover relative parameter edits (`increase`/`decrease by`, `double`/`halve`, `min`/`max`) and camera presets (`front`/`top`/`side`/`isometric view`, `zoom in`/`zoom out`).
- **Spatial Memory (`src/runtime/studio-session.ts`, `src/runtime/learner-coach.ts`, `src/shared/learner-coach.ts`):**
  - Surfaced active `snapshots` in `coach_read` context for follow-up continuity.
- **Living Documentation:**
  - Established full root living doc set (`VISION.md`, `PHILOSOPHY.md`, `HARNESS.md`, `CAPABILITIES.md`, `LIMITATIONS.md`, `BENCHMARKS.md`, `KNOWN_ISSUES.md`, `CHANGELOG.md`) and updated `ARCHITECTURE.md`, `ROADMAP.md`, `STATE.md`, and `docs/implementation-status.md`.

### Verified
- `npm run check`: passed (0 errors)
- `npm test`: **130 / 130 passed** (including 8 new tests in `tests/agentic-harness.test.ts`)
- `npm run build`: passed (1.23s)
- `npm run test:learner`: passed on Windows Electron (1m 42s)
- Live AGY CLI: not rerun in this build (prior live results preserved in `BENCHMARKS.md`)

## 2026-12-13 — `9082398` Visual Coaching Contract, Responsive Scenes, Visibility & Local Edits
- Defined visual coaching contract (`docs/visual-harness.md`), compact `draw` expansion, water-surface seam binding, silhouette visibility checks, and direct `set` local edits; 122 automated tests passing.

## 2026-12-12 — `475c506` .. `20fa7f9` Direct AGY Live Coaching & Private Visual Revision
- Connected live AXIOM learner (`start:live`, `AXIOM Live.cmd`) to signed-in AGY CLI with private preview, measured visual revision, and 3-attempt bounded correction.

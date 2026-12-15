# AXIOM Universal Visual Intelligence Harness

This document describes the operational harness connecting the AI coach, the deterministic tool layer, the reactive scene engine, and the private preview renderer.

## End-to-End Flow

```text
Student input (console or slider/handle)
   ├─► Deterministic local fast-path (<200 ms, 0 provider calls)
   │     • Direct & relative parameter edits (set/increase/decrease/double/halve/min/max)
   │     • Camera presets & zoom (front/top/side/iso, zoom in/out)
   │     • Validated via verifyProposal → private preview → present
   │
   └─► LiveCoach / MCP Operator
         ├─► Compact scene digest + teaching context + snapshot index
         ├─► Bounded agentic tool steps (up to 2 per turn in LiveCoach; direct in MCP):
         │     • section_analyze · beam_analyze
         │     • scene_measure · scene_capabilities · scene_verify · scene_snapshot
         ├─► Compact draw expansion + automatic surface pin inspection for default tags
         ├─► Interactive draft validation:
         │     • Independent control sampling (min / mid / max)
         │     • Joint multi-control limit corner verification (up to 2^k corners)
         │     • Schematic water-surface seam binding where applicable
         ├─► Private learner-sized preview render:
         │     • Ray occlusion, opaque ID silhouette mask, label/pin bounds, plot overlap
         │     • Automatic recovery (diagram fit, permitted orbit, plot recomposition)
         └─► Single-use verified commit (`coach_present`) or structured revision feedback
```

## Tool Surface

External MCP clients (Codex, Claude, Antigravity IDE via `--axiom-operator-port`) receive the **full 17-tool catalog** below. The built-in Native MCP learner harness (`--axiom-live-mcp`) runs in **`slim: true` mode** exposing only the **4 core tools** (`scene_exec`, `engine_reflect`, `coach_read`, `scene_snapshot` — `10,224 B` total schema payload, compact ~300 B diagnostics with on-demand `includeScreenshot`/`includeFullView`, shared turn-scoped `McpTurnTracker` enforcing max 3 `scene_exec` attempts + 8-step host loop guard, and `26k`-token session recycling).

| Tool | MCP (Studio) | MCP (Learner Full / Slim) | LiveCoach Agentic Loop | Purpose |
| --- | :---: | :---: | :---: | --- |
| `scene_exec` | Yes (`apply`/`dry_run`) | **Yes / Slim** (`preview`/`dry_run`) | Native `{"program":"..."}` | Execute sandboxed QuickJS WASM `ax.*` spatial program (loops, math, solvers, models, animations) atomically (10–86 ms local) |
| `engine_reflect` | Yes | **Yes / Slim** | Yes | Unreal-inspired tiered capability & live scene introspection (`discovery` / `signatures` / `detail` / `scene_query`) |
| `scene_inspect` | Yes | Yes / — | Via compact digest | Read full authored scene, IDs, camera, and revision |
| `scene_observe` | Yes | Yes / — | Via preview evidence | Read rendered visibility, camera, warnings, and changes |
| `scene_measure` | Yes | Yes / — | Yes | Compute world bounds, center distance, surface clearance, overlap, and model quantities |
| `scene_capabilities` | Yes | Yes / — | Yes | Discover supported geometry kinds, solvers, limits, active controls, cues, and snapshots |
| `scene_verify` | Yes | Yes / — | Yes | Dry-run a command batch against model checks and sampled timeline motion |
| `scene_snapshot` | Yes | **Yes / Slim** | Yes | Save or list named scene checkpoints (auto-captured before `clear`) |
| `scene_restore` | Yes | — | — | Undoably restore a named snapshot at `baseRevision` |
| `section_analyze` | Yes | Yes / — | Yes | Deterministic XY cross-section area, centroid, and centroidal moments |
| `beam_analyze` | Yes | Yes / — | Yes | Deterministic simply supported beam reactions, shear, and bending moment |
| `cele_analyze` | Yes | Yes / — | Yes | Deterministic CELE HGE/PSAD/MSTE solver (`weir`, `hydrostatic`, `rankine`, `mohr`, `truss2d`, `vertical_curve`, `horizontal_curve`) |
| `coach_read` / `coach_preview` / `coach_present` / `coach_respond` | — | Yes (`coach_read` in **Slim**) | Internal | Guarded learner turn lifecycle and single-use preview commit (`autoPresent:true` supported) |
| `scene_apply` / `scene_history` | Yes | — | — | Revision-checked batch authoring and undo/redo |

## Security Boundaries

- Renderer runs sandboxed (`contextIsolation: true`, `nodeIntegration: false`, strict CSP, custom `axiom://` protocol).
- Programmable `ax.*` scripts execute inside fresh QuickJS WebAssembly VMs (`16 MiB` memory cap, `512 KiB` stack, `750 ms` timeout + tick cap, separate prelude closure, max 160 commands / 8 solver calls / 256 KiB output, zero Node/FS/shell/network globals). See [Decision 0004](docs/decisions/0004-programmable-spatial-engine-security.md).
- `LiveCoach` invokes `agy.exe` with `commandExecutionPolicy: off`, `allowNonWorkspaceAccess: false`, and denied shell/file/URL permissions; AXIOM itself validates and executes only the bounded deterministic tools listed above.
- Late, cancelled, or stale-revision results cannot overwrite the active scene.

See also: [docs/visual-harness.md](docs/visual-harness.md) · [ARCHITECTURE.md](ARCHITECTURE.md)

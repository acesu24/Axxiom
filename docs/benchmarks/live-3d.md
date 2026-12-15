# Live AGY 3D Visual Benchmark · 13 December 2026

Windows Electron 45.7.0 with signed-in **AGY CLI 1.5.30** (`gemini-4-neon-low`), 1280 × 720, blank profile per question. No numbers, coordinates, or topic-specific commands were supplied.

## Results (Initial Run vs. Post-Fix Rerun)

| Case | Subject | Initial Run | Post-Fix Rerun | Objects | Visual Audit Notes |
| --- | --- | --- | --- | :---: | --- |
| `hge-retaining-wall` | HGE | **FAIL** (129.6s, 3 attempts: `commands.15 Unrecognized key: "recovery"`) | **PASS** (52.4s, 2 attempts) | 11 | Clean 3D monolithic L-wall, translucent backfill soil, triangular Rankine pressure arrows, red `Pa (at H/3)` resultant, zero-overlap labels, grounded on luminous contact ring |
| `psad-truss-3d` | PSAD | **FAIL** (89.8s, 3 attempts: `commands.11 Unrecognized key: "recovery"`) | **PASS** (55.3s, 3 attempts) | 10 | Clear orange compression rafters, cyan tension chord, grounded supports, downward peak `Load P`, zero-overlap labels. *Minor visual note:* tiny separation gap at the peak joint where AGY backed off rafters to clear a partial-occlusion check |
| `mste-vertical-curve` | MSTE | **PASS** (61.4s, 2 attempts; attempt 1 failed on `overlayArrows: true`) | — (passed on first run) | 10 | Clean symmetrical parabolic crest curve, green `+G` / amber `-G` tangent arrows, zero-overlap `PVC`/`PVI`/`PVT`/`High Point` labels |

## General Harness Fixes Exposed by This Benchmark
1. **Hoisted `inspect.recovery`:** AGY frequently placed `"recovery":{"orbit":true}` inside the final `inspect` command instead of at the top level of the JSON response. `expand()` in `src/runtime/visual-revision.ts` now hoists `inspect.recovery` to top-level `recovery`, and `prompt-builder.ts` explicitly states top-level placement.
2. **Normalized boolean `inspect.overlayArrows`:** AGY emitted `overlayArrows: true` on `mste-vertical-curve` attempt 1. `expand()` now maps `overlayArrows: true` to all arrow object IDs in the batch (up to 8) and strips `overlayArrows: false`.

## Screenshots
- [HGE Retaining Wall & Rankine Active Pressure](live-3d-hge.png)
- [PSAD 3D Roof Truss (Tension vs. Compression)](live-3d-psad.png)
- [MSTE Symmetrical Crest Vertical Curve](live-3d-mste.png)

## Reproduce
```powershell
npm.cmd run build
node tests/live-3d-benchmark.mjs
```

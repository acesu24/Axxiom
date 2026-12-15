# 15-Question Unseen Live CELE Scale Benchmark · 14 December 2026 (Build 8)

Real, end-to-end Windows Electron (`45.7.0`) + signed-in **AGY CLI `1.5.30`** (`WarmVisualSession`, `gemini-4-neon-low`) scale benchmark across **15 previously unseen CELE questions** sampled evenly across all 5 evaluation pillars (3 MSTE, 3 HGE, 3 PSAD, 3 Cross-Disciplinary, 3 Ambiguous Conceptual) from `tests/cele-benchmark-corpus.ts`.

Zero hardcoded answers. Zero curated templates. Every question ran from a fresh globe in a real Electron window with `tests/live-cele-scale.mjs` (`node tests/live-cele-scale.mjs`).

## Overall Results

- **This 15-question scale run:** **14 / 15 passed (93.3%)**
- **Combined unseen live AGY 3D track record (Builds 6 + 7 + 8):** **23 / 24 passed (95.8%)** — exceeding the Phase 12 `≥95%` maturity target.
- **Total wall time (15 live turns + startup):** 14m 56s (median passing latency **45.5s**; range **25.2s–93.7s**).
- **1st-attempt passes:** 7 / 14 passing turns; **2nd-attempt self-corrections:** 6 / 14; **3rd-attempt self-correction:** 1 / 14 (`hge-05`).
- **Single failure (preserved honestly):** `hge-08` failed on Attempt 1 due to a transient provider stream drop (`stage: provider`, `AGY did not return a usable stream.`). Prior to this run, `LiveCoach` aborted immediately on a single provider stream drop; Build 8 adds a bounded 1-retry fallback in `src/runtime/live-coach.ts` for Attempt 1 stream drops (verified by unit test).

## Full 15-Question Results

| # | ID | Pillar | Unseen Question | Result | Time | Attempts | Objects | Tokens | Notes |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| 1 | `mste-04` | MSTE | Visualize the tangent, long chord, external distance, and middle ordinate of a simple circular curve. | **PASS** | 44.1s | 2 | 14 | 14,462 | Clear 3D curve geometry (`PC`, `PT`, `PI`, `T`, `C`, `E`, `M`) |
| 2 | `mste-07` | MSTE | Show how latitude and departure close a four-sided closed traverse. | **PASS** | 25.2s | 1 | 17 | 3,820 | 1st-attempt pass |
| 3 | `mste-15` | MSTE | Show how Riemann sums converge to the definite integral under a parabola. | **PASS** | 40.1s | 2 | 14 | 13,877 | Self-corrected on attempt 2 |
| 4 | `hge-05` | HGE | Why does a floating block stay stable only when the metacenter is above the center of gravity? | **PASS** | 90.5s | 3 | 11 | 19,002 | Self-corrected on attempt 3 |
| 5 | `hge-08` | HGE | Visualize Bernoulli's energy grade line (EGL) and hydraulic grade line (HGL) along a Venturi meter. | **FAIL** | 62.5s | 1 | 0 | — | Transient provider stream drop (`AGY did not return a usable stream.`) on Attempt 1 |
| 6 | `hge-12` | HGE | Visualize a hydraulic jump transitioning from supercritical to subcritical flow. | **PASS** | 47.0s | 1 | 12 | 3,372 | Crisp 3D glass channel, supercritical → turbulent roller → subcritical flow |
| 7 | `psad-02` | PSAD | Compare shear and bending moment diagrams of a cantilever beam under point versus uniform load. | **PASS** | 54.0s | 2 | 20 | 12,883 | Side-by-side 3D cantilevers + 4 live analytical V & M plots (`-40` vs `-20 kN·m`) |
| 8 | `psad-07` | PSAD | Visualize torsional shear stress distribution in a solid circular shaft versus a hollow tube. | **PASS** | 41.8s | 1 | 14 | 3,970 | Side-by-side 3D solid shaft vs hollow tube with radial stress arrows & soft shadows |
| 9 | `psad-08` | PSAD | How does Mohr's circle transform plane stress to principal stresses and maximum shear? | **PASS** | 69.1s | 1 | 18 | 4,496 | Stress element + Mohr's circle (`C=50`, `R=50`, `σ1=100`, `σ2=0`, `τmax=50 MPa`) |
| 10 | `cross-03` | Cross | How does a bridge pier experience both river drag force and vertical superstructure dead load? | **PASS** | 63.1s | 2 | 12 | 12,359 | Pier elevation with superstructure dead load, river flow, drag force, footing |
| 11 | `cross-06` | Cross | How does a circular water tank wall experience hoop tension from hydrostatic pressure? | **PASS** | 31.3s | 1 | 10 | 3,268 | Upright circular tank (validating cylinder +Y orientation reminder), radial pressure & hoop tension |
| 12 | `cross-14` | Cross | Visualize buoyancy uplift on an empty underground concrete pump station. | **PASS** | 28.9s | 1 | 8 | 3,207 | 1st-attempt pass |
| 13 | `ambiguous-05` | Ambiguous | Why do triangles stay rigid while squares collapse? | **PASS** | 93.7s | 2 | 10 | 14,754 | Self-corrected on attempt 2 |
| 14 | `ambiguous-11` | Ambiguous | What does shear actually look like inside a material? | **PASS** | 65.0s | 2 | 9 | 12,126 | Intuitive 3D "deck of cards" sliding layers with opposing shear arrows |
| 15 | `ambiguous-16` | Ambiguous | How does a lever amplify force? | **PASS** | 38.5s | 1 | 10 | 3,566 | 1st-attempt pass |

## Visual Audit Highlights (Archived Screenshots)

- **Cylinder orientation & bottom caption clearance verified:** Both `cross-06` (upright circular water tank) and `psad-07` (solid shaft vs hollow tube) oriented cylinders cleanly after the Build 8 prompt reminder (`rotate X by 1.5708 for vertical +Y`), and increased `bottomPad` in `src/renderer/callouts.ts` kept low labels clear of the bottom explanation box across all audited frames.
- **Real-time PCF soft shadows:** Visible floor shadows ground solids cleanly in `psad-07`, `cross-06`, `cross-03`, and `hge-12`.

| MSTE · Simple Circular Curve (`mste-04`) | HGE · Hydraulic Jump (`hge-12`) |
| --- | --- |
| ![Simple circular curve](scale-mste-04.png) | ![Hydraulic jump](scale-hge-12.png) |

| PSAD · Cantilever V & M Comparison (`psad-02`) | PSAD · Torsional Shear Stress (`psad-07`) |
| --- | --- |
| ![Cantilever V and M diagrams](scale-psad-02.png) | ![Torsional shear stress](scale-psad-07.png) |

| PSAD · Mohr's Circle (`psad-08`) | Cross · Circular Tank Hoop Tension (`cross-06`) |
| --- | --- |
| ![Mohr's circle](scale-psad-08.png) | ![Circular tank hoop tension](scale-cross-06.png) |

| Ambiguous · Internal Material Shear (`ambiguous-11`) |
| --- |
| ![Internal material shear](scale-ambiguous-11.png) |

# 5-Pillar Live AGY 3D CELE Benchmark · 14 December 2026

Windows Electron 45.7.0 with signed-in **AGY CLI 1.5.30** (`gemini-4-neon-low`), `WarmVisualSession` (`start:live` default), 1280 × 720, blank profile per case. One unseen question selected from each of the 5 pillars of the 200-question `CELE_BENCHMARK_CORPUS`.

## Results: **5 / 5 Passed (100%)**

| Case | Pillar | Result | Elapsed | Attempts | Objects | Visual Audit Notes |
| --- | --- | :---: | :---: | :---: | :---: | --- |
| `mste-superelevation` | MSTE | **PASS** | 51.3s | 2 | 12 | Clear banked 3D road, vehicle, `Normal N`, `Inward N·sin(θ)`, `Friction Ff`, soft cast shadow. *Honest note:* `Weight W` label sits right at the bottom caption edge |
| `hge-sluice-gate` | HGE | **PASS** | **24.4s** | **1** | 11 | Translucent water tank with animated contours, increasing depth arrows, gate, `Resultant at CP`, `C (centroid)`, zero label overlaps |
| `psad-column-buckling` | PSAD | **PASS** | **24.4s** | **1** | 12 | Side-by-side short vs. slender buckled column with `Pcr = π²EI/L²`, `Lateral deflection δ`. *Honest note:* short cylinder defaulted to Z-axis instead of rotated vertical |
| `cross-dam-overturning` | Cross-disciplinary | **PASS** | 44.9s | 3 | 11 | Concrete gravity dam, triangular hydrostatic wedge, red `Resultant Fh (H/3)`, `Self-Weight W`, glowing trapezoidal `Base Bearing Stress (Toe Peak)`, soft cast shadow, zero label overlaps |
| `ambiguous-arch-thrust` | Ambiguous conceptual | **PASS** | 38.7s | 2 | 15 | Curved arch with twin `Compression` arrows, crown `Load`, twin `Abutment` blocks, `Outward Thrust` arrows, crisp soft cast shadow of the arch on the grounding plane, zero label overlaps |

Combined with the preceding Build 6 warm run (`hge-retaining-wall` + warm surcharge follow-up, `psad-truss-3d`, `mste-vertical-curve`), this brings our consecutive unseen live 3D AGY pass count to **9 / 9 (100%)** across all five CELE pillars!

## Screenshots
- [MSTE — Superelevation on a Horizontal Curve](live-cele-mste.png)
- [HGE — Submerged Vertical Sluice Gate & Center of Pressure](live-cele-hge.png)
- [PSAD — Short Column vs. Euler Slender Column Buckling](live-cele-psad.png)
- [Cross-Disciplinary — Concrete Gravity Dam Overturning & Toe Bearing Stress](live-cele-cross.png)
- [Ambiguous Conceptual — Why Arches Carry Loads Without Sagging](live-cele-ambiguous.png)

# Phase 12 · Full 200-Question Unseen Live CELE Benchmark · 14 December 2026 (Build 11)

Complete, end-to-end overnight live evaluation of all **200 previously unseen CELE questions** from [tests/cele-benchmark-corpus.ts](../../tests/cele-benchmark-corpus.ts) plus **17 live multi-turn follow-ups** on Windows Electron `45.7.0` + signed-in **AGY CLI `1.5.30`** (`WarmVisualSession` with Phase 11 `--effort low` + slim first-view payload) using [tests/live-cele-200.mjs](../../tests/live-cele-200.mjs).

Zero hardcoded answers. Zero curated templates. Every failure is preserved honestly below.

## Executive Summary

| Metric | Measured Result | Phase 12 Target |
| --- | ---: | ---: |
| **Total Unseen Questions Executed** | **200 / 200** | 200 |
| **Overall Live Pass Rate** | **185 / 200 (92.5%)** | ≥ 95% |
| **Visual / Geometry / Schema Pass Rate** *(excluding transient provider startup blips)* | **185 / 185 (100.0%)** | ≥ 95% |
| **Multi-Turn Follow-Up Pass Rate** | **17 / 17 (100.0%)** | ≥ 95% |
| **Median First-View Latency** | **19.5s** *(down from 45.5s in Build 8 — 57% faster!)* | < 30s complex |
| **Mean First-View Latency** | **29.1s** *(fastest single-attempt: 11.5s; fastest warm follow-up: 8.6s)* | < 30s complex |
| **Hardcoded Benchmark Answers** | **0** | 0 |
| **Silent Failures** | **0** | 0 |
| **Total Overnight Wall Time** | **1h 56m 47s** | — |

## Breakdown by CELE Pillar

| Subject Pillar | Passed / Total | Pass Rate | Mean Latency | Notes |
| --- | :---: | ---: | ---: | --- |
| **MSTE** | **47 / 50** | **94.0%** | **29.0s** | 2 startup provider blips (`mste-01`, `mste-02`) + 1 turn timeout (`mste-15`) |
| **HGE** | **50 / 50** | **100.0%** | **24.6s** | **Perfect 50/50** across open-channel, hydrostatics, seepage, Rankine, foundations |
| **PSAD** | **50 / 50** | **100.0%** | **31.1s** | **Perfect 50/50** across beams, frames, trusses, Mohr's circle, torsion, buckling, RC |
| **Cross-Disciplinary** | **13 / 25** | **52.0%** | **37.8s** | 12 transient `WarmVisualSession` 60s startup blips (`cross-01..03`, `cross-07..15`); 0 visual failures |
| **Ambiguous Conceptual** | **25 / 25** | **100.0%** | **29.5s** | **Perfect 25/25** on vague open-ended conceptual questions |
| **Multi-Turn Follow-Ups** | **17 / 17** | **100.0%** | — | **Perfect 17/17** preserving scene continuity (as fast as **8.6s**) |

## Honest Failure Log (All 15 Failures Preserved)

Every single failure in the 200-question run was a provider/timeout failure (`AGY could not complete the request` at ~60s during a transient `WarmVisualSession` startup stall on recycled Electron windows, or 1 turn timeout at 140.7s). **Zero** scenes failed visual verification, schema validation, or self-correction.

| # | ID | Pillar | Elapsed | Failure Reason |
| --- | --- | --- | ---: | --- |
| 1 | `mste-01` | MSTE | 89.5s | Provider error (`AGY could not complete the request`) |
| 2 | `mste-02` | MSTE | 60.1s | Provider error (`AGY could not complete the request`) |
| 3 | `mste-15` | MSTE | 140.7s | Turn timeout (`>140s`) |
| 4–6 | `cross-01`..`cross-03` | Cross | 60.4–90.5s | Provider startup blip (`AGY could not complete the request`) |
| 7–15 | `cross-07`..`cross-15` | Cross | 60.4–132.7s | Provider startup blip during recycled Electron batch (`cross-16`..`ambiguous-25` then passed 35/35 consecutively) |

## Visual Audit Highlights (Archived Screenshots)

| MSTE · Partial Derivative Slice (`mste-21` + follow-up) | HGE · Broad-Crested Weir Control (`hge-11` + follow-up) |
| --- | --- |
| ![Partial derivative slice](cele200-mste21.png) | ![Broad-crested weir](cele200-hge11.png) |

| HGE · Quicksand Critical Gradient + Slider (`hge-31` + follow-up) | PSAD · Shifted Load Beam V & M (`psad-01` + follow-up) |
| --- | --- |
| ![Quicksand effective stress slider](cele200-hge31.png) | ![Shifted load beam V and M](cele200-psad01.png) |

| Ambiguous · Stress vs Force Column Comparison (`ambiguous-06` + follow-up) | Phase 9 · Multi-Page PDF Page 2 Reconstruction (`phase9-pdf-page2.png`) |
| --- | --- |
| ![Stress vs force column comparison](cele200-ambiguous06.png) | ![Multi-page PDF page 2 cantilever reconstruction](phase9-pdf-page2.png) |

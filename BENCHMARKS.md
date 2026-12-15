# AXIOM Benchmarks & Verification Evidence

All numbers below are measured results. Unsuccessful attempts and skipped live runs are preserved honestly.

## Latest Build Verification · 14 December 2026 (Build 24 — Native MCP Optimization & Granular Telemetry)

| Suite | Environment | Result | Notes |
| --- | --- | --- | --- |
| TypeScript check (`npm run check`) | Windows, Node 22.23.5, TS 7.0.2 | **Passed** | 0 errors across node + renderer configs |
| Automated unit, security & contract suite (`npm test`) | Windows, Node 22.23.5 | **197 / 197 passed** | Added slim 4-tool vs. 17-tool schema overhead (>70% reduction), shared turn-scoped retry budget across pooled HTTP `McpServer` instances, compact diagnostics, and on-demand `includeScreenshot`/`includeFullView` tests |
| Production build (`npm run build`) | Windows, Vite 8.4.2 | **Passed** (1.78s, **0 warnings**) | Code-split into `studio-world`, `three-core`, `three-csg`, `zod` |
| Windows Electron desktop suites (`test:learner`, `test:operator`) | Windows Electron 45.7.0 | **Passed** | Full learner walkthrough + authenticated loopback MCP operator |
| **Native MCP Recycle Sweep (`8k` / `14k` / `26k`, Neon)** | Windows Electron 45.7.0, `--axiom-live-mcp` (`gemini-4-neon-low`) | **`26k` optimal: 3 / 4 (75%)** vs. `8k` (1/4, 78.19s) & `14k` (2/4, 90.31s) | **`26k`** cut Native MCP wall mean **-46.7%** (`115.6s → 61.56s`), tokens **-60.8%** raw (`58,182 → 22,785`) / **-69.7%** incremental (`17,645`), tool schemas to **`10,224 B`**, responses to **`704 B` mean (`92 B` min)**, and peak cached tokens to **`56,403`**. Full report: [docs/benchmarks/build24-native-mcp-optimization.md](docs/benchmarks/build24-native-mcp-optimization.md) |
| **Early Completion Probe (`--axiom-mcp-early-complete`)** | Windows Electron 45.7.0, AGY CLI (`gemini-4-neon-low`) | **Verified experimental opt-in** | Raw probe proved premature Turn 2 stdin writes drop Turn 2; safe background `drainingTurn` barrier eliminates post-present delay (**0.00s** gap vs. ~3.0–3.7s) while keeping normal lifecycle default (synchronous token telemetry preserved). |
| **Model Comparison: Neon vs. Hydrogen** | Windows Electron 45.7.0, identical 4 unseen prompts | **Native MCP:** Neon **75%** (61.56s) vs. Hydrogen **25%** (37.66s) · **Warm Programmable:** Hydrogen **75%** (**22.16s p50**, **11.77s** `cross-orbital`, **11,563** incr. tok) vs. Neon **50%** (35.72s p50, 14,826 incr. tok) | Independent apples-to-apples benchmark with 11-dimension telemetry (`input`, `output`, `thinking`, `cached`, `toolDefB`, `toolResB`, `remoteRounds`, `mcpCalls`, `retryMs`, `firstPresentMs`, `totalTurnMs`) and honest failure preservation. |

## Prior Build Verification · 14 December 2026 (Build 23 — MCP Architecture Evolution)

| Suite | Environment | Result | Notes |
| --- | --- | --- | --- |
| TypeScript check (`npm run check`) | Windows, Node 22.23.5, TS 7.0.2 | **Passed** | 0 errors across node + renderer configs |
| Automated unit, security & contract suite (`npm test`) | Windows, Node 22.23.5 | **191 / 191 passed** | Includes `spatial-script`, `engine-reflection`, `mcp-ergonomics`, `deterministic-repair`, `progressive-generation` |
| Production build (`npm run build`) | Windows, Vite 8.4.2 | **Passed** (1.15s, **0 warnings**) | Code-split into `studio-world`, `three-core`, `three-csg`, `zod` |
| Windows Electron desktop suites (`test:learner`, `test:operator`) | Windows Electron 45.7.0 | **Passed** | Full learner walkthrough + authenticated loopback MCP operator |
| **MCP Evolution Live Benchmark (`tests/bench-mcp-evolution.mjs`, Warm Programmable)** | Windows Electron 45.7.0, AGY CLI (`gemini-4-neon-low`) | **3 / 4 passed (75%)** across two independent runs (`v3`, `v4`) vs. **2 / 4 (50%)** baseline | **-56.5% mean tokens** (`54,932 → 23,886`), **-78.7% p50 tokens** (`38,092 → 8,124`), `procedural-radial` **-49.5% wall time** (`72.87s → 36.80s`), `cross-orbital` **FAIL → 23.30s Round-1 PASS**. Full report: [docs/benchmarks/mcp-evolution-results.md](docs/benchmarks/mcp-evolution-results.md) |
| **MCP Evolution Live Benchmark (`tests/bench-mcp-evolution.mjs`, Native MCP)** | Windows Electron 45.7.0, `--axiom-live-mcp` | **3 / 5 passed (60%)** vs. **0 / 2 (0%)** baseline | Verified `simple-concept` + `simple-concept-followup` continuity + `cross-orbital` + `procedural-radial` (`24.41s`); proved Native CLI MCP is 2.5×–3× slower than in-process Warm Programmable Execution due to AGY CLI tool-loop overhead. |

## Prior Build Verification · 14 December 2026 (Build 13)

| Suite | Environment | Result | Notes |
| --- | --- | --- | --- |
| TypeScript check (`npm run check`) | Windows, Node 22.23.5, TS 7.0.2 | **Passed** | 0 errors across node + renderer configs |
| Automated unit & contract suite (`npm test`) | Windows, Node 22.23.5 | **159 / 159 passed** | Added `tests/derivation-and-animation.test.ts` covering `why`, `unitsCheck`, `cue`, `termLinks` schema & prompt routing |
| Production build (`npm run build`) | Windows, Vite 8.4.2 | **Passed** (1.16s, **0 warnings**) | Code-split into `studio-world`, `three-core`, `three-csg`, `zod` |
| **Build 13 Live Animation & Derivation Suite** (`tests/live-derivation-and-animation.mjs`) | Windows Electron 45.7.0, **AGY CLI 1.5.30** (`WarmVisualSession`) | **2 / 2 passed** | Arbitrary beam bending (`45.4s`, `2` cues, live `Load P` slider + **`[R] Replay`** button) + 5-step hydrostatic derivation (`22.7s`, geometric `why`, color-coded hover-to-3D `termLinks`, unit-cancellation trail, live `Water Depth h` slider). Full evidence: [docs/benchmarks/derivation-and-animation.md](docs/benchmarks/derivation-and-animation.md) |
| **Phase 12 Full 200-Question Unseen CELE Benchmark** (`tests/live-cele-200.mjs`, Build 12) | Windows Electron 45.7.0, **AGY CLI 1.5.30** (`WarmVisualSession`, `--effort low`) | **185 / 200 passed (92.5%)** · **17 / 17 follow-ups (100%)** | **HGE 50/50**, **PSAD 50/50**, **Ambiguous 25/25**, **MSTE 47/50**, **0 visual/schema failures**, **median latency 19.5s** (mean 29.1s). Full report: [docs/benchmarks/live-cele-200.md](docs/benchmarks/live-cele-200.md) |
| **Phase 9 Multi-Page Margallos-Style PDF Reconstruction** (`tests/live-phase9-multipage-pdf.mjs`, Build 12) | Windows Electron 45.7.0, **AGY CLI 1.5.30** (`WarmVisualSession` + scoped `read_file`) | **1 / 1 passed** (100% exact math) | Extracted Page 2 Problem 2 (`VA = 80 kN`, `MA = 250 kN·m` + live `Tip Load P` slider). Screenshot: [docs/benchmarks/phase9-pdf-page2.png](docs/benchmarks/phase9-pdf-page2.png) |

## Prior Live AGY Benchmarks (Preserved)

- **Five unseen natural questions** ([docs/benchmarks/harness.md](docs/benchmarks/harness.md), AGY CLI 1.5.29, `gemini-4-neon-low`):
  - First run: **3 / 5 passed** (weirs and tangent slope failed after 3 attempts on obstruction / small overlapping markers).
  - Targeted rerun after preview/prompt fixes: **3 / 3 passed** — weirs (2 attempts, 61.6s), resultant vectors (1 attempt, 23.3s), tangent slope (1 attempt, 33.4s). Tank pressure (26.2s) and beam depth (41.3s) passed on first run.
  - Local control fast-path (`Change width to 2.5 m`): **119 ms** end-to-end in Electron with provider absent.
- **Two open-ended questions** ([docs/benchmarks/natural-questions.md](docs/benchmarks/natural-questions.md)): Both passed after 1 private correction each (67–89s).
- **Direct AGY force diagram** ([docs/benchmarks/agy-direct.md](docs/benchmarks/agy-direct.md)): Generated and revised force diagram, Escape interruption, and scene restoration passed.

## Detailed Benchmark Archive
- [CELE follow-up study 01](docs/benchmarks/cele-01/README.md) · [Stockpile 5 follow-ups](docs/benchmarks/stockpile.md)
- [Private preview & camera recovery](docs/benchmarks/preview-recovery.md) · [Plot composition](docs/benchmarks/composition.md)
- [Surface fields & vectors](docs/benchmarks/fields.md) · [Live analytical diagrams](docs/benchmarks/live-diagrams.md)
- [Multi-control exploration](docs/benchmarks/multi.md) · [Spatial handles](docs/benchmarks/handles.md)
- [Detail views](docs/benchmarks/detail.md) · [Floating equations](docs/benchmarks/equations.md)
- [Engineering verification](docs/benchmarks/verification.md) · [Teaching context](docs/benchmarks/teaching-context.md)

## Next Benchmark Gate (Phase 12)
Run an unseen multi-turn benchmark across **MSTE, HGE, and PSAD** (building toward the 200-question evaluation suite), measuring first-view latency, tool-assisted calculation accuracy, multi-control corner stability, and honest failure rates.

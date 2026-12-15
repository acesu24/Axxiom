# AXIOM — MCP Architecture Evolution & Inference Optimization Benchmarks

**Date:** 2026-12-14  
**Environment:** Windows 11 (`win32`), Electron `45.7.0`, Node.js `v22.23.5`, AGY CLI (`gemini-4-neon-low`, `--effort low`), QuickJS WASM (`quickjs-emscripten@0.32.0`), Three.js `0.187.0`.  
**Suite:** `tests/bench-mcp-evolution.mjs` — 4 unseen cross-domain prompts (`simple-concept`, `engineering-weir`, `procedural-radial`, `cross-orbital`) + multi-turn follow-up (`simple-concept-followup`), zero hardcoded answers or templates.

---

## 1. Reproducible Benchmark Commands

```powershell
# Build latest production bundle
npm run build

# Warm Programmable Spatial Execution (default built-in Live mode)
node tests/bench-mcp-evolution.mjs --mode=warm-json --tag=after-warm

# Native CLI MCP mode (--axiom-live-mcp over loopback Streamable HTTP)
node tests/bench-mcp-evolution.mjs --mode=native-mcp --tag=after-mcp

# Cold JSON reference mode (--axiom-cold)
node tests/bench-mcp-evolution.mjs --mode=cold-json --tag=after-cold

# Deterministic unit, security, reflection, and Electron desktop suites
npm run check
npm test
npm run test:learner
npm run test:operator
```

---

## 2. Before vs. After Summary (Live AGY — `gemini-4-neon-low`)

All runs below are genuine live AGY runs on the same model, hardware, and full private-preview verification pipeline (never mocked or replayed; all failures preserved transparently).

| Run | Mode | Passed | Wall p50 | Wall p95 | Wall Mean | Tokens p50 | Tokens Mean | Rounds Mean |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Baseline Warm** (`baseline-warm`, `8b949cc`) | Declarative JSON | 2 / 4 (50%) | 28.38s | 72.87s | 38.14s | 38,092 | 54,932 | 2.75 |
| **Baseline MCP** (`baseline-mcp`, `8b949cc`) | Legacy Native MCP | 0 / 2 (0%) | 31.37s | 31.37s | 31.37s | — | — | 1.00 |
| **Evolved Warm Run A** (`after-warm-final-v3`) | Programmable `ax.*` + Warm Delta | **3 / 4 (75%)** | **28.40s** | **57.61s** (-21%) | **36.85s** | **8,124 (-78.7%)** | **23,886 (-56.5%)** | **1.75** |
| **Evolved Warm Run B** (`after-warm-final-v4`) | Programmable `ax.*` + Warm Delta | **3 / 4 (75%)** | 41.94s | **56.69s** (-22%) | 42.70s | **22,959 (-39.7%)** | **24,977 (-54.5%)** | 2.25 |
| **Evolved Native MCP Run A** (`after-mcp-verified`) | Native MCP `scene_exec` | **2 / 4 (50%)** | 25.95s | 140.35s | 71.23s | 49,500 | 58,182 | 1.00 |
| **Evolved Native MCP Run B** (`after-mcp-final-v4`) | Native MCP `scene_exec` + Follow-up | **3 / 5 (60%)** | 127.34s | 158.03s | 115.57s | 14,111 | 14,111 | 1.00 |

### Per-Case Highlights (Same Model, Live Verification)

| Case | Baseline Warm (`8b949cc`) | Evolved Warm (`after-warm-final-v3` / `v4`) | Evolved Native MCP (`after-mcp-*`) | Delta (Baseline → Evolved Warm) |
|---|---|---|---|---|
| **Complex procedural 3D** (`procedural-radial`: 16 columns + dome) | PASS · **72.87s** · **123,800 tok** · 3 rounds | PASS · **36.80s** (v3) / **41.94s** (v4) · **22,959–42,582 tok** · 25 objs | PASS · **24.41s** (`after-mcp-verified`, 20 objs) | **-49.5% latency**, **-65% to -81% tokens** |
| **Unseen cross-domain** (`cross-orbital`: Kepler orbit + velocity vectors) | **FAIL** (unverified) | PASS · **23.30s–24.60s** · **7,099–8,124 tok** · **1 round** · 19–27 objs | PASS · 94.20s–110.95s · 20–24 objs | **FAIL → Round-1 PASS (23.3s, 7.1k tok)** |
| **Standard engineering** (`engineering-weir`: sharp-crested weir + head $H$) | PASS · 28.38s | PASS · **28.40s** (v3, **1 round, 5,545 tok**, 15 objs) / 48.89s (v4) | FAIL (timeout / stale turn before recycle) | **1-round pass @ 5,545 tokens** |
| **Simple conceptual + follow-up** (`simple-concept`) | PASS / FAIL mix | FAIL (`group` / binding path schema edge on round 3) | **PASS** (12 objs) + **Follow-up PASS** (10 objs, load shifted $a=1.5\text{ m}$, $R_A=15\text{ kN}, R_B=5\text{ kN}$) | Native MCP proved multi-turn follow-up continuity |

---

## 3. Deterministic Local Execution Benchmarks (`npm test`)

| Operation | Measured Latency | Target | Status |
|---|---:|---:|---|
| QuickJS WASM sandbox boot + 100-object circular procedural scene (`ax.ring`) | **~148 ms** (warm calls **10–86 ms**) | <500 ms | **PASS** |
| Local parameter slider / relative edit (`localControl`) | **<50 ms** | <500 ms | **PASS** |
| Deterministic beam / CELE solvers inside script (`ax.solveBeam`, `ax.solveCele`) | **<5 ms** | <200 ms | **PASS** |
| Infinite-loop kill (`while (true) {}` with 120 ms timeout) | **<200 ms** | <500 ms | **PASS** |
| Full regression test suite (`npm test`, 191 tests) | **~22s** | Pass | **191 / 191 PASS** |
| Electron learner + MCP operator desktop suites (`test:learner`, `test:operator`) | **~95s combined** | Pass | **PASS** |

---

## 4. Honest Architectural Findings & Remaining Bottlenecks

1. **Programmable Spatial Execution (`ax.*` in QuickJS WASM) delivered the largest real-world efficiency gain:**
   - Mean token consumption dropped **54.5%–56.5%** across repeated full runs (`54,932 → 23,886–24,977` tokens), and median tokens dropped up to **78.7%** (`38,092 → 8,124` tokens).
   - Complex procedural scenes (`procedural-radial`, 25 objects) dropped **49.5%** in wall time (`72.87s → 36.80s`), and unseen cross-domain scenes (`cross-orbital`, 19–27 objects) improved from **FAIL** to **23.30s Round-1 PASS** (`7,099` tokens).
   - Local script execution itself takes only **10–86 ms** (`<0.3%` of total turn time).
2. **Why Warm Programmable JSON beats Native CLI MCP for built-in `start:live` latency:**
   - Enabling Native CLI MCP required resolving two real AGY CLI constraints: (a) replacing JSON Schema draft-07 tuple arrays (`items: [...]`) on `scene_exec`/`coach_preview` so AGY CLI registers the tools, and (b) configuring `.agents/plugins/axiom/` with `inheritCustomizations: true` + `excludeDefaultComponents: true`.
   - Even after fixing Native MCP (lifting pass rate from **0/2 → 3/5** including multi-turn follow-up), `agy.exe`'s own MCP agent loop incurs extra tool-call turn latency (~40s–130s when AGY performs multiple `call_mcp_tool` steps), making **Warm Programmable Execution (`warm-json` + QuickJS WASM)** ~2.5×–3× faster for built-in live tutoring.
   - External MCP clients (Codex, Claude, Antigravity IDE) still receive the full `scene_exec` + `engine_reflect` + warm `McpServer` pool upgrades.
3. **Dominant remaining latency floor is upstream remote model inference (`15–25s` per Round 1):**
   - `agyInitMs` accounts for ~4–14s on cold/recycled turns, and remote inference for a single 2,000–3,500 token spatial program takes **15–22s** on `gemini-4-neon-low`.
   - When a scene fails Round 1 (e.g., an invalid `model.bindings` path or beam load constraint), each retry adds another 12–18s. Further cutting mean wall latency toward 10–15s depends primarily on faster upstream inference / streaming partial geometry emission from the provider CLI.
4. **Honest remaining failure mode observed:**
   - In `after-warm-final-v4`, `simple-concept` failed when AGY authored a non-standard `model.bindings` path on Round 3 (`commands.16.model.bindings.1.path`). All other 3 domains (`engineering-weir`, `procedural-radial`, `cross-orbital`) passed cleanly in both `v3` and `v4`.

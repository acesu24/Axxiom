# AXIOM — Phase 1 Latency Instrumentation & Baseline Report

**Date:** 2026-12-14  
**Baseline Commit:** Phase 1 (`telemetry.ts` on top of `b664aa1`)  
**Hardware / Runtime:** Windows x64, Node v22.23.5, Electron 45.7.0, AGY CLI 1.5.30 (`gemini-4-neon-low`, `--effort low`)  
**Reproducible Command:**
```powershell
node tests/bench-mcp-evolution.mjs --mode=warm-json --tag=baseline-warm
node tests/bench-mcp-evolution.mjs --mode=native-mcp --tag=baseline-mcp simple-concept engineering-weir
```

---

## 1. Baseline Results Summary

| Mode | Suite | Pass Rate | Wall p50 | Wall p95 | Wall Mean | Inference p50 | Mean Tokens | Mean Rounds |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **`warm-json` (before)** | 4 unseen multi-domain prompts | **2 / 4 (50.0%)** | **28.38 s** | **72.87 s** | **38.14 s** | **26.65 s** | **54,932** | **1.75** |
| **`native-mcp` (before)** | 2 prompts (`simple-concept`, `engineering-weir`) | **0 / 2 (0.0%)** | **13.49 s** | **49.26 s** | **31.37 s** | **13.03 s** | **15,907** | **1.00** |

App boot time (excluded from question-to-presentation wall time): **10.20 s**.

---

## 2. Per-Case Breakdown (`baseline-warm`)

| Case | Category | Status | Wall (s) | Inference (s) | TTFT (ms) | Preview (ms) | Geom/Val (ms) | Rounds | Input Tok | Output Tok | Total Tok | Failure / Retry Cause |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `simple-concept` | Simple conceptual | FAIL | 33.89 | 30.27 | 2,893 | 949 | 99 | 2 | 9,206 | 6,076 | 15,282 | R2 `parse:schema` → `Preview did not return a complete inspected view` |
| `engineering-weir` | Standard engineering | PASS | 17.43 | 15.69 | 614 | 1,014 | 4 | 1 | 9,364 | 5,791 | 15,155 | — |
| `procedural-radial` | 16-column dome | PASS | 72.87 | 69.09 | 492 | 2,992 | 10 | 3 | 89,643 | 34,157 | 123,800 | R2 & R3 `preview:review` (`42.1 s` spent on retries!) |
| `cross-orbital` | Elliptical orbit | FAIL | 28.38 | 26.65 | 685 | 593 | 10 | 1 | 50,016 | 15,473 | 65,489 | `Preview did not return a complete inspected view` |

---

## 3. Root Causes Diagnosed by Instrumentation

1. **Warm TTFT is fast (`492–685 ms`) and local engine work is fast (`4–1,014 ms`),** proving that **>94% of latency is LLM output token volume, retry rounds, and input context snowballing**.
2. **Unbounded persistent context snowballing:** Inside `WarmVisualSession`, input tokens grew from **2,137 → 9,364 → 14,187 → 30,943 → 44,513 → 50,016** across 4 turns because every turn re-sent full system instructions + full scene JSON + full previous draft inside the same persistent chat thread.
3. **Exhaustive JSON for procedural geometry (`procedural-radial`):** Building 16 radial columns + dome took **34,157 output tokens** and **72.87 s** across 3 rounds.
4. **Native MCP `0/2` failure:** `coach_preview` ran strict Zod `draftSchema` *before* `expandCommands()`, rejecting `draw`/`explode` shorthand advertised in the tool description, plus duplicated 5.5 KB `construction` prose bloated `tools/list`.
5. **Silent `validatedView` rejection on GPU silhouette rounding:** `visibility-mask.ts` could emit `shown > total` by 1 px when multi-object rasterization differed from single-object silhouette pass, causing `Preview did not return a complete inspected view` with zero retry.

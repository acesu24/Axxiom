# Build 24 — Native MCP Optimization, Granular Telemetry & Model Comparison

**Date:** 14 December 2026  
**Environment:** Windows, Node 22.23.5, Electron 45.7.0, Vite 8.4.2, AGY CLI (`agy.exe`), QuickJS WASM (`quickjs-emscripten@0.32.0`)  
**Benchmark Harness:** `tests/bench-mcp-evolution.mjs` (4 unseen cross-domain prompts: `simple-concept`, `engineering-weir`, `procedural-radial`, `cross-orbital`)

---

## 1. Implemented Optimizations

1. **Compact 4-Tool Native MCP Profile (`src/runtime/studio-tools.ts`, `src/desktop/main.ts`):**
   - Applied `{ slim: true }` **exclusively** to the built-in Native MCP operator (`--axiom-live-mcp`), exposing only 4 tools: `scene_exec`, `engine_reflect`, `coach_read`, and `scene_snapshot`.
   - External MCP clients (`--axiom-operator-port` for Codex, Claude, Antigravity IDE) keep the **full 17-tool interface** completely unchanged.
   - Measured `tools/list` payload dropped to **10,224 bytes** (~2,556 est. tokens) vs. **>38 KB** for the full 17-tool catalog (**>70% schema byte reduction**, verified in `tests/mcp-ergonomics.test.ts`).

2. **Shared Turn-Scoped Retry Budget & Host-Level Loop Guard (`src/runtime/mcp-turn-budget.ts`, `src/desktop/studio-operator.ts`, `src/runtime/live-mcp-session.ts`):**
   - Retry counters live in a single shared `McpTurnTracker` passed across all pooled `McpServer` instances — never inside individual stateless HTTP server instances.
   - Enforces a hard **3-attempt `scene_exec` budget** per turn (`MAX_EXEC_ATTEMPTS_PER_TURN = 3`), a hard **6-call per-turn MCP tool budget**, and a host-level **`maxAgentSteps = 8`** process termination guard in `LiveMcpSession` against runaway loops.

3. **Compact Machine-Readable Diagnostics + On-Demand Visual Evidence (`src/runtime/studio-tools.ts`):**
   - In `slim` mode, `scene_exec` returns ultra-compact JSON:
     - On `presented`: `{ status: "presented", rev, objs }` (**92 bytes** on a 1-shot turn).
     - On `review` / `invalid`: `{ status, attempt, remaining, issues[], hint }` (~300–550 bytes instead of 50+ KB of full view reports and base64 screenshots).
   - Preserves explicit on-demand `includeScreenshot: true` and `includeFullView: true` parameters when spatial reasoning genuinely requires inspecting the rendered PNG or full visibility geometry report.

4. **11-Dimension Granular Telemetry (`src/runtime/telemetry.ts`, `src/runtime/live-cli.ts`, `src/runtime/live-mcp-session.ts`, `src/runtime/live-coach.ts`):**
   - Captures: `inputTokens`, `outputTokens`, `reasoningTokens` (`thinking_tokens`), `cachedTokens` (`cache_read_tokens`), `toolDefinitionBytes` (+ est. tokens), `toolResponseBytes` (+ est. tokens), `remoteInferenceRounds`, `mcpCallCount`, `retryMs`, `firstVerifiedPresentMs`, and `totalTurnMs` (plus `model`, `earlyCompleted`, `recycledBeforeTurn`, `execAttempts`).
   - **Telemetry Bug Discovered & Fixed:** Raw inspection of persistent `agy.exe --input-format stream-json` JSON logs revealed that AGY reports **process-cumulative** `usage` and `num_turns` on every `result` frame across turns on the same child process. `WarmVisualSession` and `LiveMcpSession` now subtract the prior cumulative baseline on each persistent process so per-turn telemetry reports exact incremental token deltas while session recycling still evaluates true cumulative context size. Both raw benchmark captures and exact incremental deltas are reported transparently below.

---

## 2. Experiment A — Session Recycling Threshold Sweep (`8k` vs `14k` vs `26k`)

All runs used Native MCP (`--axiom-live-mcp`) with **`gemini-4-neon-low`** on the same 4 unseen prompts:

| Recycle Threshold | Pass Rate | Wall Mean | Wall p50 | Wall p95 | First Present Mean | Total Turn Mean | Retry Mean | Mean Tokens (Raw / Incr.) | Reasoning Mean | Cached Mean | Remote Rounds Mean | MCP Calls Mean | Tool Def Bytes | Tool Res Mean | Recycles (of 3) |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Build 23 Native MCP (ref) | 60% (3/5) | 115.60s | — | — | — | — | — | 58,182 | — | — | — | — | >38 KB | >50 KB | — |
| **8k** (`b24-mcp-neon-8k`) | 25% (1/4) | 78.19s | 71.36s | 92.78s | 87.86s | 78.01s | 33.79s | 21,790 / 21,790 | 1,842 | 14,704 | 4.50 | 3.00 | 10,224 B | 1,066 B | **3 / 3** |
| **14k** (`b24-mcp-neon-14k-v2`) | 50% (2/4) | 90.31s | 79.35s | 133.78s | 73.42s | 90.91s | 35.41s | 21,280 / 21,280 | 2,029 | 11,914 | 4.25 | 3.00 | 10,224 B | 1,084 B | **3 / 3** |
| **26k** (`b24-mcp-neon-26k`) | **75% (3/4)** | **61.56s** | **65.36s** | **79.07s** | **59.16s** | **63.02s** | **19.82s** | 22,785 / **17,645** | 1,958 | **19,117** *(peak 56,403)* | **3.50** | **2.25** | **10,224 B** | **704 B** *(min 92 B)* | **2 / 3** |

### Empirical Selection: `DEFAULT_MCP_RECYCLE_TOKENS = 26_000`
- A single Native MCP turn consumes **11k–21k tokens**, so both `8k` and `14k` forced a cold `agy.exe` restart after **every single turn** (`recycles = 3/3`), destroying cross-turn prompt cache hits and conversational continuity.
- **`26k`** kept the process warm across turns (`procedural-radial` ran warm with **56,403** cumulative / **42,959** incremental cached tokens), cut Native MCP wall time by **-46.7%** vs. Build 23 (`115.6s → 61.56s`), cut tokens by **-60.8%** raw (**-69.7%** incremental), reduced retry latency by **-44%** vs. `14k`, and delivered the highest pass rate (**75%**, including a 1-call `cross-orbital` pass in **35.25s** with a **92-byte** tool response).

---

## 3. Experiment B — Experimental Early Host-Side Turn Completion

### Upstream Protocol Probe
- Direct raw `agy.exe --input-format stream-json` probing showed that writing Turn 2 to stdin **before** Turn 1 emits its `result` frame causes `agy.exe` to **drop Turn 2** (timeout, zero output).
- After `scene_exec(..., autoPresent: true)` commits the scene, AGY still runs one short final inference round (`"Done."`), costing **1.6s–3.7s**.

### Safe Experimental Design & Result (`b24-mcp-neon-early`)
- With `--axiom-mcp-early-complete`, `LiveMcpSession` resolves the learner UI immediately via `tracker.onPresented` and arms an internal `drainingTurn` barrier so any subsequent Turn 2 waits for Turn 1's `result` frame (or safely recycles after 8s) before writing to stdin — preventing session corruption.
- Live result on `cross-orbital` (PASS, 17 objects, 2 MCP calls, `276 B` response):
  - `firstVerifiedPresentMs = 63,989 ms`, `totalTurnMs = 63,990 ms` (**0.00s** post-present delay vs. **2.99s–3.67s** in normal lifecycle).
- **Honest Trade-Off & Default:** Because the turn resolves before AGY emits its final `result` frame, synchronous per-turn token counts are unavailable (`tokens = 0` on early-completed turns, though the background drain still reads cumulative usage for recycling). Therefore, the **normal protocol lifecycle remains the default** and `--axiom-mcp-early-complete` is retained as an opt-in experimental flag.

---

## 4. Experiment C — Independent Model Benchmark: Neon vs. Hydrogen

Identical 4 unseen prompts (`simple-concept`, `engineering-weir`, `procedural-radial`, `cross-orbital`), identical hardware, identical validation and preview checks:

| Mode & Model | Pass Rate | Wall Mean | Wall p50 | Wall p95 | First Present Mean | Retry Mean | Raw Tokens Mean | Exact Incr. Tokens Mean* | Reasoning Mean | Cached Mean | Tool Def / Res Bytes |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Native MCP · Neon** (`gemini-4-neon-low`, 26k) | **75% (3/4)** | 61.56s | 65.36s | 79.07s | 59.16s | 19.82s | 22,785 | **17,645** | 1,958 | 19,117 | 10,224 B / 704 B |
| **Native MCP · Hydrogen** (`gemini-4-hydrogen-low`, 26k) | 25% (1/4) | **37.66s** | **32.85s** | **44.95s** | **31.71s** | **14.62s** | 21,944 | 21,944 | **1,112** | 12,457 | 10,224 B / 1,149 B |
| **Warm Programmable · Neon** (`gemini-4-neon-low`) | 50% (2/4) | 43.02s | 35.72s | 56.68s | 29.00s | 18.81s | 25,242 | **14,826** | 4,646 | 4,427 | 0 B / 0 B |
| **Warm Programmable · Hydrogen** (`gemini-4-hydrogen-low`) | **75% (3/4)** | **35.79s** | **22.16s** | 74.61s | **21.96s** | **11.14s** | 34,417 | **11,563** | 4,299 | **22,615** | 0 B / 0 B |

*\*Exact incremental tokens subtract prior cumulative `agy.exe` session baselines across warm turns/rounds, matching the cumulative-delta fix now applied in `WarmVisualSession` and `LiveMcpSession`.*

### Key Takeaways (Neon vs. Hydrogen)
- **Native MCP winner: Neon (`gemini-4-neon-low`)** — **3× higher pass rate** (`75%` vs. `25%`) on multi-step MCP spatial scripting, because Hydrogen more frequently missed helper schemas (`ax.solveBeam` load keys, `ax.sweep` station format) within the 3-attempt cap.
- **Warm Programmable winner: Hydrogen (`gemini-4-hydrogen-low`)** — **75% pass rate**, **22.16s median wall time**, **11.77s** first verified presentation on `cross-orbital` (`4,954` incremental tokens!), **21.12s** on `procedural-radial`, and **32.98s** on `engineering-weir` — **1.61× faster median latency** than Neon Warm and **2.95× faster median latency** than Neon Native MCP!

---

## 5. Honest Report of Failed Cases, Missing Telemetry & Upstream Limitations

### Failed Cases Preserved Honestly
- **`simple-concept` (cantilever beam bending):** Failed across all four Build 24 runs at the 3-attempt budget:
  - Native MCP Neon (`26k`): attempted to bind `beam.geometry.bend` before initializing `bend` on the `ax.box` geometry.
  - Native MCP Hydrogen (`26k`): `ax.solveBeam` load schema mismatch (`kind: 'point'`).
  - Warm Neon: invalid `model.bindings` path pattern after loft section schema retries.
  - Warm Hydrogen: `model.formulas` passed as object instead of array and `property` instead of `path` on bindings.
- **`engineering-weir`:** Passed on Native MCP Neon (`8k`, `14k`, `26k`) and Warm Hydrogen (`33.90s`), failed on Native MCP Hydrogen (`ax.sweep` station format / `ax.arrow` `geometry.length`), Native MCP Neon early-complete (`Math.pow(H, 1.5)` expression syntax), and Warm Neon (trace variable shadowing a model quantity).
- **`procedural-radial`:** Passed on Native MCP Neon (`14k`, `26k`), Warm Neon (`35.72s`), and Warm Hydrogen (`22.16s`); failed on Native MCP Neon `8k` and Native MCP Hydrogen `26k` at the 3-attempt cap.
- **`cross-orbital`:** Passed on Native MCP Neon `26k` (**35.25s, 1 MCP call, 92 B response**), Native MCP Neon Early (**63.99s, 0.00s gap**), Native MCP Hydrogen (**31.71s**), Warm Neon (**23.18s, 1 round**), and Warm Hydrogen (**11.77s, 1 round**).

### Missing / Unavailable Telemetry & Upstream Limitations
1. **Per-step breakdown inside `agy.exe` Native MCP turns:** AGY CLI streams `step_update` and final `result.usage` per user turn, not per internal remote inference round or MCP transport hop. Therefore `mcpTransportMs`, `toolDiscoveryMs`, and per-round token breakdowns within a single Native MCP turn remain `0` (only turn-level totals + host-measured `retryMs`, `toolDefinitionBytes`, `toolResponseBytes`, `firstVerifiedPresentMs`, and `totalTurnMs` are directly observable).
2. **Synchronous tokens on `--axiom-mcp-early-complete`:** Early-completed turns resolve before AGY emits `result.usage`, so synchronous `totalTokens` is `0` on those turns (cumulative usage is still captured asynchronously during background drain).
3. **Upstream AGY CLI protocol floor:** Even with 4 tools (`10,224 B`), `92 B` responses, and `26k` warm caching, AGY's Native MCP agent loop still adds ~1.5×–2.5× wall latency vs. Warm Programmable execution due to AGY's internal tool-dispatch round trips and mandatory final `"Done."` inference turn.

---

## 6. Reproducible Benchmark Commands

```powershell
# Regression suites
npm.cmd run check
npm.cmd test
npm.cmd run build
npm.cmd run test:learner
npm.cmd run test:operator

# Recycle threshold sweep (Native MCP Neon: 8k / 14k / 26k)
node tests/bench-mcp-evolution.mjs --mode=native-mcp --model=gemini-4-neon-low --recycle=8000 --tag=b24-mcp-neon-8k
node tests/bench-mcp-evolution.mjs --mode=native-mcp --model=gemini-4-neon-low --recycle=14000 --tag=b24-mcp-neon-14k
node tests/bench-mcp-evolution.mjs --mode=native-mcp --model=gemini-4-neon-low --recycle=26000 --tag=b24-mcp-neon-26k

# Experimental early host-side turn completion
node tests/bench-mcp-evolution.mjs --mode=native-mcp --model=gemini-4-neon-low --recycle=26000 --early-complete --only=engineering-weir,cross-orbital --tag=b24-mcp-neon-early

# Independent Neon vs. Hydrogen comparison (Native MCP + Warm Programmable)
node tests/bench-mcp-evolution.mjs --mode=native-mcp --model=gemini-4-hydrogen-low --recycle=26000 --tag=b24-mcp-hydrogen-26k
node tests/bench-mcp-evolution.mjs --mode=warm-json --model=gemini-4-neon-low --tag=b24-warm-neon
node tests/bench-mcp-evolution.mjs --mode=warm-json --model=gemini-4-hydrogen-low --tag=b24-warm-hydrogen
```

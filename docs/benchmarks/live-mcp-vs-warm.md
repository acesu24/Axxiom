# Live A/B Benchmark: Cold JSON vs. Native CLI MCP vs. Warm Persistent Session · 14 December 2026

Windows Electron 45.7.0, **AGY CLI 1.5.30** (`gemini-4-neon-low`), 1280 × 720, blank profile per case.

## Measured A/B Comparison

| Mode | `hge-retaining-wall` | `hge` Surcharge Follow-up | `psad-truss-3d` | `mste-vertical-curve` | Pass Rate | Typical Tokens / Turn |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| **A. Cold One-Shot JSON** (`--axiom-cold`) | **PASS** 52.4s (2 att) | — | **PASS** 55.3s (3 att) | **PASS** 61.4s (2 att) | **3 / 3** | 3.5k–7.4k |
| **B. Native CLI MCP** (`--axiom-live-mcp`) | FAIL 78.9s (14 tool calls) | — | FAIL 47.8s (5 tool calls) | FAIL 80.3s (12 tool calls) | **0 / 3** | 12.7k–24.6k |
| **C. Warm Persistent Session** (`start:live` default) | **PASS** 57.4s (2 att, `fit → orbit`) | **PASS 16.1s** (1st att!) | **PASS 43.4s** (2 att) | **PASS 33.9s** (1st att!) | **4 / 4** | 3.3k–14.2k (20.3k on Turn 2 cumulative) |

## Key Findings

1. **Why Native CLI MCP (`--axiom-live-mcp`) underperformed in `agy.exe` 1.5.30:**
   - Although `studio-operator.ts` now completes the full StreamableHTTP MCP handshake with `antigravity-client` (fixed `Accept` header normalization), `agy.exe` lazy-loads MCP tools through `call_mcp_tool` and burns 5–14 LLM round-trips + 12k–24k tokens fighting raw `coach_preview` schemas without our compact `draw` / `explode` / `recovery`-hoisting expander.
   - External MCP clients (Antigravity IDE, Codex, Claude) still connect cleanly to AXIOM's loopback MCP server (`start:coach` / `start:operator`) just like Blender/Unreal MCP.
2. **Why `WarmVisualSession` (`start:live` default) won decisively:**
   - Keeps ONE pre-warmed `agy.exe` `stream-json` process alive across retries and follow-up turns with strict zero-shell isolation (`tools: ["finish"]`, denied shell/file/URL/MCP).
   - Cut `mste-vertical-curve` from **61.4s → 33.9s (-45%)**, `psad-truss-3d` from **55.3s → 43.4s (-22%)**, and delivered a **16.1-second 1st-attempt warm multi-turn follow-up** (`hge-retaining-wall-followup`) that preserved the retaining wall, added `Surcharge q`, morphed the triangular pressure prism into a trapezoid, and raised the resultant `Pa`!
   - Minor visual note on `hge-retaining-wall` Turn 1: `Base Friction` label sits slightly close to the bottom explanation bar (cleared cleanly on Turn 2).

## Screenshot Evidence
- [Warm Multi-Turn Follow-Up: Surcharge q & Trapezoidal Rankine Pressure (16.1s)](live-warm-hge-followup.png)

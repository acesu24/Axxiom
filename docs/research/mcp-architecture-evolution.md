# AXIOM — Phase 0: MCP Architecture Evolution & Inference Optimization Audit

**Date:** 2026-12-14  
**Baseline Commit:** `b664aa1` (`main`)

---

## 1. Reference Architecture & Licensing Audit

| Project | Availability | License | Core Architecture | Principles Adapted for AXIOM |
|---|---|---|---|---|
| **Epic Games Official Unreal MCP (UE 5.8 / 5.9)** | Official Epic Docs | Unreal Engine EULA | Embedded MCP server inside the Editor, dynamic **Toolset Registry**, `UCLASS`/`UPROPERTY`/`UFUNCTION` reflection, **Tiered Reflection Summaries** (Discovery → Summary → Detail), toolset whitelisting | Tiered on-demand capability reflection (`engine_reflect`) so prompts never dump monolithic engine docs; atomic transaction rollback |
| **`db-lyon/ue-mcp`** | GitHub | **MIT** | Dual-mode offline + live JSON-RPC WebSocket bridge with deep property introspection and Editor undo transactions | Lightweight live scene query & object property introspection + persistent bridge reuse |
| **`IvanMurzak/Unreal-MCP`** | GitHub | **Apache-2.0** (core) / PolyForm Shield 1.0 (certain RQL/code-exec sub-components) | Modular subsystem extensions + structured query/mutation bridge | Clean versioned capability registration per subsystem (geometry, math, solvers, animation) without copying any PolyForm components |
| **`chongdashu/unreal-mcp`** | GitHub | **MIT** | Lightweight MCP bridge translating JSON-RPC calls into batched native engine commands | Minimalist, low-boilerplate MCP tool surface |
| **`ahujasid/blender-mcp` (`mcp-for-blender`)** | GitHub | **GPL-3.0-or-later** (v2.3.4 and earlier MIT) | `execute_blender_code` programmable scene construction over local socket to main-thread timer | **Concept only (zero code copied due to GPL-3.0):** programmable scene construction via loops, math, and helper functions—rebuilt cleanly in AXIOM inside a **WASM-isolated QuickJS sandbox** (no unsandboxed `exec()`) |
| **Model Context Protocol SDK** (`@modelcontextprotocol/sdk` `1.32.2`) | npm (already installed) | **MIT** | Streamable HTTP / stdio JSON-RPC 2.0, structured tool outputs, resources, notifications | Persistent server/transport reuse + compact composable tools |
| **`quickjs-emscripten` (`0.32.0`)** | npm | **MIT** | QuickJS ES2023 engine compiled to WebAssembly with zero host Node/Electron access, `setMemoryLimit`, `setMaxStackSize`, `setInterruptHandler` | Sandboxed programmable spatial execution engine (`SpatialScriptRuntime`) |

---

## 2. Audit of Current AXIOM Bottlenecks (`b664aa1`)

Inspecting `src/runtime/studio-tools.ts`, `src/desktop/studio-operator.ts`, `src/runtime/live-cli.ts`, `src/runtime/live-mcp-session.ts`, `src/runtime/live-coach.ts`, `src/runtime/prompt-builder.ts`, and `src/renderer/studio-world.ts` revealed **9 concrete bottlenecks**:

1. **Duplicated 5.5 KB Tool Description Bloat (`studio-tools.ts`):** `construction` (~5,480 chars / ~1,400 tokens) is appended verbatim to `coach_preview`, `coach_respond`, and `scene_apply`, inflating every MCP `tools/list` payload by ~4,500+ tokens before the first question is read.
2. **Pre-Expansion Strict Schema Rejection (`studio-tools.ts:45`):** `coach_preview` advertises compact `draw`/`explode` shorthand in its description, yet validates `inputSchema: draftSchema` *before* `expandCommands()` executes—forcing schema-error retry rounds in native MCP mode.
3. **Conflicting `autoPresent` vs. `coach_present` Signals (`live-coach.ts:97`, `coach-preview.ts:47`):** Even when `autoPresent: true` already published the scene, `coach_preview` returns `next: { tool: "coach_present", ... }`, triggering redundant follow-up tool calls.
4. **Per-Request MCP Server Re-instantiation (`studio-operator.ts:60–71`):** Every HTTP POST to `/mcp` constructs a fresh `McpServer`, registers all 18 Zod schemas, converts them to JSON Schema, and tears it down.
5. **Unnecessary Screenshot Payloads on Auto-Presented Success (`studio-tools.ts:53–58`):** `coach_preview` returns a 50–150 KB base64 PNG image back to the LLM even when `status === "ready"` and `autoPresent: true` already completed the turn.
6. **Redundant Full System Prompt & Full Scene Re-Transmission (`live-coach.ts:161`, `live-cli.ts:239`):** Inside a persistent `WarmVisualSession`, `live-coach.ts` resends the entire `CORE_INSTRUCTIONS` + `MODULES` header (~1,000–2,500 tokens) and full scene JSON on every retry and every follow-up turn.
7. **Exhaustive JSON Token Generation for Complex/Repeated Geometry:** Without programmable loops/functions, constructing 20–100 arranged objects (gears, arches, trusses, orbital rings, parametric surfaces) requires outputting thousands of JSON tokens (15–40s of pure token generation).
8. **Cosmetic Visual Issues Escalated to Full LLM Retries:** Overlapping screen-space labels (`label-overlap`) and viewport-edge label clipping (`label-clipped`) bounce back to AGY for a 15–25s retry instead of being resolved deterministically in the renderer while keeping all physical geometry and engineering values untouched.
9. **Zero Progressive Visual Feedback During Generation:** While AGY generates, the user only sees static status text; no provisional progress stages or early streamed feedback appear until final atomic commit.

---

## 3. Target Architecture (Phases 1–9)

```text
Student Question
       │
       ▼
Latency Telemetry (Phase 1) + Persistent Context Delta Orchestrator (Phase 6)
       │
       ├──► Tiered Engine Reflection Registry (`engine_reflect`, Phase 3)
       ├──► Compact Composable MCP Server (`studio-tools.ts`, Phase 5)
       │        • `scene_exec` (programmable WASM QuickJS + atomic batch + verify/preview/present)
       │        • `engine_reflect` (tiered discovery / signature / schema / scene query)
       │        • Backward-compatible `coach_*`, `scene_*`, `*_analyze` tools
       │
       ▼
Sandboxed QuickJS WASM Spatial Runtime (`SpatialScriptRuntime`, Phase 2 + Phase 4)
       │  • Hard limits: 16 MB heap, 512 KB stack, 750 ms timeout, 120 object cap, zero Node/FS/net
       │  • Built-in `axiom` SDK: geometry helpers, vectors/math, procedural meshes,
       │    parametric surfaces, loops/instancing, animations, solvers, model bindings, inspect
       │  • Atomic transaction + rollback on any validation failure
       │
       ▼
Deterministic Visual Self-Correction (Phase 7) + Progressive Preview (Phase 8)
       │  • Screen-space label repulsion & viewport clamping (cosmetic only; geometry untouched)
       │  • Auto-fit, auto-orbit, overlay arrow contact tolerance, thin-member pin fallback
       │  • Streamed generation stages & provisional stage telemetry
       ▼
Atomic Verified Scene Commit -> Three.js Renderer
```

---

## 4. Security Threat Model (Phase 2 Sandbox)

| Threat | Mitigation |
|---|---|
| Host filesystem / Electron IPC / `process` / `require` access | QuickJS executes inside isolated WebAssembly linear memory (`quickjs-emscripten`). No Node globals, `fetch`, `fs`, `process`, or `eval`-to-host bridges exist in the guest realm. |
| Infinite loops (`while(true){}`, runaway recursion) | Bytecode-level `setInterruptHandler` checks elapsed wall time (default 750 ms) and max host API calls (default 500) + `setMaxStackSize(512 KB)`. |
| Memory exhaustion (`new Array(1e9)`, string doubling) | Hard `setMemoryLimit(16 MB)` inside the WASM runtime; guest OOM throws a clean catchable error without affecting the host process. |
| Prototype pollution / host object tampering | All values crossing the WASM boundary are serialized pure JSON primitives/arrays/objects and validated through AXIOM's existing strict Zod `studioRequestSchema` before touching `StudioSession`. |
| Scene corruption on partial failure | Scripts emit a command buffer only; `applyStudioCommands` runs against a `structuredClone` dry-run and commits atomically or rolls back cleanly. |
| Renderer code execution | Scripts never generate HTML/DOM/renderer JS; output is strictly validated declarative AXIOM scene commands. |

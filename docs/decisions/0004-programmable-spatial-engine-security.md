# Decision 0004: Sandboxed Programmable Spatial Execution & Security Threat Model

**Status:** Accepted & Verified  
**Date:** 2026-12-14  
**Scope:** `src/runtime/spatial-script.ts`, `src/runtime/studio-tools.ts`, `src/runtime/engine-reflection.ts`, `src/runtime/live-mcp-session.ts`, `src/desktop/studio-operator.ts`

---

## 1. Decision

Adopt **`quickjs-emscripten@0.32.0` (MIT)** WebAssembly isolation to execute AI-authored JavaScript spatial programs (`ax.*`) locally inside AXIOM, replacing exhaustive raw JSON repetition while strictly preserving AXIOM's host security boundaries.

All script output compiles into the same versioned, Zod-validated `StudioCommand[]` batch and passes through `StudioSession` / `verifyProposal` / `CoachPreview` before touching the live scene.

---

## 2. Threat Model & Mitigations

| Threat | Mitigation | Verification |
|---|---|---|
| **Host Node / Electron / FS / Shell / Network escape** | Code executes inside a fresh QuickJS WASM VM (`runtime.newContext()`) with zero Node globals (`process`, `require`, `fetch`, `fs`, `child_process`, `Buffer`, `eval` of host objects). | `tests/spatial-script.test.ts` (escape probes assert `undefined` / blocked) |
| **Infinite loops / CPU DoS** | Dual interrupt guard: wall-clock timeout (`750 ms` default, clamped `50–5000 ms`) AND VM tick ceiling (`timeoutMs * 250` interrupt ticks). | `tests/spatial-script.test.ts` (`while (true) {}` killed in <200 ms) |
| **Memory exhaustion / Stack overflow** | Per-execution QuickJS memory cap (`16 MiB` default, max `64 MiB`) and call-stack limit (`512 KiB` default). Memory limit and interrupt handler are removed *before* host error/result extraction so OOM errors never crash the host collector. | `tests/spatial-script.test.ts` (OOM array & infinite recursion safely return `stage: "memory"`) |
| **Prelude tampering / Prototype or `JSON.stringify` hijack** | Prelude executes in a separate `evalCode` call; collector closure handle is held host-side only (never exposed on `globalThis`); pristine `JSON.stringify`/`JSON.parse` captured before user code runs; `globalThis.__hostSolve` deleted immediately inside the prelude closure. | `tests/spatial-script.test.ts` (`JSON.stringify` override + `Promise` throw + `__hostSolve` probe) |
| **Solver bridge / Output payload DoS** | Max 8 deterministic solver calls (`beam`, `cele`, `measure`), max 32 KiB solver request JSON, max 160 emitted commands, max 256 KiB total output JSON, max 16 KiB / 24 keys for `computed` logs. | `src/runtime/spatial-script.ts`, `tests/spatial-script.test.ts` |
| **Learner turn-ownership / preview bypass via MCP `scene_exec`** | `mode: "apply"` is hard-rejected in learner mode (must use `mode: "preview"` with valid active UUID `turnId` and exact `baseRevision`); `mode: "preview"` is hard-rejected in studio-operator mode. | `src/runtime/studio-tools.ts`, `tests/mcp-ergonomics.test.ts` |
| **AGY CLI tool permission / host access** | Loopback MCP server binds strictly to `127.0.0.1` with 24-byte `base64url` Bearer auth (`timingSafeEqual`), rejects `Origin` headers, enforces 256 KiB body limit. `LiveMcpSession` denies `command(*)`, `read_file(*)`, `write_file(*)`, `read_url(*)`, `execute_url(*)`, sets `allowNonWorkspaceAccess: false` and `commandExecutionPolicy: off`. | `src/desktop/studio-operator.ts`, `src/runtime/live-mcp-session.ts`, `npm run test:operator` |

---

## 3. Independent Security Review Audit Trail

An independent read-only security reviewer audited all Phase 0–8 changes prior to final benchmarking and identified 10 findings (1 Critical, 4 High, 4 Medium, 1 Low). All 10 were remediated and unit-tested in commit `aaa4e91`:
- Blocked `mode: "apply"` in learner mode and required explicit `baseRevision` + active UUID `turnId` on mutating `scene_exec` calls.
- Separated prelude evaluation from user script evaluation, captured pristine `JSON.stringify`, deleted `globalThis.__hostSolve`, added `safeDispose` (`handle.alive` guards), and lifted memory/interrupt guards before reading QuickJS error handles.
- Enforced strict byte caps on solver payloads (32 KiB), output JSON (256 KiB), and `computed` logs (16 KiB / 24 keys).
- Fixed schema-mismatched builder helpers (`ax.boolean`, `ax.dim`, `ax.cut`, `ax.plot`, `normalizeBeamArgs`) and `StudioSession.validatedView` overlay-arrow handling.

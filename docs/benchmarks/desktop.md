# Windows desktop verification

Electron 45.7.0 with Playwright 1.65.2 on the development host on 11 December 2026. Windowed WebGL samples used a 1418 × 844 renderer viewport and 60 consecutive requestAnimationFrame gaps. The restart check also entered fullscreen.

| Check | Result |
| --- | --- |
| TypeScript checks and production Vite build | Passed |
| Node tests | 7 passed |
| Dependency advisory audit | 0 vulnerabilities reported |
| Desktop mock lesson | Keyboard focus, console close, geometry and camera transition, drag orbit, misconception fixture, axis slider and restart passed |
| Rendering fallback | Lesson and saved geometry visible with WebGL context creation deliberately unavailable |
| Actual installed AGY preflight | Blocked before sending student text |
| Frame cadence | 16.7 ms median in both samples. p95 was 17.3 ms idle and 17.2 ms in the lesson. |
| Interruption | The renderer reported the mock turn stopped after 17 ms in the measured run. |

Frame cadence is an observation on this host. The interruption sample measures the visible state change in mock mode. Provider latency and target GPU throughput remain open.

[Idle particles](idle.png) · [Console](console.png) · [Initial lesson](lesson.png) · [Follow-up](follow-up.png) · [2D fallback](fallback.png) · [AGY preflight](agy-preflight.png)

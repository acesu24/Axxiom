# Diagram correction · 12 December 2026

The coach can use the existing inspect command with two optional fields. Include each critical detail, even a tiny arrowhead, among the one to eight targets.

```json
{"op":"inspect","targets":["plate","head","upper","lower"],"diagram":true,"overlayArrows":["upper","lower"]}
```

With diagram enabled and an actionable finding, the planner fits all visible geometry. If obstruction was detected, it also tests lenses at 2×, 4× and 8× with greater camera distance. It scores clear rays and separation in projected pixels, including blockers outside the target list. Direction stays fixed unless allowOrbit is explicitly enabled. The lens is transient. A new authored edit resets it and a resize recomputes the fit. Read the actual camera and inspection.zoom (default 1) together. Copying the drawn eye alone into an authored camera loses the lens effect.

The optional overlayArrows list accepts up to eight distinct arrow IDs. Partial coverage is marked intentional only if at least one ray remains clear and all sampled blockers are declared arrows. The evidence stays in before and remaining. Complete blockage remains actionable. Intent is supplied by the coach. The camera planner cannot decide whether that teaching choice is appropriate. Raw warnings are retained and the strict runner returns a nonzero status when any finding remains.

## Desktop evidence

Windows Electron launched with Playwright in local operator mode using temporary profiles, reduced motion and deterministic MCP replies. The reference was the [first CELE study](cele-01/README.md). We reused all 12 turns with diagram enabled, requested the head and both force arrows for the couple, and declared its two force arrows. The same object data, formulas, authored cameras, reply text and numerical results were verified in both replays.

| View | Original | Diagram at 1500 × 900 | Diagram at 900 × 900 |
| --- | --- | --- | --- |
| Loader | 7/9 clear on each end | 9/9 each | 9/9 each |
| Wait interval | 8/9 clear | 9/9 | 9/9 |
| Arrowhead | 43 px high | 68 px | 64 px |
| Force on plate | 6/9 clear | 6/9, intentional | 6/9, intentional |

11/12 views had zero findings at each width, up from 8/12 at the original desktop width. Both strict runs retained the plate finding. The diagram viewport height was 675 px within each 900 px window. Label visibility, geometry and continuity checks passed. The wait label area is still dense at narrow width. This sample does not establish general readability, comprehension, animation quality or AGY performance.

Reproduce from the repository root after building. Run `node tests/cele-round.mjs` first for reference captures if missing. Then run `node tests/cele-round.mjs --diagram` and repeat with `--narrow`. Confirm complete 12-row indexes even when the strict runs exit 1. Run `node tests/cele-check.mjs --diagram` with and without `--narrow`, then `node tests/cele-comparison.mjs` for the standalone comparison in test-results/cele-01/comparison.html.

Type checks, build, 73 automated tests and the separate Electron mock desktop test passed including WebGL fallback. The windowed mock also launched through npm start. The comparison was checked in Edge at 1440 and 390 px. AGY was skipped.

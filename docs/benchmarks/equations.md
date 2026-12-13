# Floating equations · 12 December 2026

The learner can move through linked formulas using the arrow controls above the scene or the left and right keys while the timeline is idle. Values substitutes the current model operands. Symbols restores the symbolic expression. The highlighted objects and result share an amber accent. The active step follows a parameter edit when the step sequence is unchanged. The choice is local to the view and does not create scene revisions.

## Narrowing a pipe

A scripted coach used the [replay commands](equations.json) to illustrate steady flow with Q fixed at 0.4 m³/s. The end view uses the same radius as the outlet. The velocity arrow below the pipe uses a fixed schematic scale of 2.4 scene units per m/s. It represents speed, not a physical pipe dimension.

| Area step | Speed after reducing the diameter |
| --- | --- |
| ![Outlet highlighted with area equation](area-step.png) | ![Velocity highlighted with numeric substitution](speed-fast.png) |

At D = 1.2 m the outlet area is 1.131 m² and the mean speed is 0.354 m/s. At D = 0.6 m they become 0.283 m² and 1.415 m/s. The unrounded model values show a fourfold speed increase. [Narrow window](area-narrow.png)

## Coach contract

Add steps to the existing model. Each quantity names an existing formula. Each step identifies one to eight distinct object IDs. Use one to twelve steps and zero to eight decimal places per result.

```json
"steps": [
  {"title":"Find the outlet area","quantity":"A","targets":["diameter","area","section"],"digits":3},
  {"title":"Divide discharge by area","quantity":"V","targets":["arrow","speed"],"digits":3}
]
```

The arithmetic parser produces the display tree and evaluation function together. The learner renders structured MathML with text nodes. It accepts no markup from the coach. Values mode rounds displayed operands to six significant digits. Full model precision drives the result. Units come from the model. The coach supplies the sequence and reasoning. There is no symbolic proof generator.

Read the zero-based step in scene_observe or the active equation name in coach_read with includeContext enabled. Private preview reserves the same vertical space and begins at the first step. The actual learner can retain another step from the prior view. Inspect again after publication. Long formulas can require scrolling. Timeline controls take priority over equation keys during playback. The learner WebGL view supports this overlay. Studio remains the authoring workspace.

## Verification

Run `node tests/learner-desktop.mjs --equations` after building. Windows Electron, temporary profile, scripted MCP coach and reduced motion. The desktop exercise privately previews and presents the scene, steps with keyboard and buttons, substitutes values, halves the diameter and checks the caption, formula, view reports and removal of the overlay. Both 1500 × 900 and 800 × 720 passed without inspection flags on the tested steps. The visibility mask now counts targeted dimension lines, which can remain clear even if the endpoint markers vanish at low resolution. The [unit tests](../../tests/equations.test.ts) cover precedence, invalid references, persisted scene validation and numerical ratios. Live AGY was skipped.

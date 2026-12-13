# Sustained follow-ups · 12 December 2026

Can a coach change the representation, revisit a previous decision and preserve a later constraint in the same learner scene?

The original [CELE stockpile exercise](cele-01/README.md) now continues through five follow-ups. Each turn enters through the learner prompt. Codex scripted the replies using existing AXIOM tools, with no new app primitives or live AGY. The coach reads the current scene before each revision. The final edit recovers the original radius from the stored outline and checks the previous equal-volume share before changing the radius input.

| Revision | Requested view | Check |
| --- | --- | --- |
| 1 | Cone with radius 2 m and height 3 m | 4π m³ |
| 2 | Spread to 2.7 m radius at constant volume | Height 1.64609 m |
| 3 | Expose the vertical section | Front half hidden, original outline remains |
| 4 | Separate at half height | Top holds 1/8 of the material |
| 5 | Make volumes equal | Cut 0.33959 m above the base |
| 6 | Restore radius 2 m and retain equal volumes | Cut 0.61890 m above the base |

The top cone and lower frustum are separated by a presentation gap of 0.85 m. The model preserves the ideal volume. The audit independently recovers heights, radii and volumes from the generating profiles using cone and frustum formulas. It checks the matching interface, proportional slopes, label values, anchor location, revision order and retained IDs. Obsolete annotations are deliberately hidden. Volumes are independently rounded for display. The revolved mesh has 48 segments.

## Results

Both runs passed six of six revisions with no reported inspection issues or hidden active notes. The saved scenes matched across widths. On first review, the upper cone visually covered the base label's anchor despite a clean automatic report. The coach moved the anchor to the near surface at mid-height and lowered the camera. Both final captures show a clear gap and distinct anchors. The audit now checks that the base anchor lies on the front half of the surface. This case-specific check does not automatically detect all label occlusion.

Windows Electron ran via Playwright with temporary profiles, local MCP operator transport and reduced motion at 1500 × 900 and 900 × 900. Reproduce after building with `node tests/cele-round.mjs --chain`, then `node tests/cele-round.mjs --chain --narrow`, then `node tests/cele-chain-gallery.mjs`. Open test-results/cele-01/lesson.html. The walkthrough was verified in Edge at 1440 and 390 px.

This tests one scripted conversation and the harness's ability to preserve state. Open-ended interpretation, alternative follow-up orders, animation quality and independent student understanding remain unmeasured.

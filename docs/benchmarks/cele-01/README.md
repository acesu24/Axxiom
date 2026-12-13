# CELE study 01 · 12 December 2026

Can a coach revise the student's existing diagram when the next question changes the explanation?

Six of six edits retained all original object IDs. All twelve views matched the selected numerical answers and passed checks on scene geometry. Every enabled note was reported visible. Eight views had no inspection flags. **The strict visual run failed on four views.** No renderer changes or scenario-specific app features were made for this study.

## Evidence

Codex wrote an original practice pool, excluded the earlier fifteen screenshot situations, and sampled two of four candidates per subject. The [initial prompts](draw.json) and [coach batches](../../../tests/cele-first.mjs) ran first. The [baseline record](first-record.json) contains the initial batch file hash and six capture hashes. Only then was one [follow-up](follow.json) drawn per scene, and Codex wrote [the revisions](../../../tests/cele-follow.mjs). The draw is recorded for replay. The questions are self-authored and the coach knew the domain. This is a small held-out follow-up exercise with scripted replay. It cannot measure independent model performance, arbitrary question coverage, learning outcomes or live AGY reliability.

The desktop test submitted each prompt through the learner input and used the operator MCP endpoint to inspect, answer, observe and capture the rendered revision. Each pair begins with a fresh scene. The second turn increments the revision once without clearing. The gallery uses the paired replay captures. The first run is separately hashed because view timing can change pixels. Reduced motion was enabled at 1500 × 900. Animation quality was outside this test.

| Case | Initial result | Student change and measured result | Visual review |
| --- | --- | --- | --- |
| MSTE loader | Five equal durations of 72 s | Reserve 30 s within 360 s, leaving five 66 s blocks | Both flagged. End blocks then the wait block partly obscured in projection. World-space intervals have gaps. |
| MSTE stockpile | 4π m³ | Radius 2.7 m, height 1.6461 m with equal volume | Both clear. Original profile retained for comparison. |
| HGE channel | Wet boundary 6 m, area 4 m² | Ratio to width gives 1 m, ratio to perimeter gives 0.667 m | Both clear. Radius bar represents an equivalent length. |
| HGE rainfall | 1,736 L | 1,215.2 L runoff plus 520.8 L losses | Both clear. Split widths encode fractions and depth is magnified 25×. |
| PSAD couple | Zero resultant, 10 kN·m clockwise | Half separation gives 5 kN·m clockwise | Both flagged. Small initial arrowhead, then lower force drawn over the plate. The overlay is deliberate. |
| PSAD tie | 2 mm elongation | 200 mm² gives 4 mm against the same unloaded end | Both clear. Extension is magnified 250×. |

All 12 captures were visually reviewed. The force overlay illustrates why an obstruction warning needs interpretation. Next, let the coach distinguish an intentional foreground annotation from a hidden teaching target, and recheck the corrected view while retaining the original warning. Test with narrow learner viewports and longer chains of edits.

## Replay from the repository root

1. Run `npm.cmd run build` and optionally `node tests/cele-round.mjs --initial` for the baseline.
2. Run `node tests/cele-round.mjs`. A nonzero status is expected for any outstanding inspection flags. Confirm that all twelve records were written to `test-results/cele-01/replay/index.json` in this run before interpreting results.
3. Run `node tests/cele-check.mjs` for separate arithmetic, geometry, image integrity and continuity checks. These inspect the scene description and readback. They cannot grade pixel-level clarity.
4. Run `node tests/cele-gallery.mjs` and open `test-results/cele-01/replay/index.html`. The standalone gallery contains the captures. Its headline reports this study's recorded score.

Runtime source SHA-256 before and after the exercise was `6f292eaa07c10ddc2329fbc12de25f44b779a8845092d965a0c3361c19c8b869` over sorted tracked and nonignored untracked paths plus bytes under src, package.json, package-lock.json, index.html and studio.html. This includes local work beyond the last Git commit. The build, type checks and 71 existing tests passed.

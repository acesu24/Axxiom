# AXIOM opening studies

This is an independent review player. All three eight-second concepts finish on the AXIOM wordmark. No files in the learner boot path are replaced.

- **A · Load Path** follows a cable-stayed bridge at sunrise. A banked camera moves through a fan of cables into a symmetrical view along the deck. The rhythm accelerates as the pylons pass.
- **B · Keystone** rotates a compass drawing into a stone arch. Each pair of stones lands on a pitched click. A low impact marks the final brass-colored keystone.
- **C · Resonance** folds a vibrating ribbon into a luminous figure eight. The sound moves from repeating harmonics to a sustained chord.

## Watch

Open the generated `AXIOM.html` in Chrome or Edge. Choose any thumbnail, or select **Play all**. A, B and C select cuts. Space pauses, the arrow keys seek, and F toggles full screen. The HTML includes the graphics engine and makes no network calls. Audio starts on interaction.

## Rebuild

From the repository root after installing the project dependencies, run these commands in order. The browser checks require Playwright Chromium. The last step requires FFmpeg with VP9 and Opus encoding.

```sh
node concepts/openings/pack.mjs
node concepts/openings/proof.mjs
node concepts/openings/proof.mjs --animate
node concepts/openings/export.mjs
```

The player, silent GIFs and a 24-second WebM with audio are written to `../AXIOM-Openings/`. Temporary frames and audio are written to `test-results/opening-studies/`. The interactive player renders the 3D scenes in real time. The export samples 192 frames per concept and renders the same scores using offline Web Audio.

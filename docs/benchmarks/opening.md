# Welcome to Axiom

## Startup and replay

The learner opening waits for the window to be visible and focused. Losing focus, minimizing or hiding pauses the timeline and audio. The desktop sends only a visibility flag to the two learner preloads because the browser's visibility state can lag behind the native window. The listener detaches when the opening finishes or is skipped.

Clicks during the initial black screen and unrelated keystrokes no longer skip the opening. Escape, Space and Enter skip deliberately. Backtick and Ctrl+K open the console. A primary click skips once the animation is visible. Settings → Replay Opening runs the same sequence without clearing the lesson.

The Windows Electron test in `tests/opening.mjs` covers the complete launch, replay with Alaya, incidental input during the prelude, a four-second hide during assembly, restoration to the same phase, skip, mute and reduced motion.

This test, TypeScript checks, the production build and all 192 unit tests passed. A separate fullscreen Live run with a temporary copy of a saved scene and local settings reached every opening phase. Replay showed the globe again and Escape restored study mode. No coaching request was sent.

## Build 22

With effects enabled, footsteps and the lab announcement precede particle assembly at 3.90 seconds. Axiom pulls scattered points into a vortex. The later particles move faster, compress into a globe and rebound. Alaya gathers its core from a rising stream, then draws the two twisting ribbons from opposite directions. A traveling wave follows the last stitches.

Both animations use the selected theme and meet the same bass impact at 6.70 seconds. The relay flicker follows at 7.53 seconds, the floor at 8.06, panel ascent at 9.14, welcome at 12.35 and controls at 14.04. The opening finishes at 15.04 seconds. Muting removes 3.35 seconds. Reduced motion keeps the short greeting and skips the assembly and impact. Escape skips to the finished model.

![Axiom on the left and Alaya on the right](assembly.webp)

[Full opening audio](assembly.mp3)

The comparison shows five seconds of the Windows Electron learner window, cropped around each model. Captures were made with sound off and aligned to the particle phase. The audio comes from a separate run with effects enabled. The recorded peak was 0.413. TypeScript, production build, all 169 automated tests and the desktop opening check passed, including keyboard skip, reduced motion and mute.

## Build 21

Alaya uses the original globe's particle size, depth shading and palette. Two sheets of 3,100 points rotate in opposite directions. Their planes slowly fold toward each other and reopen. The other 4,300 points form the inner globe and drifting dust. Reduced motion stops the orbit clock. The handoff to lesson geometry uses the same two rotation matrices as the renderer.

The top row shows Axiom. The bottom row shows Alaya. From left to right the palettes are Cyan Abyss, Emerald Observatory, Obsidian Gold, Aurora Violet and Blueprint Cobalt.

![Axiom and Alaya in all five themes](alaya-themes.png)

On Windows, TypeScript, production build and all 169 automated tests passed. The Electron check missed the entry phase twice while waiting for earlier screenshot files. It passed after capture and phase observation were allowed to overlap. The app's opening timing is unchanged. The comparison above uses five live palette switches and both model selections in an isolated Electron profile.

## Build 20

Settings → 3D Graphics & Performance → Axiom Models now offers Axiom and Alaya. The stored value remains `ayala` for existing profiles. Two tilted orbits use 3,600 points each. The other 3,300 form the blue-white core and its sparks. The renderer samples each ring's current orientation for the lesson transition. The original globe and startup audio remain unchanged.

![Alaya in the learner window](alaya.png)

TypeScript checks, production build, 169 tests and the Windows Electron opening test passed. Inspected the 1418 × 844 idle model and the 800 × 720 reduced-motion welcome. Verified persistence and switching back to Axiom. No live AGY calls were needed.

## Build 19

The full opening runs 12.8 seconds. Three footsteps begin at 0.12, 0.69 and 1.22 seconds. A two-note cue introduces Microsoft Zira Desktop saying “Axiom Lab activated.” at 1.85 seconds. The original sequence below starts at 3.35 seconds. Muting sound or setting effects to zero restores the original timing. Reduced motion keeps the short greeting. Skipping stops all scheduled sounds.

The [Counter Force glossary](https://www.tmdict.com/en/yo.counter-force) describes Alaya as humanity's collective impulse to survive. The requested menu spelling is Ayala. Its six streams, double halo and amber core are original geometry. Both models use the same 10,500 particle identities and transfer their projected positions to the lesson transition. Selection persists locally. Older settings and unrecognized model values default to Axiom. The setting changes the visual representation only.

[Listen to the recorded opening](activation.mp3)

![Ayala in the learner window](ayala.png)

Windows Electron verification used a temporary profile with `AXIOM_CAPTURE_SCORE=1` and `node tests/opening.mjs`. The captured mix peaked at 0.444. The test covered the original visual sequence, changing models, persistence after reload, reduced motion, mute, keyboard skip and switching back. Both 1418 × 844 and 800 × 720 were inspected. TypeScript, production build and all 169 automated tests passed. A separate windowed npm start run logged a GPU command buffer warning on close and exited with code zero.

## Build 18

The opening runs in the learner window. Studio keeps its direct workbench launch. The globe and environment use the active theme and their normal Three.js cameras. The floor light follows world distance, and each distant panel rises from below the grid with its own delay.

| Seconds | Picture | Sound |
| --- | --- | --- |
| 0–0.55 | Black | Low room tone |
| 0.55–1.94 | Particles spiral into the globe | Rising low note and glass harmonics |
| 1.94–2.47 | Globe flickers | Relay click and descending electrical tone |
| 2.47–3.55 | Grid lights toward the horizon | Bass impact and filtered air |
| 3.55–6.30 | Panels lift in waves | Five rising notes |
| 6.30–6.76 | Whole scene dims and recovers | Power dropout |
| 6.76–8.45 | Welcome to Axiom | Spoken greeting |
| 8.45–9.45 | Header and controls slide home | Three soft chimes |

![Welcome on the lit floor](opening-welcome.png)

The greeting was synthesized locally with Microsoft Zira Desktop and bundled as a WAV file. The other cues use Web Audio on the effects bus. No runtime speech service or AGY request is needed. Mute and the effects level apply to the voice too.

Escape or a pointer press ends the shot. Backtick skips straight to the console. Reduced motion uses a 2.15-second presentation without the flickers, particle assembly, panel ascent or UI travel.

## Verification

Run `npm run build` followed by `node tests/opening.mjs`. The Windows Electron test samples the black frame, ordered visual phases, light dips, UI travel, audio activity, persistent mute and keyboard skip. With `AXIOM_CAPTURE_SCORE=1`, an isolated test page also records its own master output under `test-results/opening/score.wav`.

The test captured a black frame with maximum RGB channel value zero, the full opening at 1418 × 844, and the muted reduced-motion version at 800 × 720. The recorded mix peaked at 0.449 on a normalized scale. Listening confirmed the relay effects, greeting and closing notes.

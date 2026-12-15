# Materials, motion and engineering notation · Build 13

## After the camera settles

The shared Three.js renderer updates surface lighting, the contact ring, plot highlights and authored tracers at a target of about 30 updates per second in settled views. The existing camera and teaching timeline still control orientation and geometry. The quiet light passing along a beam or across a plot is decorative. It carries no velocity, stress or time measurement. Reduced motion freezes the effects.

| Hydrostatic pressure before | Hydrostatic pressure after |
| --- | --- |
| ![Build 11 pressure](pressure-after.png) | ![Build 13 water](lesson-pressure.png) |

## Equations and controls

The coach can enclose inline equations in dollar signs in a reply or note. For example, `$v=\frac{Q}{A}$` displays a fraction. JSON strings require doubled backslashes. KaTeX and its fonts ship locally. Rendering runs with trust disabled and bounded expansion. Unsupported input stays readable as text. The model evaluator still uses the original expression grammar. Derivations use MathML with part names, subscripts and raised unit powers.

![Flow area and typeset coach explanation](lesson-outlet.png)

![Beam bending, controls and raised powers](lesson-beam.png)

![Shear and moment with graduated controls](lesson-diagrams.png)

## Verification

Windows Electron with an isolated local coach. The tests used recorded outputs and scripted scenes. No new live AGY call was made.

- TypeScript checks, the production build and 157 automated tests passed.
- The learner desktop light test samples the centre of opaque water twice after the camera settles, checks for change, then verifies pixel equality with the original reduced-motion frame. It also verifies a LaTeX label and identical saved scene data.
- The equations replay covers local fraction typesetting, numeric substitution, step changes, narrower pipe geometry, an 800-pixel window and literal fallback for malformed or disallowed commands.
- The diagram, field and composition replays exercise shear and moment, pressure, probes, field markers, reduced motion and overlap recovery. Captured question replays cover force addition, a weir, a pressure tank and beam bending at widths of 1280 and 800 pixels.

To repeat the new check after building, run `node tests/learner-desktop.mjs --light`. Use `--equations` for the interactive pipe example.

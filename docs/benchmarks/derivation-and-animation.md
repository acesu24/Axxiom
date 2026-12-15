# Build 13 · Arbitrary Default Physics Animation & Enhanced Step-Locked Derivations · 14 December 2026

Live verification of **Arbitrary Default Physics Animation** + all **5 Derivation Upgrades** on Windows Electron `45.7.0` + signed-in **AGY CLI `1.5.30`** (`WarmVisualSession`) using [tests/live-derivation-and-animation.mjs](../../tests/live-derivation-and-animation.mjs).

## Verified Capabilities
1. **Arbitrary Default Physics Animation (`build13-beam-bend.png`):**
   - Prompt: *"How does a beam bend under a downward load? Show it bending as the load increases."*
   - Result: **PASSED** (`45.4s`, `2` cues, `11` objects, **`[R] Replay`** button active). AGY constructed an arbitrary procedural `loft` beam with continuous `geometry.bend` bound to `Load P (kN)` (`0 → 40 kN`), auto-played the bending animation, and exposed the live `Load P (kN)` slider for interactive scrubbing.
2. **Enhanced Step-Locked Derivations (`build13-deriv-step1.png`, `build13-deriv-step2.png`):**
   - Prompt: *"Derive the hydrostatic force on a vertical rectangular dam wall step by step with units and a live water depth slider."*
   - Result: **PASSED** (`22.7s`, `5` steps, `hasWhy: true`, `hasUnits: true`, `stepped: true`). Each step renders:
     - Geometric/physical **Why** line below the title,
     - **Color-coded MathML symbols** linked to 3D objects (hovering a symbol glows that 3D part),
     - **Unit-cancellation trail** (`Units: kN/m³ · m → kPa`),
     - Optional **step-locked 3D `cue` transitions** via `LearnerStudy.jumpToCue`, and
     - Live **`Water Depth h (m)`** slider updating all derivation steps in `<200 ms`.

| Arbitrary Animated Beam Bending + Replay (`build13-beam-bend.png`) | Step 1 · Base Pressure + Color-Coded Terms + Units (`build13-deriv-step1.png`) |
| --- | --- |
| ![Arbitrary beam bending animation](build13-beam-bend.png) | ![Derivation step 1](build13-deriv-step1.png) |

| Step 2 · Average Pressure + Geometric Why (`build13-deriv-step2.png`) |
| --- |
| ![Derivation step 2](build13-deriv-step2.png) |

# Live analytical diagrams

13 December 2026 · Windows Electron · local scripted MCP coach · reduced motion

The coach can connect engineering diagrams and sampled functions to the same model that drives the geometry. Students can move a load or adjust a slider and then compare ordinates by hovering over a diagram. The example scenes use fixed vertical scales so changes in magnitude remain visible.

## Moving point load

![Beam, reactions, shear jump and moment at the shared cursor](diagram-probe.png)

In the [10 m beam example](beam-live.json), an 18 kN downward load at 4 m produces 10.8 kN and 7.2 kN upward reactions. At the load the shear changes from +10.8 to −7.2 kN. The moment is continuous at 43.2 kN·m. Moving the load to midspan and increasing it to 20 kN gives two 10 kN reactions and a 50 kN·m peak.

![Centred load at 800 by 720](diagram-small.png)

The model uses the existing ideal pin and roller beam solver. Loads are static and downward, distance runs from the left support, and positive moment is sagging. Self-weight is excluded unless explicitly applied. The arrow scale is 0.1 scene metres per kN in this example. The model checks vertical force balance and moments about the left support.

## Hydrostatic wall

![Hydrostatic pressure and cumulative thrust at 5 m](diagram-full.png)

The [water example](pressure-live.json) assumes a vertical wall 1 m wide, still water with unit weight 9.81 kN/m³ and zero gauge pressure at the surface. At 5 m the bottom pressure is 49.05 kPa. The accumulated thrust is 122.625 kN. The arrows represent pressure at sampled depths. The horizontal domain of the plots follows water depth.

## Bending stress

![Signed stress and opposing arrows across a rectangular section](diagram-stress.png)

The [stress example](stress-live.json) uses a homogeneous linear elastic rectangular section 0.30 m wide by 0.60 m deep. The horizontal centroidal axis has second moment of area 0.0054 m⁴. With y positive upward, σ = −My/I. At 72 kN·m the upper and lower fibres carry −4 and +4 MPa. Arrows point inward on the compression side and outward on the tension side. The test also reaches the ±6 MPa and ±1 MPa endpoints.

## Coach contract

- Create ordinary plot objects with distinct IDs, declared physical dimensions, axis limits, units and two initial in-range points. The model replaces those points on resolution. Use individual numeric bindings for moving axes. Do not bind generated point arrays directly.
- Use `model.beam` with named quantities for span and one to eight point or uniform loads. Span, positions and interval ends use m, forces use kN, and intensities use kN/m. Both plot domains must span zero to the beam length. Shear uses kN and moment uses kN·m. The solver publishes `beamLeft`, `beamRight`, `beamPeak` and `beamPeakX` for bindings, formulas, checks and coach observation. These names are reserved when beam analysis is active.
- Use `model.traces` for up to eight formula curves. Each needs a plot ID, a local variable distinct from model quantities, an arithmetic expression and 2–256 samples. The coach supplies the equations, axes and assumptions. An out-of-range sample rejects the edit. Bounds allow a small floating-point tolerance at the exact limit.
- The diagrams show sampled minima and maxima. Hover links visible diagrams with identical horizontal label, unit and limits. A cursor within five pixels of a jump snaps to it and shows both sides. Readings interpolate the displayed line segments and are approximate between samples. Very sharp peaks and singularities between samples can be missed. The cursor is transient and local to the renderer.
- Use the model checks and verify the geometry bindings independently. AXIOM does not infer physical laws from geometry or verify the physical validity of arbitrary formulas. These fixtures are educational examples.

## Evidence

Run `npm run check`, `npm test`, `npm run build` and `node tests/learner-desktop.mjs --diagrams`. All 102 automated tests passed, including a uniform load, interpolated moving load, signed stress, hydrostatic values, a sine curve, unit mismatches and invalid trace rejection. The desktop replay verified beam preview coverage, linked hover values, pointer and keyboard changes and follow-up scenes. Idle and active layouts were inspected at 1500 × 900 and 800 × 720. Live AGY was skipped. Vite retains its large chunk warning.

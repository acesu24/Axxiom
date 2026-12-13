# Studio calculation and operator walkthrough

A client can inspect the authored scene and its latest rendered view before choosing what to calculate. Read-only solver calls return explicit units, assumptions, and geometry the client can pass to `scene_apply`. The same versioned scene stores the results alongside the geometry.

## Transverse section properties

The operator builds two solids with the same label. The student selects the hollow one in Studio. The client reads the rendered selection ID from `scene_observe` and sends it with the current revision to `section_analyze`. Studio computes properties in the section's local XY plane and returns a note anchored at the centroid.

In the fixture, a 4 m × 3 m rectangle has a 1 m × 1 m opening centred at local X = 1 m and Y = 0. Subtracting the opening gives **11 m²** of material. The centroid moves to **−1/11 m** on X. The second moments about axes through that centroid are **8.916667 m⁴** about X and **14.82576 m⁴** about Y, rounded for the display. [Screenshot](studio-section-properties.png) · [Composite area reference](https://eng.libretexts.org/Bookshelves/Mechanical_Engineering/Engineering_Statics:_Open_and_Interactive_(Baker_and_Haynes)/10:_Moments_of_Inertia/10.04:_Moment_of_Inertia_of_Composite_Shapes)

The section tool accepts boxes, cylinders, tubes, and profiles with holes. It calculates the full plane section perpendicular to the extrusion. The current cut is a display choice. The optional `atZM` changes the note's local Z position.

## Simply supported beam

The fixture applies a **12 kN** point load at the centre of a **6 m** span and a **2 kN/m** uniform load along its full length. Equilibrium gives **12 kN** at each support. At the concentrated load the shear drops from **+6 kN** to **−6 kN**. The maximum sagging bending moment is **27 kN·m** at **3 m** from the left support.

The client uses the solver's reaction arrows and both returned plots directly. The beam model treats the supports as an ideal pin and roller at the ends. Load values are downward, displayed reactions are upward, and bending moment is positive in sagging. The model includes the specified loads. [Diagram screenshot](studio-beam-diagrams.png) · [Shear and moment reference](https://engineeringstatics.org/integration_method.html)

```json
{
  "beam": {
    "spanM": 6,
    "loads": [
      { "kind": "point", "xM": 3, "forceKN": 12 },
      { "kind": "uniform", "fromM": 0, "toM": 6, "loadKNPerM": 2 }
    ]
  }
}
```

## Verification

The check runs in Electron over the authenticated loopback MCP connection. It verifies selection, the computed numbers and plot data against analytical values, the rendered annotations, and persistence after closing the client and relaunching the app. Run `npm run build` and `npm run test:calculations`. [Restart screenshot](studio-calculations-restarted.png) · [Desktop test](../../tests/studio-calculations-desktop.mjs) · [Section fixtures](../../tests/engineering-section.test.ts) · [Beam fixtures](../../tests/engineering-beam.test.ts)

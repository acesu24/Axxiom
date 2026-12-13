# Surface fields and animated vectors

13 December 2026 · Windows Electron · local scripted MCP coach

## Movable beam section

![Deflected beam and enlarged midspan stress distribution](field-beam.png)

The [beam commands](field-beam.json) use an 8 m simply supported span with a 0.30 × 0.60 m rectangular section, a uniform downward load and constant flexural rigidity of 162,000 kN·m². This is a small-deflection linear elastic teaching model. The solver here is the authored closed form. The field renderer does not perform finite-element analysis.

The thin straight line marks the unloaded centreline. The vertical displacement is exaggerated 140 times. The numerical readout reports physical millimetres. Amber is compressive stress, cyan is tensile stress and the dark band is the neutral axis. Dragging the ring moves the selected station measured from midspan. The section on the right is displayed at four times its physical dimensions.

For uniform load q in kN/m and position s in metres from midspan, the bending moment is q(16 − s²)/2 kN·m. The second moment of area is 0.0054 m⁴. The diagram uses σ = −My/I with the conversion to MPa. At 18 kN/m the centre deflection is 5.93 mm and the edge stresses are ±8 MPa. At either support both vanish. The model uses vertical displacement alone for the displayed shape.

![Near the support with a 27 kN/m load at 800 by 720](field-small.png)

## Parallel plates

![Velocity field with direction arrows](field-channel.png)

The [channel commands](field-channel.json) illustrate the prescribed fully developed laminar profile between stationary parallel plates. With a 1.5 m half-gap and centre speed U, the axial velocity is U(1 − y²/1.5²). At U = 2 m/s the wall speed is zero and the cross-sectional mean is 1.33 m/s. The model assumes the regime and does not predict transition or solve for pressure loss.

![Hover readout at the sampled surface](field-probe.png)

The moving dots indicate direction along each arrow. Their cycle rate is for presentation. They do not compute particle trajectories. Reduced motion keeps the arrows and freezes the dots.

## Coach contract

An optional `geometry.field` on a generated triangulated object supplies a label, unit, arithmetic value expression, minimum and maximum. The expression reads local x, y and z after the recipe's bend and twist, before any added displacement. Names a through d refer to geometry.args, which can be bound to model quantities. A three-expression displacement gives local offsets in metres. An optional positive factor magnifies the displacement for display.

The scalar is sampled at vertices. Surface colouring, clipping and hover readings interpolate these samples. A marker on the colour scale identifies zero for signed fields. The legend stays fixed while the student adjusts inputs. Values outside the declared range reject the edit. Resolution depends on the mesh, and a coarse mesh can miss extrema between vertices. A section view is a separately authored surface sharing model inputs. Clipping a surface does not generate its interior.

The optional `scene_observe.fields` array reports the object ID, units, low and high vertex samples and displacement factor for each field before clipping. A `vectorField` can specify `pulseHz` between 0.05 and 4 for animated direction markers.

## Verification

Type checking, build and 106 automated tests passed. The focused tests check signed stress, unscaled deflection versus displayed coordinates, moving sections during timeline interpolation, scalar interpolation at cut boundaries, wall and centre velocities, malformed expressions and range failures. Vite still warns about the size of the renderer bundle.

Run `node tests/learner-desktop.mjs --fields` after building. The test drags the beam section, changes the load, switches to the channel, reads the surface tooltip and adjusts the speed. Electron captures of the opaque channel interior differed during animation and matched in reduced motion. Idle and active scenes were inspected at 1500 × 900 and 800 × 720. Live AGY was skipped.

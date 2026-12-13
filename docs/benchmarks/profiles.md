# Custom profiles and attached dimensions

AXIOM Scene Studio uses the same geometry and measurement commands for different section shapes. A custom profile stores one simple outline and a length. A dimension stores two endpoints and updates as their reference objects move.

## Author the scene

1. Add a **Profile** from the palette and select it. Enter one X,Y vertex per line in metres, tracing the outline around the perimeter. AXIOM closes the last edge. The outline accepts concave corners and either winding direction. Set the extrusion length and apply the profile.
2. Use the **Section cut** controls to expose an end face at a local Z offset. Choose which side of the plane to retain and use the view controls to frame the profile.
3. Add a **Dimension**. For each endpoint choose a point in world coordinates or select an object and enter its local coordinates. Apply the endpoints to see the straight-line distance in the inspector and viewport.
4. Move or rotate either referenced object to demonstrate the changing distance. To remove a referenced object, first reassign or remove its measurement. Commands can do both in one batch.

An object's local axes rotate with it. The measurement follows those axes and applies the same transform as the viewport. The value describes the distance between the selected points.

## Desktop walkthrough

The walkthrough uses a 12-vertex I-section and a separate reference object. The cut is at local Z = 0.35 m. One endpoint is attached to the top flange and the other to the reference object.

| Follow-up | Verified behavior |
| --- | --- |
| “Show the shape of the cut face and the gap to the reference.” | The cut exposes the authored I-shaped cap. The attached dimension reads 1.5 m. |
| “Shift the section 0.45 m closer and keep this view.” | The profile retains its ID and camera framing. The same dimension updates to 1.05 m. |
| “Now rotate the section 90 degrees.” | The flange endpoint rotates with the section. The viewport and inspector derive the new distance of about 2.35213 m from the same anchors. |

The test also checks that a crossing outline leaves the committed profile intact and that the profile and its anchored measurement restore after restart. The desktop walkthrough uses the Studio controls and no inference provider. Run it with `npm run test:studio` after building. [Cut and initial gap](studio-profile-clearance.png) · [Rotated section](studio-profile-rotated.png) · [Test source](../../tests/studio-desktop.mjs)

# Beam assembly walkthrough

The desktop walkthrough starts with a beam, two supports, an annotation and a distance to a fixed point. The coach marks the five objects and creates an assembly through the Studio controls. Grouping keeps every object in view. The coach can then use the group's transform fields or select a child in the object tree.

| Follow-up | Verified behavior |
| --- | --- |
| “Move the beam and both supports one metre to the right. Keep this view.” | Moving the group translates the beam and supports together. The note follows the left bearing, and its distance to the fixed point changes from 2 m to 3 m without moving the camera. |
| “Show me just the left bearing up close.” | Isolating and framing the selected bearing keeps its annotation and filters the other parts from the viewport. The object tree still shows the assembly. |
| “Show the rest of the beam again and make another copy.” | Clearing isolation restores the other objects’ visibility. The copy has fresh IDs and its annotation points to its own left bearing. Both assemblies restore on restart. |

Group members have positions and rotations relative to their parent. Grouping, moving between groups, and ungrouping preserve a member's world placement when membership changes. An object-local anchor follows its target through nested transforms. A world anchor stays at its stated coordinates.

The in-process MCP test builds an assembly, looks up a support from the inspected scene, and isolates it using the same commands as Studio. The Windows Electron walkthrough verifies the visible result through the authoring controls. The production build and all 17 Node tests passed. The original mock lesson also passed. [Moved assembly](studio-assembly-moved.png) · [Isolated bearing](studio-assembly-isolated.png) · [Desktop test](../../tests/studio-desktop.mjs)

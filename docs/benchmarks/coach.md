# Live Codex coach evaluation

Codex connected as an external MCP operator to the Windows Electron build. It discovered the same tools tested by the standalone client and inspected the blank scene. A simulated student started by asking why a retaining wall has a wide footing. Codex created the wall, translucent soil, and toe and heel labels, then confirmed Studio had drawn them at revision 1. [Initial scene](studio-retaining-wall-initial.png)

Once the first scene was drawn, a separate agent played the student and supplied this follow-up.

> Can you keep this same wall, swing the camera to a side view, and draw arrows showing how the soil pushes harder near the bottom? I want to see why that push tends to tip the wall about the toe.

Codex inspected the existing objects and changed to a profile view. The camera report confirmed the new view at revision 2. Codex then composed five leftward arrows with increasing lengths, a curved overturning arrow, and a mark at the toe. The original wall and soil retained their IDs and geometry. Codex read the new viewport report and used an Electron screenshot to check surfaces the report marked in frame. It moved a caption that overlapped the arrow legend and verified the settled camera and visible annotation at revision 4. [Revised scene](studio-retaining-wall-followup.png)

The arrows point from the soil into the wall. They get longer lower down to show the increase in lateral pressure in this schematic. The push acts above the toe and creates the counterclockwise overturning tendency shown by the curved arrow. The arrow lengths are illustrative. [FHWA lateral pressure example](https://www.fhwa.dot.gov/bridge/Lrfd/us_ds7.cfm) · [FHWA overturning analysis](https://highways.fhwa.dot.gov/sites/fhwa.dot.gov/files/FHWA-HRT-05-067.pdf#page=60)

This was a live evaluation through a Codex chat and the authenticated loopback connection. The shipped Studio includes that tool interface. A student-facing chat inside Studio and a live AGY evaluation remain future work. [Local MCP connection](observation.md)

# Vector graphics · Build 11

The same recorded lesson and camera show a 4 kN horizontal force, a 3 kN vertical force and their 5 kN resultant. The thinner shafts separate the three directions close to the origin. The tips still terminate at the corners of the construction.

| Before | After |
| --- | --- |
| ![Striped forces](vectors-before.png) | ![Tapered forces](vectors-after.png) |
| ![Pressure before](pressure-before.png) | ![Pressure after](pressure-after.png) |

## Shared rendering

The renderer reads the vector length and orientation from the scene. Short vectors get proportionally wider tips and shafts to keep them visible at a distance. A highlight moves toward the tip with the scene clock. Field arrows use a lightweight outline. Dimension ticks, diamond endpoints and smaller callout pins reduce clutter around measurements.

## Verification

The Windows Electron learner replay used recorded coach output for force addition, a weir, hydrostatic pressure and beam bending at 1280 and 800 pixels wide. Controls were checked at both ends where available. Field probing and automatic layout repair were exercised separately. The build, TypeScript checks and 157 automated tests passed, including a new geometry check for endpoints, overlap and normals.

The replays isolate renderer changes. They do not measure live coach accuracy. Very distant or overlapping vectors can still be hard to distinguish.

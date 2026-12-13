# Teaching timeline walkthrough

Scene Studio saves named cues from the current composition. Each cue stores object poses, cuts, visibility, camera, and isolation. The first cue starts at zero. Each later cue's duration is the time it takes to reach that cue from the previous one. Cues are saved with the scene and editable through the Studio controls or the same revision-checked command interface.

1. Capture a cue with the beam uncut and its attached dimension in view.
2. Move the beam assembly, create a section cut, adjust opacity, and change the camera. Capture the result as the next cue.
3. Play the two cues, pause, and resume at half speed. Scrub to a point between the two cues to inspect the partly revealed cut.
4. Compare the first and final cues side by side. Return to edit when ready to continue authoring.

The beam walkthrough verifies an attached dimension of 2 m at the first cue, 3 m at the midpoint, and 4 m at the final cue. The cut, pose, camera, and opacity change during the preview. The test checks that pausing holds the cursor, half speed advances at about half the wall-clock rate, and playback leaves the authored scene and revision intact. Both saved cues restore on restart. Capturing immediately after a wheel zoom saves the new camera with the cue.

The compositor interpolates poses, appearances, and compatible axial cuts. Additions, removals, changes of parent, and incompatible geometry or cut changes take effect at the destination cue. Preview and comparison stay local to Studio. [Midpoint of the cut](studio-timeline-midpoint.png) · [Before and after](studio-timeline-comparison.png) · [Desktop test](../../tests/studio-desktop.mjs)

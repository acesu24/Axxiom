# Scene Studio verification

Scene Studio was exercised on Windows in Electron 45.7.0 with Playwright 1.65.2. The walkthroughs started from an empty scene and used the inspector and the command console as the coach's authoring tools. No inference provider was used.

Type checking, the production build, all 11 Node tests, the studio walkthrough and the original desktop mock lesson passed. The studio walkthrough also checked its restricted desktop bridge and an 860 × 650 window.

| Student-style request | What was verified |
| --- | --- |
| Show a beam with a point load. Now cut it at x = 0.95 m and let me see the face closer. | Created a beam, supports, load arrow and label. Cut the same beam through the inspector. Hid an obstructing detail, added a note, moved the camera, then orbited the result. |
| Show the inside of a pipe. Now show me the wall thickness looking down the bore. | Created a tube, direction arrow and note. Removed the near half lengthwise, then changed the cut plane and framed the cross-section. The annular face and open bore are visible. |
| Undo the last change and bring it back. | Restored the previous cut plane, redid the edit, closed the app, and verified the committed scene on restart. |
| Submit a valid edit alongside an invalid cut. | The entire batch was rejected and the previously committed scene remained intact. |

[Beam overview](studio-beam-overview.png) · [Beam cutaway](studio-beam-cutaway.png) · [Pipe longitudinal cut](studio-pipe-longitudinal.png) · [Pipe cross-section](studio-pipe-cross-section.png) · [Narrow window](studio-pipe-narrow.png)

## Operate the studio

Add a primitive from the left panel and select it in the scene or object list. The inspector controls dimensions, position, rotation, color, visibility, and sections. The view toolbar frames the selected object. Drag to orbit and scroll to zoom. The scene records the view with the rest of the document.

Press backtick to open Commands. Paste one command or an array of commands. Commands can create objects, change their properties, replace their geometry, cut a solid, place a camera, and clear the scene. Each submitted batch can be undone as one edit during the current session. The current scene is stored under the app's local profile.

The desktop walkthrough can be reproduced after building the app with `npm run test:studio`. The Node suite checks the scene contract, stale edit rejection, rollback, restoration, and the same edit and history calls through in-process MCP.

[Later profiles and dimensions walkthrough](profiles.md)

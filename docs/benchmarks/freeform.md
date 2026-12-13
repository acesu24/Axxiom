# Freeform geometry and coach feedback

The learner and Studio accept two additional geometry kinds through the existing version 1 scene commands. Old scenes need no migration. Use an updated renderer to open new scenes containing these kinds. Author through MCP or the Studio command panel. The palette does not have a mesh editor.

## Sweep

Use local XYZ centres in metres and radii in metres. Each station needs a positive outer radius. Supply a smaller bore radius at every station for a hollow passage. Omit it everywhere for a solid.

    {"op":"add","object":{"id":"path","label":"Transition","finish":"steel","geometry":{
      "kind":"sweep","stations":[
        {"center":[-3,1,0],"radius":0.85,"bore":0.7},
        {"center":[0,0,0],"radius":0.6,"bore":0.45},
        {"center":[3,-1,0],"radius":0.41,"bore":0.26}
      ]}}}

    {"op":"cut","id":"path","cut":{"axis":"z","offset":0,"keep":"negative"}}

The path interpolates 2–17 stations with centripetal Catmull–Rom segments. A transported circular frame follows the tangent. Radii interpolate linearly in each segment parameter. Adjacent stations need 5 mm separation. The surface uses 32 sides and six spans per segment. Avoid tight turns, self-intersections and coincident stations during motion. Cuts approximate the section of the sampled wall. The constant-section calculator does not accept sweeps.

## Mesh

    {"op":"add","object":{"id":"panel","label":"Panel","geometry":{"kind":"mesh",
      "vertices":[[0,0,0],[1,0,0],[0,1,0],[1,1,0.5]],"faces":[[0,1,2],[1,3,2]]}}}

Use 3–512 local XYZ vertices and 1–1024 triangle faces. Indices start at zero. Use every vertex and wind adjacent faces consistently. Degenerate faces and missing references are rejected. Meshes support open triangle clipping through the cut command. They have no inferred cap, volume or manifold guarantee. See [parametric scenes](parameters.md) for generated surfaces and animated slices.

## Follow-ups

Inspect the scene and submit a geometry command against the original ID. For smooth cue interpolation preserve vertex order and triangle indices, or station count and bore presence. Move anchored labels explicitly when a local surface point changes. A stage has a 65,000-face construction budget for these shapes, conservatively counting hollow sweeps before clipping.

Read scene_observe after the target revision is drawn. Optional framing fields widthPx and heightPx estimate the on-screen extent of the world bounding box. A clipped flag warns about possible cropping. Bounds can overestimate the model, exclude HTML notes and are omitted for boxes crossing the camera plane. Check visibility separately.

## Evidence

Windows Electron with a local deterministic MCP client. Run npm.cmd run build and npm.cmd run test:learner. Inspect passage-whole.png, passage-cut.png and folded-roof.png under test-results/learner. The client uses observed width to select a closer camera for a small passage and verifies the final framing and saved geometry. No AGY or flow solver is involved.

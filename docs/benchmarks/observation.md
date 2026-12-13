# Live scene inspection

For targeted sightlines, visible pixel counts and automatic camera fitting see [visual inspection and camera correction](inspection.md).

An operator can read the Scene Studio document with `scene_inspect` or ask for a compact report with `scene_observe`. An observation includes stable IDs, labels, parent groups, local transforms, effective visibility, isolation, and the most recent committed edit. It distinguishes objects directly edited from objects that moved or changed visibility because of another edit.

The live section reports the selection and camera from the rendered viewport. **Visible** means a displayed annotation or an unobstructed sampled surface. **In frame** means the bounds intersect the camera view and visibility is unconfirmed. **Outside** means the bounds miss the view. **Hidden** means scene styling or isolation excludes the object. During timeline comparison, the report has two views. After a commit, the live section is empty until Studio reports a frame at the new revision. Selection and the latest edit report are session state.

## Run the local operator

Scene Studio launches with its operator connection off by default. To enable it, provide a random bearer token in `AXIOM_OPERATOR_TOKEN` and use `npm run start:operator`. The endpoint is `http://127.0.0.1:47831/mcp` unless you set `AXIOM_OPERATOR_PORT`. Connect a native MCP client using Streamable HTTP and the same token. The service accepts only authenticated, bounded JSON requests on loopback. [MCP TypeScript SDK v1](https://ts.sdk.modelcontextprotocol.io/server)

## Desktop verification

A local MCP client created two bearings with the same label and a reference outside the camera. The student selected the right bearing in Studio. The client read its ID from the rendered selection, rotated and isolated that bearing, and framed it. It waited for Studio to confirm the visible object and settled camera at the new revision. The other bearing remained in the authored scene. A stale edit was rejected. The test used no inference provider.

After building, run `npm run test:operator` to reproduce the walkthrough. [Inspection screenshot](studio-operator-observation.png) · [Test source](../../tests/studio-operator-desktop.mjs)

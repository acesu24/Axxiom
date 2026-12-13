# 0003 Edit an authoritative scene across turns

Scene Studio stores visual state independently of a tutor provider. Each object has a stable ID and a declared geometry kind. Edits are batches of declarative commands against an inspected revision. This lets later questions update the current scene and lets a failed or out-of-date edit preserve the last committed one.

The sandboxed desktop bridge exposes inspection, edits and history. The in-process MCP server uses the same scene session and validation. Three.js takes each committed scene and generates meshes, clipped surfaces, projected annotations and camera movement. Scene Studio starts without starting a provider process.

The first toolkit keeps geometry educational and bounded. Coordinates are in metres, rotations are in radians and cut planes are stated in the local object frame. Arrow lengths and other displayed dimensions mean what the coach assigns to them. Numerical engineering results belong to the separate calculation tools.

Custom extrusion profiles use one simple outline with optional voids. Each void is a disjoint loop strictly inside the outline. Local axis presets and normal vectors share the same clipping and capping operation across solids. Curves, plots, and vector fields are authored geometry and data with bounded inputs.

Measurements use world or object-local endpoint anchors. An anchored dimension remains live as its object moves, and an edit that would leave it pointing at a missing object is rejected as a batch. The geometric distance is computed separately from engineering analysis.

Group membership is a parent reference and each child keeps a local pose. Shared transform resolution supplies world-space matrices to the viewport and authoring tools. A duplicated assembly gets fresh IDs, and its copied guides are retargeted to copied members. Isolation is a persisted view choice. It filters visible objects and related guides without altering authored visibility flags.

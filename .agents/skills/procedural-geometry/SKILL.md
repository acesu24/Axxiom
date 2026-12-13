---
name: procedural-geometry
description: Build reusable engineering geometry, section shapes, axes, and spatial annotation anchors from AXIOM scene parameters.
---

Define a shared local coordinate frame and use it for geometry, dimensions, and label anchors. Construct the rectangle and its two parallel axes from validated inputs. Derive perpendicular separation in the same frame and preserve the physical units when applying a visual scale.

Check a square, an asymmetric rectangle, zero separation, and a translated axis. Project annotation anchors through the active camera and compare them against the visible endpoints. See the [architecture](../../../ARCHITECTURE.md).

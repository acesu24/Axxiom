# AXIOM Limitations

Honest boundaries of the current build as of **13 December 2026**.

## 1. Visual Perception & Provider Feedback
- **No multimodal screenshot loop yet:** AGY receives structured geometry, ray-sample, silhouette-pixel, and bounding-box diagnostics — it does not yet inspect rendered PNG screenshots directly.
- **Sparse occlusion & label limits:** Low-resolution ID masks exclude transparent surfaces, thin lines, and HTML labels; leader crossings and coincident arrows can still occur in crowded views.
- **No mid-animation screenshot checks:** `scene_verify` checks numerical constraints at sampled animation times, while private preview currently renders only the final frame.

## 2. Engineering Solvers & Physical Accuracy
- **Limited solver coverage:** Deterministic solvers cover prismatic XY cross-sections and ideal simply supported beams (static downward point and uniform loads). Indeterminate frames, deflection, buckling, 3D stress tensors, seepage/CFD, and general finite-element analysis are not built in.
- **Illustrative vs. physical models:** Authored expressions, procedural surfaces, and water-seam bindings illustrate relationships; valid arithmetic can still reflect wrong physical assumptions if not checked against declared constraints.

## 3. Geometry & Animation
- Prismatic solids use one extrusion axis and at most one cut plane per object; triangle meshes and procedural surfaces clip open without caps.
- CSG Booleans accept two local primitives (box, cylinder, sphere); general CAD/mesh import is not implemented.
- Timeline interpolation handles compatible geometry/parameters; structural topology changes step discretely at cue boundaries.

## 4. Provider Isolation, Latency & Scale
- **Live AGY latency:** Remote CLI startup and generation remain 23–62s for unseen questions depending on retries and provider load; persistent provider sessions are not yet available.
- **AGY boundary:** `start:live` uses the user's signed-in CLI profile; stream validation cannot enforce provider-side tool isolation, and the legacy `AgyRuntime` (`npm start`) still blocks on startup tool preflight.
- **Document/figure ingestion:** Image, PDF, and screenshot problem reconstruction (Phase 9) and voice input are not yet implemented.
- **Large-scale generalization:** The 200-question unseen CELE benchmark suite (Phase 12) has not yet been run.

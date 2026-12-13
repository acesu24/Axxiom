# Parametric scenes and generated geometry

A coach defines the mathematical relationships once. A student follow-up can then change a single input. AXIOM recomputes the quantities and writes them into the same scene objects. The engine has no built-in pipe, beam or soil template. The examples below are command batches that exercise the general tools.

## Try the outlet example without AGY

Run `npm.cmd ci` after updating dependencies, then `npm.cmd run build` and `npm.cmd run start:studio`. Open **Commands** and paste the contents of [continuity.json](continuity.json). Each example starts with `clear` and replaces the current workspace. Use a disposable profile or preserve your work before trying one.

In the right panel, change **D** from 1.2 to 0.6 and press **Update model**. The panel shows calculated area and speed. Undo and redo apply to the whole change. The same edit through MCP or Commands takes one command.

```json
{"op":"set","name":"D","value":0.6}
```

| At fixed Q = 0.4 m³/s | Initial | After the edit |
| --- | ---: | ---: |
| Outlet diameter | 1.2 m | 0.6 m |
| Outlet area | 1.130973 m² | 0.282743 m² |
| Mean outlet speed | 0.353678 m/s | 1.414711 m/s |
| Wall outer radius | 0.72 m | 0.42 m |
| Inlet diameter | 1.5 m | 1.5 m |

The inner wall and water share a radius. The arrow length represents 0.95 metres per m/s of mean speed. The attached note, diameter endpoints and speed-versus-discharge plot change with the same edit. Markers in the straight inlet and outlet move at the respective cross-sectional mean speeds and wrap within those segments. They stop under reduced motion. The transition between segments has no tracked trajectories.

This exercise assumes full, steady, incompressible flow at a specified discharge. The continuity relation gives a cross-sectional mean, with no velocity profile, pressure solution or transient simulation. The model does not predict how changing a real system would change its discharge.

## Coach command contract

A stage may contain one optional `model`. Submit the object definitions and model in the same batch, using `scene_apply` in operator mode or `coach_respond` in learner mode. The latter requires the pending turn ID. Both require the current base revision. For example, the following batch creates a small live circle model.

```json
[
  {"op":"clear"},
  {"op":"add","object":{"id":"circle","label":"Disk","geometry":{"kind":"cylinder","radius":1,"length":0.05}}},
  {"op":"add","object":{"id":"area","label":"Area","geometry":{"kind":"note","text":"Area","anchor":{"kind":"object","id":"circle","point":[0,0,0.025]}}}},
  {"op":"model","model":{
    "inputs":[{"name":"R","value":1,"min":0.1,"max":3,"unit":"m"}],
    "formulas":[{"name":"A","expression":"pi*R^2","unit":"m²"}],
    "bindings":[
      {"id":"circle","path":"geometry.radius","expression":"R"},
      {"id":"area","path":"geometry.text","expression":"A","digits":3,"prefix":"Area ","suffix":" m²"}
    ]
  }}
]
```

- Inputs and derived quantities have unique case-sensitive names. Specify a unit string, using an empty string for dimensionless inputs. Optional min and max constrain edits. The coach supplies compatible units and physically applicable equations. AXIOM does not infer dimensions or convert units.
- Up to 32 inputs, 64 formulas and 512 bindings fit in a model. Expressions are limited to 192 characters and 96 tokens. Names start with an ASCII letter. `pi` and `π` are constants.
- Arithmetic supports decimal and scientific notation, parentheses, unary signs, `+ - * / ^` and right-associative powers. Use explicit multiplication. Functions are `sqrt abs log exp floor ceil sin cos tan asin acos atan atan2 hypot min max`. Trigonometric arguments use radians. Logarithms use base e. The last four functions take two arguments.
- A bounded parser evaluates only this language. It does not run JavaScript, access properties or load files. Unknown names, cycles, division by zero, invalid domains and magnitudes over 10¹⁵ fail. Formula order is immaterial. Inputs themselves are limited to ±10¹².
- Bind an existing numeric leaf under `geometry`, `rotation`, `position`, `cut` or `opacity`. Separate path segments with dots and index arrays from zero. A note's `geometry.text` accepts optional prefix, suffix and 0–8 decimal places. Bound values take precedence over direct edits to those fields. Never target faces, array length or missing fields.
- Replace a model to change its equations. Use `{"op":"model","model":null}` to freeze its current geometry and remove dependencies. Removing a referenced object requires replacing or removing its bindings. Copies do not automatically inherit bindings.
- After a successful batch, `scene_inspect` returns the authored model and resolved geometry. `scene_observe` includes `quantities` with units. Wait for a matching drawn revision before interpreting framing. Invalid batches preserve the last saved revision.
- To animate a relationship, capture a starting cue, change the input and capture an arrival cue. With identical definitions the sampler interpolates input values linearly and recalculates nonlinear outputs. Bound fields override per-object tracks. Changing the dependency structure steps at arrival. An invalid intermediate sample holds the prior cue. Avoid singular ranges. Editing the current scene does not rewrite historical cues.

## Reusable examples

| Studio batch | Change | What to inspect |
| --- | --- | --- |
| [Circle](circle.json) | Radius R | Disk, area, circumference, sampled area curve |
| [Hydrostatics](hydrostatic.json) | Depth H | Linear distribution, resultant per metre of width and its height above the base for constant unit weight |
| [Beam](beam-span.json) | Span L | End supports, full-span uniform load, two reactions, shear diagram and sampled bending moment. Ideal simply supported beam, no other loads |
| [Survey](survey.json) | Elevation difference rise | Profile endpoint, grade in percent and straight-line slope distance between endpoints |
| [Soil](soil.json) | Coefficient K | Illustrative lateral pressure Kγz and its triangular resultant. Uniform dry soil, prescribed coefficient, no surcharge |
| [Generated shapes](procedural.json) | Input t from 0 to 1 or replay | Loft, revolution, Boolean difference, mathematical surface, particles, dynamic section and deformation |

## Generated geometry

Use `geometry.kind = "generated"` and a `recipe` with one of the following types. Geometry remains local to the object. Transforms and appearance use normal Studio commands.

| Type | Construction and limits |
| --- | --- |
| `loft` | 2–16 simple XY outlines on increasing local Z planes, 3–64 vertices each. Put corresponding starting corners first. Equal counts pair by index. Unequal counts split perimeter edges at all corner fractions, with up to 256 aligned vertices. Up to 16 longitudinal subdivisions per interval and 4,000 subdivided spans. End caps are triangulated. No interior holes |
| `revolve` | 2–48 radius/height points rotated about local Y through 3–64 angular segments. Nonnegative radius. A solid requires a simple closed region of at least three vertices. The last edge closes automatically. A surface leaves the profile open |
| `boolean` | Union, difference or intersection of two boxes, cylinders or spheres. Each has a local center and optional XYZ Euler rotation. Cylinder axis is Z. An empty result or more than 8,192 triangles is rejected. No arbitrary mesh operands or nested operations |
| `surface` | Three coordinate expressions sampled on a rectangular grid with 1–48 rows and columns. `u` and `v` range from 0 to 1. `i` is the row-major vertex index |
| `particles` | 1–4,096 samples with point size. `i` is the index, `u` is the normalized index, `v` is a deterministic fractional sequence. Optional `drift` wraps one local axis between `from` and `to` at a signed speed in m/s. Disable drift before cutting |

Pass up to four numbers in `geometry.args`, available as `a,b,c,d` in the coordinate expressions. Bind them to model quantities to change the generated shape. Optional `twist` rotates each XY section by its local Z times a rate in radians per metre. Optional `bend` then maps the local Z line onto an arc in XZ with the given signed curvature in inverse metres. Use enough subdivisions for smooth deformation. These transforms illustrate geometry and do not solve material stresses.

The local `cut` command clips generated triangles and indexed meshes. Animate its offset with a parameter or compatible cues. A clipped surface exposes edges without inferring a solid cap or sectional area. Native prismatic solids and circular sweeps retain their existing cap construction. Generated triangles or particle samples share the 65,000 construction budget with sweeps and meshes. Coordinates must remain within ±1,000 m. Extreme bending, degenerate surfaces or near-coincident Boolean faces may create artifacts.

## Verification

[Dependency tests](../../tests/parameters.test.ts) cover one-input propagation, recovery, nonlinear sampling and rejected edits. [Cross-subject tests](../../tests/subject-models.test.ts) compare the beam to the independent solver and check four other examples. [Construction tests](../../tests/procedural.test.ts) check volumes, coordinates, clipping, winding and particle travel. The [learner](../../tests/learner-desktop.mjs) and [Studio](../../tests/studio-desktop.mjs) walkthroughs use temporary Windows Electron profiles. These are deterministic tests, with no live AGY reasoning.

import assert from "node:assert/strict";
import test from "node:test";
import {
  studioCurvePoints, studioDrawingBounds, studioPlotPoints, studioVectorArrows,
} from "../src/shared/studio-drawing.js";
import { applyStudioCommands, blankStudio } from "../src/shared/studio-engine.js";
import { studioRequestSchema, type StudioGeometry } from "../src/shared/studio.js";

const curve: Extract<StudioGeometry, { kind: "curve" }> = {
  kind: "curve", samples: 11, points: [[0, 0, 0], [1, 1, 0], [2, 0, 0]],
};
const plot: Extract<StudioGeometry, { kind: "plot" }> = {
  kind: "plot", width: 4, height: 2,
  x: { label: "Distance", unit: "m", min: 1, max: 9 },
  y: { label: "Head", unit: "m", min: -2, max: 2 },
  points: [[1, -2], [3, 0], [9, 2]],
};
const field: Extract<StudioGeometry, { kind: "vectorField" }> = {
  kind: "vectorField", unit: "mm/s", scale: 0.25,
  samples: [{ position: [0, 0, 0], vector: [4, 0, 0] }, { position: [2, 0, 0], vector: [8, 0, 0] }],
};

test("curves interpolate controls, plots retain numeric ranges, and field lengths preserve magnitude ratios", () => {
  const path = studioCurvePoints(curve);
  assert.equal(path.length, 11);
  assert.deepEqual(path[0], curve.points[0]);
  assert.deepEqual(path[5], curve.points[1]);
  assert.deepEqual(path.at(-1), curve.points.at(-1));

  assert.deepEqual(studioPlotPoints(plot), [[0, 0, 0], [1, 1, 0], [4, 2, 0]]);
  assert.deepEqual(studioPlotPoints({ ...plot, width: 8 }), [[0, 0, 0], [2, 1, 0], [8, 2, 0]]);
  assert.deepEqual(studioVectorArrows(field).map(arrow => arrow.vector), [[1, 0, 0], [2, 0, 0]]);
  assert.deepEqual(studioDrawingBounds(field), { center: [2, 0, 0], radius: 2 });
});

test("invalid drawing data is rejected and framing uses local geometry under the object pose", () => {
  const scene = applyStudioCommands(blankStudio(), studioRequestSchema.parse({ baseRevision: 0, commands: [
    { op: "add", object: { id: "chart", label: "Head", position: [1, 2, 3], geometry: plot } },
    { op: "frame", id: "chart", view: "front" },
  ] }));
  assert.deepEqual(scene.camera.target, [3, 3, 3]);
  const cases: Array<{ geometry: StudioGeometry; message: RegExp }> = [
    { geometry: { ...curve, points: [curve.points[0], curve.points[0]] }, message: /controls must be distinct/ },
    { geometry: { ...plot, points: [[3, 1], [2, 0]] }, message: /X values must increase/ },
    { geometry: { ...plot, points: [[1, -3], [2, 0]] }, message: /within the declared axis ranges/ },
    { geometry: { ...field, scale: 1000 }, message: /arrow tips must stay within/ },
    { geometry: { ...field, samples: [field.samples[0], field.samples[0]] }, message: /positions must be distinct/ },
  ];
  for (const { geometry, message } of cases) {
    assert.throws(() => applyStudioCommands(scene, studioRequestSchema.parse({ baseRevision: scene.revision, commands: [
      { op: "title", title: "Uncommitted" },
      { op: "geometry", id: "chart", geometry },
    ] })), message);
    assert.equal(scene.title, "Untitled scene");
    assert.deepEqual(scene.objects[0].geometry, plot);
  }
});

test("a chart can opt into one vertical jump at a sample position", () => {
  const jumping: typeof plot = { ...plot, points: [[1, 2], [3, 2], [3, -2], [9, -2]] };
  const apply = (geometry: typeof plot) => applyStudioCommands(blankStudio(), studioRequestSchema.parse({
    baseRevision: 0, commands: [{ op: "add", object: { id: "plot", label: "Plot", geometry } }],
  }));
  assert.throws(() => apply(jumping), /X values must increase strictly/);
  assert.doesNotThrow(() => apply({ ...jumping, allowJumps: true }));
  assert.throws(() => apply({
    ...jumping, allowJumps: true, points: [[1, 2], [3, 2], [3, 0], [3, -2], [9, -2]],
  }), /single pair at each jump/);
});

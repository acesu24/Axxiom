import assert from "node:assert/strict";
import test from "node:test";
import { sectionProperties, sectionPropertiesSchema } from "../src/shared/engineering-section.js";
import type { StudioSolid } from "../src/shared/studio-solids.js";

type Point = [number, number];

function near(value: number, expected: number, tolerance = 1e-10) {
  assert.ok(Math.abs(value - expected) <= tolerance, `Expected ${expected} within ${tolerance}, got ${value}`);
}

function rectangle(width: number, height: number, cx = 0, cy = 0): Point[] {
  const left = cx - width / 2, right = cx + width / 2;
  const bottom = cy - height / 2, top = cy + height / 2;
  return [[left, bottom], [right, bottom], [right, top], [left, top]];
}

test("rectangular and circular solids yield centroidal area properties independent of extrusion length", () => {
  const box = sectionProperties({ kind: "box", size: [4, 2, 100] });
  near(box.areaM2, 8);
  assert.deepEqual(box.centroidM, [0, 0]);
  near(box.ixM4, 8 / 3);
  near(box.iyM4, 32 / 3);
  near(box.ixyM4, 0);
  assert.deepEqual(box, sectionProperties({ kind: "box", size: [4, 2, .005] }));

  const cylinder = sectionProperties({ kind: "cylinder", radius: 2, length: 3 });
  near(cylinder.areaM2, 4 * Math.PI);
  assert.deepEqual(cylinder.centroidM, [0, 0]);
  near(cylinder.ixM4, 4 * Math.PI);
  near(cylinder.iyM4, 4 * Math.PI);
  near(cylinder.ixyM4, 0);
  assert.equal(sectionPropertiesSchema.safeParse({ ...cylinder, extra: true }).success, false);
});

test("an annulus subtracts the bore and keeps equal positive principal second moments", () => {
  const tube = sectionProperties({ kind: "tube", outerRadius: 2, innerRadius: 1, length: 4 });
  near(tube.areaM2, 3 * Math.PI);
  assert.deepEqual(tube.centroidM, [0, 0]);
  near(tube.ixM4, 15 * Math.PI / 4);
  near(tube.iyM4, tube.ixM4);
  near(tube.ixyM4, 0);
  const thin = sectionProperties({ kind: "tube", outerRadius: 5, innerRadius: 5 - 1e-11, length: 2 });
  near(thin.ixM4 / thin.areaM2, 12.5);
});

test("a rectangular hollow section subtracts both centroidal moments with either winding", () => {
  const outline = rectangle(4, 6);
  const hole = rectangle(2, 2);
  for (const loops of [[outline, hole], [[...outline].reverse(), hole], [outline, [...hole].reverse()]]) {
    const result = sectionProperties({ kind: "profile", outline: loops[0], holes: [loops[1]], length: 10 });
    near(result.areaM2, 20);
    near(result.centroidM[0], 0);
    near(result.centroidM[1], 0);
    near(result.ixM4, 72 - 4 / 3);
    near(result.iyM4, 32 - 4 / 3);
    near(result.ixyM4, 0);
  }
});

test("an offset hole translates the centroid and contributes a signed product of inertia", () => {
  const shape: Extract<StudioSolid, { kind: "profile" }> = {
    kind: "profile", outline: rectangle(8, 6), holes: [rectangle(2, 1, 2, 1.5)], length: 4,
  };
  const result = sectionProperties(shape);
  const area = 48 - 2;
  const cx = -4 / area, cy = -3 / area;
  near(result.areaM2, area);
  near(result.centroidM[0], cx);
  near(result.centroidM[1], cy);
  near(result.ixM4, 144 - 1 / 6 - 2 * 1.5 ** 2 - area * cy ** 2);
  near(result.iyM4, 256 - 2 / 3 - 2 * 2 ** 2 - area * cx ** 2);
  near(result.ixyM4, -6 - area * cx * cy);

  const move = (loop: Point[]): Point[] => loop.map(([x, y]) => [x + 42, y - 40]);
  const translated = sectionProperties({ ...shape, outline: move(shape.outline), holes: shape.holes?.map(move) });
  near(translated.centroidM[0], result.centroidM[0] + 42);
  near(translated.centroidM[1], result.centroidM[1] - 40);
  near(translated.ixM4, result.ixM4);
  near(translated.iyM4, result.iyM4);
  near(translated.ixyM4, result.ixyM4);
});

test("a right triangle checks the axes, the sign convention and fourth-power scaling", () => {
  const outline: Point[] = [[0, 0], [3, 0], [0, 2]];
  const result = sectionProperties({ kind: "profile", outline, length: 1 });
  near(result.areaM2, 3);
  near(result.centroidM[0], 1);
  near(result.centroidM[1], 2 / 3);
  near(result.ixM4, 2 / 3);
  near(result.iyM4, 1.5);
  near(result.ixyM4, -.5);
  const scaled = sectionProperties({ kind: "profile", outline: outline.map(([x, y]) => [2 * x, 2 * y]), length: 1 });
  near(scaled.areaM2, result.areaM2 * 4);
  near(scaled.ixM4, result.ixM4 * 16);
  near(scaled.iyM4, result.iyM4 * 16);
  near(scaled.ixyM4, result.ixyM4 * 16);
});

test("millimetre-scale profiles preserve moments far from the coordinate origin", () => {
  const outline = rectangle(.001, .002, 49.9, -49.9);
  const result = sectionProperties({ kind: "profile", outline, length: .005 });
  near(result.areaM2, .001 * .002, 1e-16);
  near(result.centroidM[0], 49.9);
  near(result.centroidM[1], -49.9);
  near(result.ixM4, .001 * .002 ** 3 / 12, 1e-21);
  near(result.iyM4, .002 * .001 ** 3 / 12, 1e-21);
  near(result.ixyM4, 0, 1e-21);
});

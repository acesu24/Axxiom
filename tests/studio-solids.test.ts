import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "three";
import { solidTriangles, studioCutNormal, studioCutRange } from "../src/shared/studio-solids.js";
import type { StudioSolid } from "../src/shared/studio-solids.js";
import type { StudioCut } from "../src/shared/studio.js";

const cube: StudioSolid = { kind: "box", size: [2, 2, 2] };
const tube: StudioSolid = { kind: "tube", innerRadius: 1, outerRadius: 2, length: 4 };
const unitPolygonArea = 32 * Math.sin(Math.PI / 32);

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `Expected ${expected}, got ${actual}`);
}

function triangleSum(vertices: number[], measure: (a: Vector3, b: Vector3, c: Vector3) => number): number {
  let result = 0;
  for (let i = 0; i < vertices.length; i += 9) {
    result += measure(
      new Vector3().fromArray(vertices, i),
      new Vector3().fromArray(vertices, i + 3),
      new Vector3().fromArray(vertices, i + 6),
    );
  }
  return result;
}

function volume(vertices: number[]): number {
  return triangleSum(vertices, (a, b, c) => a.dot(b.cross(c)) / 6);
}

function expectCut(geometry: StudioSolid, cut: StudioCut, expectedVolume: number, expectedArea: number) {
  const { shell, section } = solidTriangles(geometry, cut);
  const normal = new Vector3(...studioCutNormal(cut));
  const sign = cut.keep === "positive" ? -1 : 1;
  near(volume(shell.concat(section)), expectedVolume);
  near(triangleSum(section, (a, b, c) => {
    near(a.dot(normal), cut.offset);
    near(b.dot(normal), cut.offset);
    near(c.dot(normal), cut.offset);
    return b.sub(a).cross(c.sub(a)).dot(normal) * sign / 2;
  }), expectedArea);
}

test("an oblique cut uses normal distance and closes each retained side with an outward cap", () => {
  expectCut(cube, { normal: [1, 1, 1], offset: 0, keep: "positive" }, 4, 3 * Math.sqrt(3));
  const side = 2 - Math.sqrt(2) / 2;
  const area = 2 * Math.sqrt(2) * side;
  const retained = side * side;
  expectCut(cube, { normal: [4, 4, 0], offset: .5, keep: "positive" }, retained, area);
  expectCut(cube, { normal: [4, 4, 0], offset: .5, keep: "negative" }, 8 - retained, area);
});

test("tube sections retain the bore with vertical, axial and tilted planes", () => {
  const annulus = unitPolygonArea * 3;
  expectCut(tube, { axis: "z", offset: .5, keep: "positive" }, annulus * 1.5, annulus);
  expectCut(tube, { axis: "x", offset: 0, keep: "positive" }, annulus * 2, 8);
  expectCut(tube, { normal: [1, 0, 2], offset: 0, keep: "negative" }, annulus * 2, annulus * Math.sqrt(1.25));
  expectCut(tube, { normal: [1, 0, 1e-7], offset: 0, keep: "positive" }, annulus * 2, 8 * Math.hypot(1, 1e-7));
});

test("profile caps respect holes, concavities and either winding", () => {
  const outline: [number, number][] = [[-2, -2], [2, -2], [2, 2], [1, 2], [1, 1], [-2, 1]];
  const hole: [number, number][] = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
  const shape: StudioSolid = { kind: "profile", outline, holes: [hole], length: 4 };
  const exported = solidTriangles(shape, null);
  near(volume(exported.shell), 48);
  expectCut(shape, { axis: "x", offset: 0, keep: "negative" }, 22, 8);
  expectCut({ ...shape, outline: [...outline].reverse(), holes: [[...hole].reverse()] },
    { normal: [1, 0, 2], offset: 0, keep: "positive" }, 24.75, 12 * Math.sqrt(1.25));
});

test("projection range uses the outward extent and tangent planes create no cap", () => {
  const cut: StudioCut = { normal: [1, 2, 0], offset: 0, keep: "positive" };
  const [low, high] = studioCutRange(tube, cut);
  near(low, -2);
  near(high, 2);
  assert.deepEqual(solidTriangles(tube, { ...cut, offset: high }), { shell: [], section: [] });
  const kept = solidTriangles(tube, { ...cut, offset: low });
  assert.deepEqual(kept.section, []);
  near(volume(kept.shell), unitPolygonArea * 12);
});

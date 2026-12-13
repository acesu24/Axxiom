import assert from "node:assert/strict";
import test from "node:test";
import { beamInputSchema, beamResultSchema, solveBeam, type BeamInput } from "../src/shared/engineering-beam.js";

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) <= 1e-11 * Math.max(1, Math.abs(expected)),
    `Expected ${actual} to be close to ${expected}`);
}

test("point load reactions, shear jumps and peak moment agree with closed forms", () => {
  const solution = solveBeam({ spanM: 8, loads: [{ kind: "point", xM: 2, forceKN: 12 }] });
  assert.deepEqual(solution.reactionsKN, { left: 9, right: 3 });
  assert.deepEqual(solution.shearKN, [[0, 0], [0, 9], [2, 9], [2, -3], [8, -3], [8, 0]]);
  assert.deepEqual(solution.momentKNm, [[0, 0], [2, 18], [8, 0]]);
  assert.deepEqual(solution.maximumMoment, { xM: 2, valueKNm: 18 });
  assert.deepEqual(beamResultSchema.parse(solution), solution);
});

test("full-span uniform load gives wL/2 reactions, linear shear and wL²/8 peak", () => {
  const span = 8;
  const intensity = 3;
  const solution = solveBeam({
    spanM: span, loads: [{ kind: "uniform", fromM: 0, toM: span, loadKNPerM: intensity }],
  });
  assert.deepEqual(solution.reactionsKN, { left: intensity * span / 2, right: intensity * span / 2 });
  assert.deepEqual(solution.shearKN, [[0, 0], [0, 12], [8, -12], [8, 0]]);
  assert.deepEqual(solution.maximumMoment, { xM: span / 2, valueKNm: intensity * span ** 2 / 8 });
  assert.ok(solution.momentKNm.length > 3);
  for (const [x, moment] of solution.momentKNm) close(moment, (intensity / 2) * x * (span - x));
});

test("mixed point and partial uniform loads include the exact interior shear root", () => {
  const solution = solveBeam({
    spanM: 10,
    loads: [{ kind: "point", xM: 2, forceKN: 6 }, { kind: "uniform", fromM: 3, toM: 7, loadKNPerM: 4 }],
  });
  close(solution.reactionsKN.left, 12.8);
  close(solution.reactionsKN.right, 9.2);
  close(solution.maximumMoment.xM, 4.7);
  close(solution.maximumMoment.valueKNm, 38.18);
  assert.ok(solution.momentKNm.some(([x, value]) =>
    x === solution.maximumMoment.xM && value === solution.maximumMoment.valueKNm));
  assert.deepEqual(solution.shearKN.map(([x]) => x), [0, 0, 2, 2, 3, 7, 10, 10]);
  assert.deepEqual(solution.momentKNm.at(-1), [10, 0]);
  for (let index = 1; index < solution.momentKNm.length; index++) {
    assert.ok(solution.momentKNm[index][0] > solution.momentKNm[index - 1][0]);
  }
});

test("overlapping uniform loads combine slopes without creating shear jumps", () => {
  const solution = solveBeam({
    spanM: 10,
    loads: [
      { kind: "uniform", fromM: 0, toM: 6, loadKNPerM: 5 },
      { kind: "uniform", fromM: 4, toM: 10, loadKNPerM: 2 },
    ],
  });
  close(solution.reactionsKN.left, 24.6);
  close(solution.reactionsKN.right, 17.4);
  close(solution.maximumMoment.xM, 4 + 4.6 / 7);
  close(solution.maximumMoment.valueKNm, 58.4 + 4.6 ** 2 / 14);
  assert.deepEqual(solution.shearKN.map(([x]) => x), [0, 0, 4, 6, 10, 10]);
});

test("coincident loads combine, and support loads affect reactions without affecting the interior", () => {
  const supportLoads: BeamInput["loads"] = [{ kind: "point", xM: 0, forceKN: 10 }, { kind: "point", xM: 8, forceKN: 7 }];
  const endOnly = solveBeam({ spanM: 8, loads: supportLoads });
  assert.deepEqual(endOnly.reactionsKN, { left: 10, right: 7 });
  assert.deepEqual(endOnly.shearKN, [[0, 0], [8, 0]]);
  assert.deepEqual(endOnly.momentKNm, [[0, 0], [8, 0]]);
  assert.deepEqual(endOnly.maximumMoment, { xM: 0, valueKNm: 0 });

  const combined = solveBeam({
    spanM: 8,
    loads: [...supportLoads, { kind: "point", xM: 4, forceKN: 3 }, { kind: "point", xM: 4, forceKN: 5 }],
  });
  assert.deepEqual(combined.reactionsKN, { left: 14, right: 11 });
  assert.deepEqual(combined.shearKN, [[0, 0], [0, 4], [4, 4], [4, -4], [8, -4], [8, 0]]);
  assert.deepEqual(combined.maximumMoment, { xM: 4, valueKNm: 16 });
});

test("beam contracts reject invalid span, load positions, actions, and magnitudes", () => {
  const point = { kind: "point", xM: 5, forceKN: 4 } as const;
  const uniform = { kind: "uniform", fromM: 2, toM: 8, loadKNPerM: 3 } as const;
  for (const input of [
    { spanM: 0, loads: [point] },
    { spanM: 101, loads: [point] },
    { spanM: 10, loads: [] },
    { spanM: 10, loads: Array(9).fill(point) },
    { spanM: 10, loads: [{ ...point, xM: 11 }] },
    { spanM: 10, loads: [{ ...point, xM: -1 }] },
    { spanM: 10, loads: [{ ...point, forceKN: 0 }] },
    { spanM: 10, loads: [{ ...point, forceKN: Infinity }] },
    { spanM: 10, loads: [{ ...point, forceKN: 100001 }] },
    { spanM: 10, loads: [{ ...point, moment: 3 }] },
    { spanM: 10, loads: [{ ...uniform, toM: 11 }] },
    { spanM: 10, loads: [{ ...uniform, toM: 2 }] },
    { spanM: 10, loads: [{ ...uniform, fromM: 9 }] },
    { spanM: 10, loads: [{ ...uniform, loadKNPerM: -3 }] },
  ]) {
    assert.equal(beamInputSchema.safeParse(input).success, false);
  }
});

test("the maximum load count keeps the two diagrams within their result bounds", () => {
  const solution = solveBeam({
    spanM: 100,
    loads: Array.from({ length: 8 }, (_, index) => ({
      kind: "uniform", fromM: index + 1, toM: index + 50, loadKNPerM: 100000,
    })),
  });
  assert.ok(solution.shearKN.length <= 256 && solution.momentKNm.length <= 256);
  assert.ok(beamResultSchema.safeParse(solution).success);
});

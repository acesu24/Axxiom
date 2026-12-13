import assert from "node:assert/strict";
import test from "node:test";
import { sceneSpecSchema } from "../src/shared/contracts.js";
import { rectangleInertia } from "../src/shared/engineering.js";
import { validateAgyInit } from "../src/runtime/agy.js";
import { connectLessonTools } from "../src/runtime/tools.js";

const section = { widthM: 0.6, heightM: 0.4, distanceM: 0.2 };
const spec = { schemaVersion: 1, section, axis: "x", focus: "comparison", camera: "front", show: ["centroid", "offset", "distance", "equation"] } as const;
const approx = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-12);

test("rectangle shifted to its base agrees with independent base-axis expression", () => {
  const value = rectangleInertia(section, "x");
  approx(value.areaM2, 0.24);
  approx(value.centroidalM4, 0.0032);
  approx(value.transferM4, 0.0096);
  approx(value.totalM4, 0.6 * 0.4 ** 3 / 3);
});

test("x/y axes select the dimension perpendicular to the axis, and displacement is signed only in geometry", () => {
  const y = rectangleInertia(section, "y");
  approx(y.centroidalM4, 0.0072);
  assert.deepEqual(rectangleInertia({ ...section, distanceM: -0.2 }, "y"), y);
  const zero = rectangleInertia({ ...section, distanceM: 0 }, "y");
  assert.equal(zero.transferM4, 0);
  assert.equal(zero.totalM4, zero.centroidalM4);
  approx(rectangleInertia({ ...section, distanceM: 0.4 }, "y").transferM4, 4 * y.transferM4);
});

test("validation rejects unknown scene properties and invalid engineering values", () => {
  assert.equal(sceneSpecSchema.safeParse({ ...spec, script: "alert(1)" }).success, false);
  assert.equal(sceneSpecSchema.safeParse({ ...spec, camera: "arbitrary" }).success, false);
  assert.equal(sceneSpecSchema.safeParse({ ...spec, schemaVersion: 2 }).success, false);
  assert.throws(() => rectangleInertia({ ...section, widthM: -1 }, "x"));
  assert.throws(() => rectangleInertia({ ...section, distanceM: Infinity }, "x"));
});

test("compose uses MCP transport and computes facts from validated input", async () => {
  const tools = await connectLessonTools();
  try {
    const result = await tools.compose(sceneSpecSchema.parse(spec), 3);
    assert.equal(result.revision, 3);
    approx(result.result.totalM4, 0.0128);
    await assert.rejects(tools.compose({ ...result, section: { ...section, heightM: 0 } }, 4));
  } finally {
    await tools.close();
  }
});

test("AGY input is gated on capability report, tutor identity, and isolated workspace", () => {
  const cwd = process.cwd();
  const init = { cwd, permission_mode: "request-review", agent: "axiom-tutor", tools: [] };
  assert.doesNotThrow(() => validateAgyInit(init, cwd));
  assert.throws(() => validateAgyInit({ ...init, tools: ["run_command"] }, cwd), /No student message was sent/);
  assert.throws(() => validateAgyInit({ ...init, tools: ["manage_task"] }, cwd), /No student message was sent/);
  assert.throws(() => validateAgyInit({ ...init, agent: "default" }, cwd), /isolated AXIOM/);
  assert.throws(() => validateAgyInit(init, cwd + "-other"), /isolated AXIOM/);
});

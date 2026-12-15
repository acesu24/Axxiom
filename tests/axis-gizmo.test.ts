import assert from "node:assert/strict";
import test from "node:test";
import { axisSnapDirection, projectAxes } from "../src/renderer/axis-math.js";
import { DEFAULT_SETTINGS } from "../src/renderer/themes.js";

test("projectAxes maps +X right, +Z up, and +Y toward viewer from a front camera", () => {
  const projected = projectAxes({ eye: [0, 0, 10], target: [0, 0, 0] });
  const byKey = new Map(projected.map(a => [a.key, a]));
  assert.ok(Math.abs(byKey.get("x")!.sx - 1) < 1e-6);
  assert.ok(Math.abs(byKey.get("x")!.sy) < 1e-6);
  assert.ok(Math.abs(byKey.get("z")!.sx) < 1e-6);
  assert.ok(Math.abs(byKey.get("z")!.sy + 1) < 1e-6); // SVG +Y is downward, so vertical +Z is -1
  assert.ok(Math.abs(byKey.get("y")!.depth - 1) < 1e-6);
  // Sorted back-to-front: -y first, +y last
  assert.equal(projected[0].key, "-y");
  assert.equal(projected.at(-1)!.key, "y");
});

test("projectAxes handles top-down camera without NaN and showAxes defaults true", () => {
  const top = projectAxes({ eye: [0, 10, 0], target: [0, 0, 0] });
  for (const axis of top) {
    assert.ok(Number.isFinite(axis.sx) && Number.isFinite(axis.sy) && Number.isFinite(axis.depth));
  }
  assert.equal(DEFAULT_SETTINGS.showAxes, true);
  assert.equal(axisSnapDirection("x")[0], 1);
  assert.equal(axisSnapDirection("z")[1], 1);
  assert.equal(axisSnapDirection("y")[2], 1);
});

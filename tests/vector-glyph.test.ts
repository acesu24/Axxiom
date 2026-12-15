import assert from "node:assert/strict";
import test from "node:test";
import { vectorGlyph } from "../src/renderer/vector-glyph.js";

test("vector glyph preserves both endpoints and joins the shaft inside the swept tip", () => {
  for (const length of [0.01, 0.5, 2, 4, 100]) {
    const { shaft, tip, neck } = vectorGlyph(length);
    shaft.translate(0, neck / 2, 0);
    tip.translate(0, length, 0);
    shaft.computeBoundingBox();
    tip.computeBoundingBox();
    assert.ok(Math.abs(shaft.boundingBox!.min.y) < length * 1e-6);
    assert.ok(Math.abs(tip.boundingBox!.max.y - length) < length * 1e-6);
    assert.ok(tip.boundingBox!.min.y < shaft.boundingBox!.max.y);
    assert.ok(shaft.boundingBox!.max.y < length);
    const normals = tip.getAttribute("normal");
    for (let i = 0; i < normals.count; i++) {
      assert.ok(Math.abs(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) - 1) < 1e-5);
    }
    shaft.dispose();
    tip.dispose();
  }
});

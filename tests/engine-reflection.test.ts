import assert from "node:assert/strict";
import test from "node:test";
import { EngineReflectionRegistry } from "../src/runtime/engine-reflection.js";
import { applyStudioCommands, blankStudio } from "../src/shared/studio-engine.js";
import { studioRequestSchema } from "../src/shared/studio.js";

test("EngineReflectionRegistry provides tiered discovery, signatures, detail, and extensible registration", () => {
  const reg = new EngineReflectionRegistry();
  const disc = reg.reflect({ tier: "discovery" }, blankStudio(), ["base"]);
  assert.equal(disc.tier, "discovery");
  assert.equal(disc.version, "2.0.0");
  assert.ok(disc.domains.geometry.count >= 15);
  assert.ok(disc.domains.procedural.count >= 5);
  assert.deepEqual(disc.active.snapshots, ["base"]);

  const sigs = reg.reflect({ tier: "signatures", domain: "solvers" }, blankStudio());
  assert.equal(sigs.tier, "signatures");
  assert.ok(sigs.capabilities.some(c => c.name === "ax.solveBeam"));

  const detail = reg.reflect({ tier: "detail", names: ["cyl", "ax.surface"] }, blankStudio());
  assert.equal(detail.tier, "detail");
  assert.equal(detail.capabilities.length, 2);

  // Extensible registration invalidates cached digest cleanly
  const before = reg.compactCoreInterface();
  reg.register({
    name: "ax.helix",
    domain: "procedural",
    signature: "ax.helix(id, r, pitch, turns)",
    summary: "Custom helical spring generator",
  });
  const after = reg.compactCoreInterface();
  assert.notEqual(before, after);
  assert.ok(after.includes("ax.helix"));
});

test("EngineReflectionRegistry scene_query introspects live objects and world bounds selectively", () => {
  const scene = applyStudioCommands(blankStudio(), studioRequestSchema.parse({
    baseRevision: 0,
    commands: [
      { op: "add", object: { id: "beam", label: "Beam", position: [0, 1, 0], finish: "steel", geometry: { kind: "box", size: [6, 0.4, 0.3] } } },
      { op: "add", object: { id: "load", label: "P", position: [0, 2.5, 0], geometry: { kind: "arrow", vector: [0, -1.2, 0] } } },
    ],
  }));
  const reg = new EngineReflectionRegistry();
  const res = reg.reflect({ tier: "scene_query", query: { kind: "box", includeBounds: true } }, scene);
  assert.equal(res.tier, "scene_query");
  assert.equal(res.objects.length, 1);
  assert.equal(res.objects[0].id, "beam");
  assert.equal(res.objects[0].finish, "steel");
  assert.ok(res.objects[0].bounds);
  assert.deepEqual(res.objects[0].bounds.size, [6, 0.4, 0.3]);
});

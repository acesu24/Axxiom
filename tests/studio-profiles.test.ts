import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Euler, Vector3 } from "three";
import { StudioSession } from "../src/runtime/studio-session.js";
import { resolveDimension } from "../src/shared/studio-measurements.js";
import type { StudioCommand, StudioGeometry, Vec3 } from "../src/shared/studio.js";

const outline: [number, number][] = [[0, 0], [2, 0], [2, 0.4], [0.4, 0.4], [0.4, 1.5], [0, 1.5]];
const section: Extract<StudioGeometry, { kind: "profile" }> = { kind: "profile", outline, length: 4 };
const addProfile: StudioCommand = { op: "add", object: { id: "section", label: "Angle", geometry: section } };

async function withStudio(run: (studio: StudioSession, file: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "axiom-profile-test-"));
  const file = join(dir, "scene.json");
  const studio = new StudioSession(file);
  try {
    await run(studio, file);
  } finally {
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
}

test("profiles accept either winding, preserve a concavity through cuts, and reject invalid outlines atomically", async () => {
  await withStudio(async (studio, file) => {
    const initial = await studio.apply({ baseRevision: 0, commands: [
      addProfile,
      { op: "frame", id: "section", view: "front" },
      { op: "cut", id: "section", cut: { axis: "z", offset: 0.25, keep: "negative" } },
    ] });
    assert.equal(initial.ok, true);
    assert.deepEqual(initial.scene.camera.target, [1, 0.75, 0]);
    assert.deepEqual(initial.scene.objects[0].geometry, section);
    const reversed = await studio.apply({ baseRevision: 1, commands: [
      { op: "geometry", id: "section", geometry: { ...section, outline: [...outline].reverse() } },
    ] });
    assert.equal(reversed.ok, true);
    const invalid = [
      [[0, 0], [1, 1], [0, 1], [1, 0]],
      [[0, 0], [1, 0], [1, 1], [0, 0]],
      [[0, 0], [1, 0], [0.5, 0], [0.5, 1]],
      [[0, 0], [1, 0], [2, 0]],
    ];
    for (const vertices of invalid) {
      const failed = await studio.apply({ baseRevision: 2, commands: [
        { op: "title", title: "Uncommitted" },
        { op: "geometry", id: "section", geometry: { ...section, outline: vertices } },
      ] });
      assert.equal(failed.ok, false);
      assert.deepEqual(failed.scene, reversed.scene);
    }
    const sideways = await studio.apply({ baseRevision: 2, commands: [
      { op: "cut", id: "section", cut: { axis: "x", offset: 0.5, keep: "positive" } },
    ] });
    assert.equal(sideways.ok, true);
    const missing = await studio.apply({ baseRevision: 3, commands: [
      { op: "cut", id: "section", cut: { normal: [1, 0, 0], offset: -0.5, keep: "positive" } },
    ] });
    assert.equal(missing.ok, false);
    assert.match(missing.ok ? "" : missing.message, /pass through the solid/);
    const reopened = new StudioSession(file);
    await reopened.restore();
    assert.deepEqual(reopened.snapshot(), sideways.scene);
  });
});

test("a profile keeps independent voids and rejects invalid ones without committing other edits", async () => {
  await withStudio(async (studio, file) => {
    const rectangle: [number, number][] = [[0, 0], [6, 0], [6, 4], [0, 4]];
    const hole: [number, number][] = [[1, 1], [1, 3], [3, 3], [3, 1]];
    const other: [number, number][] = [[4, 1], [5, 1], [5, 2], [4, 2]];
    const geometry = { kind: "profile" as const, outline: rectangle, length: 4, holes: [hole, other] };
    const good = await studio.apply({ baseRevision: 0, commands: [
      { op: "add", object: { id: "cell", label: "Two cells", geometry } },
      { op: "cut", id: "cell", cut: { normal: [1, 0, 2], offset: 1.5, keep: "negative" } },
    ] });
    assert.equal(good.ok, true);
    assert.deepEqual(good.scene.objects[0].geometry, geometry);
    const invalidVoids: [number, number][][] = [
      [[0, 1], [0, 2], [0.5, 2]],
      [[2, 2], [2, 3.5], [4, 3.5], [4, 2]],
      [[1.2, 1.2], [1.2, 2], [2, 2]],
      [[6.1, 1], [6.1, 2], [7, 1]],
    ];
    for (const bad of invalidVoids) {
      const failed = await studio.apply({ baseRevision: 1, commands: [
        { op: "title", title: "Uncommitted" },
        { op: "geometry", id: "cell", geometry: { ...geometry, holes: [hole, bad] } },
      ] });
      assert.equal(failed.ok, false);
      assert.deepEqual(failed.scene, good.scene);
    }
    const invalidNormal = await studio.apply({ baseRevision: 1, commands: [
      { op: "cut", id: "cell", cut: { normal: [0, 0, 0], offset: 0, keep: "positive" } },
    ] });
    assert.equal(invalidNormal.ok, false);
    const reopened = new StudioSession(file);
    await reopened.restore();
    assert.deepEqual(reopened.snapshot(), good.scene);
  });
});

test("measurements use world and local anchors, track rotation, and preserve their references across history and restart", async () => {
  await withStudio(async (studio, file) => {
    const diagram: Extract<StudioGeometry, { kind: "dimension" }> = {
      kind: "dimension",
      from: { kind: "object", id: "section", point: [1, 0, 0] },
      to: { kind: "world", point: [4, 4, 0] },
    };
    const made = await studio.apply({ baseRevision: 0, commands: [
      addProfile, { op: "add", object: { id: "length", label: "Gap", geometry: diagram } },
    ] });
    assert.equal(made.ok, true);
    assert.equal(resolveDimension(made.scene, diagram).distanceM, 5);
    const position: Vec3 = [1.2, -0.3, 0.4];
    const rotation: Vec3 = [0.25, -0.4, 0.87];
    const moved = await studio.apply({ baseRevision: 1, commands: [
      { op: "transform", id: "section", position, rotation },
      { op: "frame", id: "length", view: "iso" },
    ] });
    assert.equal(moved.ok, true);
    const native = new Vector3(...diagram.from.point).applyEuler(new Euler(...rotation, "XYZ")).add(new Vector3(...position));
    const result = resolveDimension(moved.scene, diagram);
    assert.ok(native.distanceTo(new Vector3(...result.from)) < 1e-12);
    assert.ok(Math.abs(result.distanceM - native.distanceTo(new Vector3(...diagram.to.point))) < 1e-12);
    assert.deepEqual(moved.scene.camera.target, result.from.map((item, index) => (item + result.to[index]) / 2));

    const invalid = await studio.apply({ baseRevision: 2, commands: [{ op: "remove", id: "section" }] });
    assert.equal(invalid.ok, false);
    assert.deepEqual(invalid.scene, moved.scene);
    const cycle = await studio.apply({ baseRevision: 2, commands: [{
      op: "geometry", id: "length",
      geometry: { ...diagram, from: { kind: "object", id: "length", point: [0, 0, 0] } },
    }] });
    assert.equal(cycle.ok, false);
    const wrongTransform = await studio.apply({ baseRevision: 2, commands: [
      { op: "transform", id: "length", position: [1, 0, 0] },
    ] });
    assert.equal(wrongTransform.ok, false);

    const undo = await studio.history({ baseRevision: 2, direction: "undo" });
    assert.equal(resolveDimension(undo.scene, diagram).distanceM, 5);
    const redo = await studio.history({ baseRevision: 3, direction: "redo" });
    const reopened = new StudioSession(file);
    await reopened.restore();
    assert.deepEqual(reopened.snapshot(), redo.scene);
    assert.deepEqual(resolveDimension(reopened.snapshot(), diagram), result);
    const removed = await studio.apply({ baseRevision: 4, commands: [
      { op: "remove", id: "section" }, { op: "remove", id: "length" },
    ] });
    assert.equal(removed.ok, true);
    assert.deepEqual(removed.scene.objects, []);
  });
});

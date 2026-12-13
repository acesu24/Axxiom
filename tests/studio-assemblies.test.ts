import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { createStudioServer, studioToolReceiptSchema } from "../src/runtime/studio-tools.js";
import { createStudioGraph } from "../src/shared/studio-graph.js";
import { resolveDimension } from "../src/shared/studio-measurements.js";
import { studioSceneSchema, type StudioCommand, type StudioGeometry, type Vec3 } from "../src/shared/studio.js";

const leftPoint = { kind: "object", id: "left", point: [0, 0.2, 0] } as const;
const distance: Extract<StudioGeometry, { kind: "dimension" }> = {
  kind: "dimension", from: { ...leftPoint, point: [...leftPoint.point] }, to: { kind: "world", point: [-6, 0, 0] },
};
const note: Extract<StudioGeometry, { kind: "note" }> = {
  kind: "note", text: "Bearing", anchor: { ...leftPoint, point: [...leftPoint.point] },
};

const buildBeam: StudioCommand[] = [
  { op: "add", object: { id: "beam", label: "Beam", geometry: { kind: "box", size: [6, 0.5, 0.4] } } },
  { op: "add", object: { id: "left", label: "Left support", position: [-2.4, -0.5, 0], geometry: { kind: "box", size: [0.6, 0.5, 0.6] } } },
  { op: "add", object: { id: "right", label: "Right support", position: [2.4, -0.5, 0], geometry: { kind: "box", size: [0.6, 0.5, 0.6] } } },
  { op: "add", object: { id: "gap", label: "Reference distance", geometry: distance } },
  { op: "add", object: { id: "bearing", label: "Bearing", geometry: note } },
];
const group: StudioCommand = {
  op: "group", id: "assembly", label: "Beam assembly", memberIds: ["beam", "left", "right", "gap", "bearing"],
};

function near(a: readonly number[], b: readonly number[]) {
  assert.equal(a.length, b.length);
  a.forEach((value, index) => assert.ok(Math.abs(value - b[index]) < 1e-10, `${value} != ${b[index]} at ${index}`));
}

async function fixture(run: (studio: StudioSession, file: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "axiom-assembly-"));
  const file = join(directory, "scene.json");
  const studio = new StudioSession(file);
  try {
    await run(studio, file);
  } finally {
    await studio.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("grouping retains world poses, then moving the group updates its annotation and dimension", async () => {
  await fixture(async (studio, file) => {
    const built = await studio.apply({ baseRevision: 0, commands: buildBeam });
    assert.equal(built.ok, true);
    const grouped = await studio.apply({ baseRevision: 1, commands: [group] });
    assert.equal(grouped.ok, true);
    const graph = createStudioGraph(grouped.scene);
    near(graph.point("left", [0, 0, 0]), [-2.4, -0.5, 0]);
    assert.equal(graph.depth("left"), 1);
    assert.equal(graph.inBranch("bearing", "assembly"), true);

    const groupedPosition = grouped.scene.objects.find(item => item.id === "assembly")!.position;
    const position: Vec3 = [groupedPosition[0] + 1, groupedPosition[1], groupedPosition[2]];
    const moved = await studio.apply({ baseRevision: 2, commands: [{ op: "transform", id: "assembly", position }] });
    assert.equal(moved.ok, true);
    near(createStudioGraph(moved.scene).point("beam", [0, 0, 0]), [1, 0, 0]);
    near(createStudioGraph(moved.scene).point("right", [0, 0, 0]), [3.4, -0.5, 0]);
    const { from, distanceM } = resolveDimension(moved.scene, distance);
    near(from, [-1.4, -0.3, 0]);
    near([distanceM], [Math.hypot(4.6, 0.3)]);
    near(createStudioGraph(moved.scene).anchorPoint(note.anchor!), from);

    const focused = await studio.apply({ baseRevision: 3, commands: [{ op: "isolate", id: "left" }] });
    assert.equal(focused.ok, true);
    assert.deepEqual(focused.scene.objects, moved.scene.objects);
    assert.deepEqual(focused.scene.objects.filter(item => createStudioGraph(focused.scene).visible(item.id)).map(item => item.id),
      ["left", "gap", "bearing"]);
    const cleared = await studio.apply({ baseRevision: 4, commands: [{ op: "isolate", id: null }] });
    assert.equal(cleared.ok, true);
    assert.deepEqual(cleared.scene.objects, moved.scene.objects);
    assert.ok(cleared.scene.objects.every(item => createStudioGraph(cleared.scene).visible(item.id)));
    const loaded = new StudioSession(file);
    await loaded.restore();
    assert.deepEqual(loaded.snapshot(), cleared.scene);
  });
});

test("deep duplication remaps internal anchors, and ungrouping keeps rotated world geometry in place", async () => {
  await fixture(async studio => {
    await studio.apply({ baseRevision: 0, commands: [...buildBeam, group] });
    const copied = await studio.apply({ baseRevision: 1, commands: [
      { op: "duplicate", id: "assembly", newId: "copy", offset: [1, 0, 0] },
      { op: "transform", id: "copy", rotation: [0.1, 0.2, 0.8] },
    ] });
    assert.equal(copied.ok, true);
    const cloned = copied.scene.objects.find(item => item.id === "copy-4")!;
    assert.deepEqual(cloned.geometry, { ...distance, from: { ...distance.from, id: "copy-2" } });
    assert.deepEqual(copied.scene.objects.find(item => item.id === "copy-5")?.geometry,
      { ...note, anchor: { ...note.anchor, id: "copy-2" } });
    const matrix = createStudioGraph(copied.scene).matrix("copy-2").elements;
    const ungrouped = await studio.apply({ baseRevision: 2, commands: [{ op: "ungroup", id: "copy" }] });
    assert.equal(ungrouped.ok, true);
    assert.equal(ungrouped.scene.objects.find(item => item.id === "copy-2")?.parentId, undefined);
    near(createStudioGraph(ungrouped.scene).matrix("copy-2").elements, matrix);
    assert.equal(ungrouped.scene.objects.find(item => item.id === "assembly")?.geometry.kind, "group");

    const hidden = await studio.apply({ baseRevision: 3, commands: [
      { op: "style", id: "assembly", opacity: 0.5, visible: false },
      { op: "reparent", id: "bearing", parentId: null },
    ] });
    assert.equal(hidden.ok, true);
    assert.equal(createStudioGraph(hidden.scene).visible("bearing"), false);
    assert.equal(createStudioGraph(hidden.scene).opacity("left"), 0.5);
    const longCopyId = "assembly".padEnd(46, "x") + "-1";
    const longCopy = await studio.apply({ baseRevision: 4, commands: [
      { op: "duplicate", id: "assembly", newId: longCopyId },
    ] });
    assert.equal(longCopy.ok, true);
    assert.equal(longCopy.scene.objects.filter(item => item.parentId === longCopyId).length, 4);
  });
});

test("assembly graph rejects cycles and stranded anchors without committing partial edits", async () => {
  await fixture(async studio => {
    const built = await studio.apply({ baseRevision: 0, commands: [...buildBeam, group,
      { op: "group", id: "inner", label: "Two supports", memberIds: ["left", "right"] },
    ] });
    assert.equal(built.ok, true);
    const rejected: StudioCommand[] = [
      { op: "reparent", id: "assembly", parentId: "inner" },
      { op: "reparent", id: "left", parentId: "beam" },
      { op: "group", id: "wrong", label: "Mixed parents", memberIds: ["left", "beam"] },
      { op: "group", id: "repeat", label: "Repeated", memberIds: ["left", "left"] },
      { op: "duplicate", id: "assembly", newId: "left" },
      { op: "remove", id: "left" },
      { op: "remove", id: "assembly" },
    ];
    for (const command of rejected) {
      const result = await studio.apply({ baseRevision: 1, commands: [{ op: "title", title: "Rejected" }, command] });
      assert.equal(result.ok, false, command.op);
      assert.deepEqual(result.scene, built.scene);
    }
  });
});

test("a test operator uses the same MCP edit and inspection calls for an assembly follow-up", async () => {
  await fixture(async studio => {
    const server = createStudioServer(studio);
    const client = new Client({ name: "assembly-coach-test", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const inspect = async () => studioSceneSchema.parse(
        (await client.callTool({ name: "scene_inspect", arguments: {} })).structuredContent,
      );
      const apply = async (baseRevision: number, commands: StudioCommand[]) => studioToolReceiptSchema.parse(
        (await client.callTool({ name: "scene_apply", arguments: { baseRevision, commands } })).structuredContent,
      ).receipt;
      assert.equal((await apply((await inspect()).revision, [...buildBeam, group])).ok, true);
      const current = await inspect();
      const support = current.objects.find(item => item.label === "Right support")!;
      assert.equal((await apply(current.revision, [
        { op: "isolate", id: support.id }, { op: "frame", id: support.id, view: "iso" },
      ])).ok, true);
      const result = await inspect();
      assert.equal(result.isolatedId, support.id);
      assert.equal(result.objects.length, current.objects.length);
      assert.deepEqual(result.objects.filter(item => createStudioGraph(result).visible(item.id)).map(item => item.id), [support.id]);
    } finally {
      await client.close();
      await server.close();
    }
  });
});

import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { createStudioServer, studioToolReceiptSchema } from "../src/runtime/studio-tools.js";
import { studioSceneSchema, type StudioCommand } from "../src/shared/studio.js";

const beam: StudioCommand = {
  op: "add", object: { id: "beam", label: "Beam", geometry: { kind: "box", size: [6, 0.6, 0.4] } },
};
const section: StudioCommand = { op: "cut", id: "beam", cut: { axis: "x", offset: 0.25, keep: "negative" } };

async function fixture(run: (studio: StudioSession, path: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "axiom-studio-test-"));
  const path = join(directory, "scene.json");
  const studio = new StudioSession(path);
  try {
    await studio.restore();
    await run(studio, path);
  } finally {
    await studio.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("live reports cannot carry a stale revision or a selection from another scene", async () => {
  await fixture(async studio => {
    const built = await studio.apply({ baseRevision: 0, commands: [beam] });
    const view = { width: 640, height: 480, camera: built.scene.camera, objects: [{ id: "beam", state: "visible" }] };
    studio.reportView({ revision: 0, mode: "edit", selectedId: "beam", views: [view] });
    studio.reportView({ revision: 1, mode: "edit", selectedId: "foreign", views: [view] });
    studio.reportView({ revision: 1, mode: "compare", selectedId: "beam", views: [view] });
    assert.equal(studio.observe().view, null);
    studio.reportView({ revision: 1, mode: "edit", selectedId: "beam", views: [view] });
    assert.equal(studio.observe().view?.selectedId, "beam");
    await studio.apply({ baseRevision: 1, commands: [section] });
    assert.equal(studio.observe().view, null);
    assert.deepEqual(studio.observe().lastChange?.edited, ["beam"]);
    await studio.history({ baseRevision: 2, direction: "undo" });
    assert.equal(studio.observe().lastChange?.action, "undo");
  });
});

test("a scene evolves through stable IDs, local cuts, framing and undo/redo", async () => {
  await fixture(async (studio, path) => {
    const start = await studio.apply({ baseRevision: 0, commands: [{ op: "title", title: "Beam cut" }, beam] });
    assert.equal(start.ok, true);
    const changed = await studio.apply({
      baseRevision: 1,
      commands: [section, { op: "transform", id: "beam", position: [1, 0.35, 0] }, { op: "frame", id: "beam", view: "right" }],
    });
    assert.equal(changed.ok, true);
    assert.deepEqual(changed.scene.objects[0].cut, section.cut);
    assert.equal(changed.scene.objects[0].id, "beam");
    assert.equal(changed.scene.camera.target[1], 0.35);
    assert.ok(changed.scene.camera.eye[0] > changed.scene.camera.target[0]);

    const undo = await studio.history({ baseRevision: 2, direction: "undo" });
    assert.equal(undo.ok, true);
    assert.equal(undo.scene.objects[0].cut, null);
    assert.equal(undo.scene.revision, 3);
    const redo = await studio.history({ baseRevision: 3, direction: "redo" });
    assert.equal(redo.ok, true);
    assert.deepEqual(redo.scene.objects[0].cut, section.cut);

    const resumed = new StudioSession(path);
    await resumed.restore();
    assert.deepEqual(resumed.snapshot(), redo.scene);
    await resumed.close();
  });
});

test("a malformed, stale, or semantically invalid batch preserves scene and saved file", async () => {
  await fixture(async (studio, path) => {
    await studio.apply({ baseRevision: 0, commands: [beam] });
    const before = studio.snapshot();
    const bytes = await readFile(path, "utf8");
    const unknown = await studio.apply({
      baseRevision: 1, commands: [{ op: "title", title: "Uncommitted" }, { op: "remove", id: "missing" }],
    });
    assert.equal(unknown.ok, false);
    const offSolid = await studio.apply({
      baseRevision: 1, commands: [{ op: "cut", id: "beam", cut: { axis: "y", keep: "positive", offset: 2 } }],
    });
    assert.equal(offSolid.ok, false);
    assert.equal((await studio.apply({ baseRevision: 1, commands: [{ op: "launch", target: "shell" }] })).ok, false);
    assert.equal((await studio.apply({ baseRevision: 0, commands: [section] })).ok, false);
    assert.deepEqual(studio.snapshot(), before);
    assert.equal(await readFile(path, "utf8"), bytes);

    const parallel = await Promise.all([
      studio.apply({ baseRevision: 1, commands: [section] }),
      studio.apply({ baseRevision: 1, commands: [{ op: "remove", id: "beam" }] }),
    ]);
    assert.deepEqual(parallel.map(result => result.ok), [true, false]);
    assert.equal(studio.snapshot().objects.length, 1);
  });
});

test("a corrupt checkpoint is preserved and the studio reports recovery instead of overwriting it", async () => {
  await fixture(async (_studio, path) => {
    await writeFile(path, "invalid JSON", "utf8");
    const reopening = new StudioSession(path);
    await reopening.restore();
    assert.throws(() => reopening.snapshot(), /still available for recovery/);
    assert.equal((await reopening.apply({ baseRevision: 0, commands: [beam] })).ok, false);
    assert.equal(await readFile(path, "utf8"), "invalid JSON");
    await reopening.close();
  });
});

test("an MCP client discovers and edits the same scene without a provider", async () => {
  await fixture(async (studio) => {
    const server = createStudioServer(studio);
    const client = new Client({ name: "axiom-studio-test", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    try {
      const catalog = await client.listTools();
      assert.deepEqual(catalog.tools.map(tool => tool.name).sort(), [
        "beam_analyze", "cele_analyze", "engine_reflect", "scene_apply", "scene_capabilities", "scene_exec", "scene_history", "scene_import_mesh", "scene_inspect",
        "scene_measure", "scene_observe", "scene_read_snapshot", "scene_restore", "scene_snapshot", "scene_verify", "section_analyze",
      ]);
      const initial = await client.callTool({ name: "scene_inspect", arguments: {} });
      const scene = studioSceneSchema.parse(initial.structuredContent);
      assert.equal(scene.objects.length, 0);
      const edit = await client.callTool({
        name: "scene_apply", arguments: {
          baseRevision: scene.revision,
          commands: [
            { op: "add", object: { id: "duct", label: "Duct", geometry: { kind: "tube", outerRadius: 0.7, innerRadius: 0.5, length: 3 } } },
            { op: "cut", id: "duct", cut: { axis: "z", offset: 0.25, keep: "negative" } },
          ],
        },
      });
      const { receipt: edited } = studioToolReceiptSchema.parse(edit.structuredContent);
      assert.equal(edited.ok, true);
      assert.equal(edited.scene.objects[0].geometry.kind, "tube");
      assert.deepEqual(edited.scene, studio.snapshot());
      const undo = await client.callTool({ name: "scene_history", arguments: { baseRevision: 1, direction: "undo" } });
      assert.equal(studioToolReceiptSchema.parse(undo.structuredContent).receipt.scene.objects.length, 0);
    } finally {
      await client.close();
      await server.close();
    }
  });
});

import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { StudioSession } from "../src/runtime/studio-session.js";
import { createStudioGraph } from "../src/shared/studio-graph.js";
import { resolveDimension } from "../src/shared/studio-measurements.js";
import { sampleStudioTimeline, studioCueTimes, studioTimelineDuration } from "../src/shared/studio-timeline.js";
import type { StudioGeometry } from "../src/shared/studio.js";

async function fixture(run: (session: StudioSession, file: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "axiom-timeline-"));
  const file = join(directory, "scene.json");
  const session = new StudioSession(file);
  try {
    await run(session, file);
  } finally {
    await session.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("timeline interpolates a group's motion, attached measurement, cut reveal, opacity and opposing cameras", async () => {
  await fixture(async (studio, file) => {
    const dimension: Extract<StudioGeometry, { kind: "dimension" }> = {
      kind: "dimension", from: { kind: "world", point: [-2, 0, 0] }, to: { kind: "object", id: "beam", point: [0, 0, 0] },
    };
    const result = await studio.apply({ baseRevision: 0, commands: [
      { op: "add", object: { id: "assembly", label: "Assembly", geometry: { kind: "group" } } },
      { op: "add", object: { id: "beam", label: "Beam", parentId: "assembly", geometry: { kind: "box", size: [4, 1, 1] } } },
      { op: "add", object: { id: "dimension", label: "Datum clearance", geometry: dimension } },
      { op: "camera", camera: { eye: [0, 0, 8], target: [0, 0, 0] } },
      { op: "cue_capture", id: "before", label: "Before cut", durationMs: 250 },
      { op: "transform", id: "assembly", position: [2, 0, 0] },
      { op: "cut", id: "beam", cut: { axis: "x", offset: 0, keep: "negative" } },
      { op: "style", id: "beam", opacity: 0.4 },
      { op: "camera", camera: { eye: [2, 0, -8], target: [2, 0, 0] } },
      { op: "cue_capture", id: "after", label: "Cut and shift", durationMs: 2000 },
    ] });
    assert.equal(result.ok, true);
    const { scene } = result;
    assert.deepEqual(studioCueTimes(scene), [0, 2000]);
    assert.equal(studioTimelineDuration(scene), 2000);
    assert.equal(sampleStudioTimeline(scene, 0).objects[1].cut, null);
    assert.deepEqual(sampleStudioTimeline(scene, Infinity).objects, scene.objects);
    const frame = sampleStudioTimeline(scene, 1000);
    assert.equal(frame.objects.find(object => object.id === "beam")?.cut?.offset, 1);
    assert.equal(frame.objects.find(object => object.id === "beam")?.opacity, 0.7);
    assert.equal(resolveDimension(frame, dimension).distanceM, 3);
    assert.equal(Math.round(Math.hypot(...frame.camera.eye.map((value, axis) => value - frame.camera.target[axis]))), 8);
    assert.deepEqual(studio.snapshot(), scene);
    const reopened = new StudioSession(file);
    await reopened.restore();
    assert.deepEqual(reopened.snapshot(), scene);
  });
});

test("a member hidden at both cues stays hidden through opposing parent and child fades", async () => {
  await fixture(async studio => {
    const result = await studio.apply({ baseRevision: 0, commands: [
      { op: "add", object: { id: "branch", label: "Branch", visible: false, geometry: { kind: "group" } } },
      { op: "add", object: { id: "member", parentId: "branch", label: "Hidden twice", geometry: { kind: "box", size: [1, 1, 1] } } },
      { op: "cue_capture", id: "before", label: "Hidden group", durationMs: 100 },
      { op: "style", id: "branch", visible: true },
      { op: "style", id: "member", visible: false },
      { op: "cue_capture", id: "after", label: "Hidden member", durationMs: 1000 },
    ] });
    assert.equal(result.ok, true);
    assert.equal(createStudioGraph(sampleStudioTimeline(result.scene, 500)).visible("member"), false);
  });
});

test("timeline captures immutable poses and handles discrete changes, replacement and undo", async () => {
  await fixture(async studio => {
    const first = await studio.apply({ baseRevision: 0, commands: [
      { op: "add", object: { id: "block", label: "Block", geometry: { kind: "box", size: [2, 2, 2] } } },
      { op: "isolate", id: "block" },
      { op: "cue_capture", id: "first", label: "Block", durationMs: 100 },
      { op: "remove", id: "block" },
      { op: "cue_capture", id: "second", label: "Empty", durationMs: 1000 },
    ] });
    assert.equal(first.ok, true);
    const middle = sampleStudioTimeline(first.scene, 500);
    assert.equal(middle.isolatedId, "block");
    assert.equal(middle.objects[0].id, "block");
    assert.equal(sampleStudioTimeline(first.scene, 1000).isolatedId, undefined);
    assert.deepEqual(sampleStudioTimeline(first.scene, 1000).objects, []);
    const replaced = await studio.apply({ baseRevision: 1, commands: [
      { op: "cue_capture", id: "second", label: "Hold", durationMs: 3000 },
    ] });
    assert.equal(replaced.scene.timeline?.length, 2);
    assert.equal(studioTimelineDuration(replaced.scene), 3000);
    const invalid = await studio.apply({ baseRevision: 2, commands: [{ op: "cue_remove", id: "missing" }] });
    assert.equal(invalid.ok, false);
    const removed = await studio.apply({ baseRevision: 2, commands: [{ op: "cue_remove", id: "first" }] });
    assert.deepEqual(studioCueTimes(removed.scene), [0]);
    const undone = await studio.history({ baseRevision: 3, direction: "undo" });
    assert.deepEqual(undone.scene.timeline, replaced.scene.timeline);
  });
});

test("independent cue tracks curve, turn and change geometry without mutating the saved pose", async () => {
  await fixture(async (studio,file) => {
    const result = await studio.apply({baseRevision:0, commands:[
      {op:"add",object:{id:"deck",label:"Deck",finish:"timber",geometry:{kind:"box",size:[1,1,1]}}},
      {op:"add",object:{id:"cable",label:"Cable",geometry:{kind:"curve",samples:20,points:[[0,0,0],[1,0,0],[2,0,0]]}}},
      {op:"cue_capture",id:"a",label:"First",durationMs:100},
      {op:"transform",id:"deck",position:[4,0,0]},
      {op:"geometry",id:"deck",geometry:{kind:"box",size:[3,1,1]}},
      {op:"geometry",id:"cable",geometry:{kind:"curve",samples:20,points:[[0,0,0],[1,-2,0],[2,0,0]]}},
      {op:"cue_capture",id:"b",label:"Next",durationMs:2000,tracks:[
        {id:"deck",handles:[[0,4,0],[4,4,0]],spin:{axis:"z",turns:1},window:[.25,.75],easing:[0,1]},
        {id:"cable",window:[0,.5]},
      ]},
    ]});
    assert.equal(result.ok,true);
    const at = (ms:number) => sampleStudioTimeline(result.scene,ms).objects;
    assert.equal(at(300)[0].position[0],0);
    assert.deepEqual(at(1000)[0].position,[2,3,0]);
    assert.ok(Math.abs(Math.abs(at(1000)[0].rotation[2])-Math.PI)<1e-6);
    assert.deepEqual(at(1000)[0].geometry,{kind:"box",size:[2,1,1]});
    assert.deepEqual(at(1700)[0].position,[4,0,0]);
    const cable = at(500)[1].geometry;
    assert.ok(cable.kind==="curve");
    assert.deepEqual(cable.points[1],[1,-1,0]);
    const reopened = new StudioSession(file);
    await reopened.restore();
    assert.deepEqual(reopened.snapshot(),result.scene);
    await reopened.close();
    for (const tracks of [[{id:"missing"}],[{id:"deck",window:[.8,.2]}],[{id:"deck"},{id:"deck"}],
      [{id:"deck",spin:{axis:"z",turns:100000}}]]) {
      const invalid = await studio.apply({baseRevision:1,commands:[
        {op:"cue_capture",id:"bad",label:"Bad",durationMs:500,tracks},
      ]});
      assert.equal(invalid.ok,false);
      assert.deepEqual(studio.snapshot(),result.scene);
    }
  });
});

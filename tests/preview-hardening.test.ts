import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BoxGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from "three";
import { planView } from "../src/shared/view-inspection.js";
import { pinInspector } from "../src/shared/anchor-visibility.js";
import { expandCommands } from "../src/runtime/visual-revision.js";
import { CoachPreview } from "../src/runtime/coach-preview.js";
import { recover } from "../src/runtime/preview-recovery.js";
import { executeSpatialScript } from "../src/runtime/spatial-script.js";
import { verifyProposal } from "../src/runtime/scene-verification.js";
import { blankStudio } from "../src/shared/studio-engine.js";
import { studioRequestSchema, type StudioCamera } from "../src/shared/studio.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { LearnerCoach } from "../src/runtime/learner-coach.js";
import { LiveCoach } from "../src/runtime/live-coach.js";

const front: StudioCamera = { eye: [0, 0, 8], target: [0, 0, 0] };

function box(x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const g = new Group();
  g.add(new Mesh(new BoxGeometry(sx, sy, sz), new MeshBasicMaterial({ side: DoubleSide })));
  g.position.set(x, y, z);
  return g;
}

test("inspected overlay arrows tolerate minor contact with a solid but still reject complete blockage", () => {
  const camera = new PerspectiveCamera(42, 1.5, 0.01, 4200);
  // Arrow sits slightly behind the top edge of a beam so a minority of samples hit the beam.
  const groups = new Map([
    ["beam", box(0, -0.45, 0.4, 4, 0.6, 0.6)],
    ["load_arrow", box(0, 0.25, 0, 0.4, 1.2, 0.4)],
  ]);
  const partial = planView(front, camera, groups, { targets: ["beam", "load_arrow"], overlayArrows: ["load_arrow"] }, 1200, 800);
  const arrowFinding = partial.before.find(f => f.id === "load_arrow");
  if (arrowFinding) {
    assert.equal(arrowFinding.issue, "partial");
    assert.equal(arrowFinding.intentional, true);
  }
  assert.equal(partial.action, "unchanged");

  // Completely behind a large wall -> still blocked, never excused.
  const occluded = new Map([
    ["wall", box(0, 0, 2, 4, 4, 0.5)],
    ["load_arrow", box(0, 0, 0, 0.4, 1.2, 0.4)],
  ]);
  const blocked = planView(front, camera, occluded, { targets: ["load_arrow"], overlayArrows: ["load_arrow"] }, 1200, 800);
  assert.deepEqual(blocked.before, [{ id: "load_arrow", issue: "blocked", blocker: "wall" }]);
});

test("expandCommands adds all batch arrows to overlayArrows and strips notes/dimensions from inspect targets", () => {
  const expanded = expandCommands({
    text: "Beam under load.",
    commands: [
      { op: "draw", id: "beam", geometry: { kind: "box", size: [6, 0.4, 0.4] }, tag: "Beam" },
      { op: "draw", id: "load_p", at: [0, 1.4, 0], geometry: { kind: "arrow", vector: [0, -1.2, 0] } },
      { op: "add", object: { id: "span_dim", label: "6 m", geometry: { kind: "dimension", from: [-3, -0.6, 0], to: [3, -0.6, 0], text: "6 m" } } },
      { op: "inspect", targets: ["beam", "beam_tag", "span_dim"] },
    ],
  }) as { commands: Array<Record<string, unknown>> };
  const inspect = expanded.commands.at(-1)!;
  assert.deepEqual(inspect.targets, ["beam"]);
  assert.deepEqual(inspect.overlayArrows, ["load_p"]);
});

test("CoachPreview ignores small warnings on non-target details while still rejecting small targets", async () => {
  const preview = new CoachPreview();
  const base = blankStudio();
  const turnId = randomUUID();
  const runPreview = (warningId: string) => preview.begin(
    {
      turnId,
      baseRevision: base.revision,
      text: "Beam with tiny bolt.",
      commands: [
        { op: "add", object: { id: "beam", label: "Beam", geometry: { kind: "box", size: [6, 0.5, 0.5] } } },
        { op: "add", object: { id: "bolt", label: "Bolt", position: [-2.8, -0.3, 0], geometry: { kind: "box", size: [0.1, 0.1, 0.1] } } },
        { op: "inspect", targets: ["beam"] },
      ],
    },
    turnId,
    base,
    (draft) => {
      queueMicrotask(() => {
        preview.report({
          id: draft.id,
          view: {
            revision: draft.scene.revision,
            mode: "edit",
            selectedId: null,
            views: [{
              width: 1200,
              height: 740,
              camera: draft.scene.camera,
              objects: [
                { id: "beam", state: "visible" },
                { id: "bolt", state: "visible" },
              ],
              warnings: [{ id: warningId, issue: "small" }],
              inspection: {
                targets: ["beam"],
                action: "unchanged",
                before: [],
                remaining: [],
                samples: [{ id: "beam", tested: 9, clear: 9 }],
              },
            }],
          },
        });
      });
      return true;
    },
  );

  const ok = await runPreview("bolt");
  assert.equal(ok.status, "ready");
  const rejected = await runPreview("beam");
  assert.equal(rejected.status, "review");
  assert.match(rejected.message, /beam small/);
});

test("pinInspector surface relocation succeeds on thin members narrower than 32px", () => {
  const camera = new PerspectiveCamera(42, 1200 / 740, 0.01, 4200);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  // Thin horizontal rod (~12px tall on screen) with a blocker covering its center point.
  const rod = box(0, 0, 0, 5, 0.12, 0.12);
  const blocker = box(0, 0, 1, 0.4, 0.4, 0.2);
  const tag = new Group();
  rod.updateMatrixWorld(true);
  blocker.updateMatrixWorld(true);
  const inspect = pinInspector(camera, new Map([["rod", rod], ["blocker", blocker], ["rod_tag", tag]]), 1200, 740);
  const result = inspect("rod_tag", "rod", new Vector3(0, 0, 0), true);
  assert.equal(result.state, "moved");
});

test("verifyProposal allows touching beam-support pairs to deflect mid-cycle without false collision", () => {
  const req = (commands: unknown[]) => studioRequestSchema.parse({ baseRevision: 0, commands });
  const bending = verifyProposal(blankStudio(), req([
    { op: "add", object: { id: "support", label: "Support", position: [0, 0.5, 0], geometry: { kind: "box", size: [0.6, 1, 0.6] } } },
    // Beam rests directly on top of support (bottom y = 1.0, support top y = 1.0 -> 0m gap).
    { op: "add", object: { id: "beam", label: "Beam", position: [0, 1.25, 0], geometry: { kind: "box", size: [6, 0.5, 0.5] } } },
    { op: "cue_capture", id: "rest", label: "Rest", durationMs: 400 },
    { op: "transform", id: "beam", position: [0, 1.15, 0] },
    { op: "cue_capture", id: "loaded", label: "Loaded", durationMs: 1200 },
  ]));
  assert.equal(bending.report.ok, true, bending.report.message);
});

test("LiveCoach enables orbit recovery by default when AGY omits recovery", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-orbit-default-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  const seenOrbits: Array<boolean | undefined> = [];
  let learner!: LearnerCoach;
  learner = new LearnerCoach(studio, () => {}, (draft) => {
    seenOrbits.push(draft.scene.inspection?.allowOrbit);
    queueMicrotask(() => {
      const orbited = draft.scene.inspection?.allowOrbit === true;
      learner.reportPreview({
        id: draft.id,
        view: {
          revision: draft.scene.revision,
          mode: "edit",
          selectedId: null,
          views: [{
            width: 1200,
            height: 740,
            camera: draft.scene.camera,
            objects: [
              { id: "beam", state: "visible" },
              { id: "post", state: "visible" },
            ],
            inspection: {
              targets: ["beam"],
              action: orbited ? "orbited" : "unchanged",
              before: [{ id: "beam", issue: "blocked", blocker: "post" }],
              remaining: orbited ? [] : [{ id: "beam", issue: "blocked", blocker: "post" }],
              samples: [{ id: "beam", tested: 9, clear: orbited ? 9 : 0 }],
            },
          }],
        },
      });
    });
    return true;
  });
  const coach = new LiveCoach(learner, studio, async () => ({
    status: "SUCCESS" as const,
    response: JSON.stringify({
      text: "Beam behind post.",
      commands: [
        { op: "add", object: { id: "beam", label: "Beam", geometry: { kind: "box", size: [4, 0.5, 0.5] } } },
        { op: "add", object: { id: "post", label: "Post", position: [0, 0, 2], geometry: { kind: "box", size: [1, 2, 0.5] } } },
        { op: "inspect", targets: ["beam"] },
      ],
    }),
    usage: { total_tokens: 100 },
  }));
  await coach.ask("Show beam");
  for (let i = 0; i < 40 && learner.snapshot().pending; i++) await new Promise(r => setTimeout(r, 15));
  assert.equal(learner.snapshot().pending, null);
  assert.equal(learner.snapshot().failure, undefined);
  assert.deepEqual(seenOrbits, [undefined, true]);
});

test("translucent internal plane tags skip auto-surface pins and CoachPreview tolerates translucent shell pin blockers", async () => {
  // 1. Spatial script should NOT auto-pin translucent internal planes (e.g. na_plane) or curves
  const exec = await executeSpatialScript(`
    ax.box("beam", [6, 0.5, 0.3], { at: [0, 0.25, 0], opacity: 0.45, tag: "Beam" });
    ax.box("na_plane", [6, 0.02, 0.3], { at: [0, 0.25, 0], opacity: 0.35, tag: "Neutral Axis" });
    ax.box("support", [0.4, 0.4, 0.4], { at: [-3, 0.2, 0], finish: "concrete", tag: "Support" });
    ax.inspect(["beam", "support"]);
  `, blankStudio());
  assert.equal(exec.ok, true);
  if (exec.ok) {
    const parsed = studioRequestSchema.parse({ baseRevision: 0, commands: exec.commands });
    const insp = parsed.commands.at(-1);
    assert.equal(insp?.op, "inspect");
    if (insp?.op === "inspect") {
      assert.ok(!insp.pins?.some(p => p.id === "na_plane_tag"), "translucent na_plane_tag must not be auto-pinned");
      assert.ok(!insp.pins?.some(p => p.id === "beam_tag"), "translucent beam_tag must not be auto-pinned");
      assert.ok(insp.pins?.some(p => p.id === "support_tag" && p.surface === true), "opaque solid tag should remain auto-pinned");
    }
  }

  // 2. CoachPreview accepts a pin blocked ONLY by a translucent container (opacity < 0.99), while still rejecting opaque blockers
  const turnId = randomUUID();
  const makeDraft = (shellOpacity: number) => ({
    turnId,
    baseRevision: 0,
    text: "Neutral axis inside translucent beam.",
    commands: [
      { op: "add", object: { id: "beam", label: "Beam", opacity: shellOpacity, geometry: { kind: "box", size: [6, 0.5, 0.3] } } },
      { op: "add", object: { id: "na_plane", label: "NA", opacity: 0.4, geometry: { kind: "box", size: [6, 0.02, 0.3] } } },
      { op: "add", object: { id: "na_plane_tag", label: "Neutral Axis", geometry: { kind: "note", text: "NA", anchor: { kind: "object", id: "na_plane", point: [0, 0, 0] } } } },
      { op: "inspect", targets: ["beam"], pins: [{ id: "na_plane_tag", surface: true }] },
    ],
  });
  const runPreview = async (shellOpacity: number) => {
    const preview = new CoachPreview();
    return preview.begin(makeDraft(shellOpacity), turnId, blankStudio(), (draft) => {
      queueMicrotask(() => {
        preview.report({
          id: draft.id,
          view: {
            revision: draft.scene.revision,
            mode: "edit",
            selectedId: null,
            views: [{
              width: 1200,
              height: 740,
              camera: draft.scene.camera,
              objects: [
                { id: "beam", state: "visible" },
                { id: "na_plane", state: "visible" },
                { id: "na_plane_tag", state: "visible" },
              ],
              inspection: {
                targets: ["beam"],
                action: "unchanged",
                before: [],
                remaining: [],
                pins: [{ id: "na_plane_tag", state: "blocked", blocker: "beam" }],
                samples: [{ id: "beam", tested: 9, clear: 9 }],
              },
            }],
          },
        });
      });
      return true;
    });
  };
  const translucentRes = await runPreview(0.65);
  assert.equal(translucentRes.status, "ready", translucentRes.message);
  const opaqueRes = await runPreview(1.0);
  assert.equal(opaqueRes.status, "review");
  assert.match(opaqueRes.message, /na_plane_tag pin blocked/);
});

test("recover() triggers fit on outside pins/warnings/objects and orbit on blocked pins or zero clear samples", () => {
  const baseView = (overrides: Record<string, unknown>) => ({
    width: 1200,
    height: 740,
    camera: front,
    objects: [{ id: "beam", state: "visible" as const }],
    inspection: {
      targets: ["beam"],
      action: "unchanged" as const,
      before: [],
      remaining: [],
      samples: [{ id: "beam", tested: 9, clear: 9 }],
    },
    ...overrides,
  });

  // pin blocked -> orbit
  const insp1: { op: "inspect"; targets: string[]; diagram?: boolean; allowOrbit?: boolean } = { op: "inspect", targets: ["beam"] };
  assert.equal(recover(insp1, baseView({
    inspection: { targets: ["beam"], action: "unchanged", before: [], remaining: [], samples: [{ id: "beam", tested: 9, clear: 9 }], pins: [{ id: "tag", state: "blocked", blocker: "wall" }] },
  }) as any, { fit: true, orbit: true }), "orbit");
  assert.equal(insp1.allowOrbit, true);

  // pin outside -> fit
  const insp2: { op: "inspect"; targets: string[]; diagram?: boolean; allowOrbit?: boolean } = { op: "inspect", targets: ["beam"] };
  assert.equal(recover(insp2, baseView({
    inspection: { targets: ["beam"], action: "unchanged", before: [], remaining: [], samples: [{ id: "beam", tested: 9, clear: 9 }], pins: [{ id: "tag", state: "outside" }] },
  }) as any, { fit: true, orbit: true }), "fit");
  assert.equal(insp2.diagram, true);

  // label-overlap warning -> fit
  const insp3: { op: "inspect"; targets: string[]; diagram?: boolean; allowOrbit?: boolean } = { op: "inspect", targets: ["beam"] };
  assert.equal(recover(insp3, baseView({
    warnings: [{ id: "note1", issue: "label-overlap", blocker: "note2" }],
  }) as any, { fit: true, orbit: true }), "fit");

  // non-target object outside -> fit
  const insp4: { op: "inspect"; targets: string[]; diagram?: boolean; allowOrbit?: boolean } = { op: "inspect", targets: ["beam"] };
  assert.equal(recover(insp4, baseView({
    objects: [{ id: "beam", state: "visible" }, { id: "plot1", state: "outside" }],
  }) as any, { fit: true, orbit: true }), "fit");

  // zero clear samples -> orbit
  const insp5: { op: "inspect"; targets: string[]; diagram?: boolean; allowOrbit?: boolean } = { op: "inspect", targets: ["beam"] };
  assert.equal(recover(insp5, baseView({
    inspection: { targets: ["beam"], action: "unchanged", before: [], remaining: [], samples: [{ id: "beam", tested: 6, clear: 0 }] },
  }) as any, { fit: true, orbit: true }), "orbit");
});

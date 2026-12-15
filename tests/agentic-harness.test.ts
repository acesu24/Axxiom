import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { LearnerCoach } from "../src/runtime/learner-coach.js";
import { LiveCoach } from "../src/runtime/live-coach.js";
import { createStudioServer } from "../src/runtime/studio-tools.js";
import { describeCapabilities, measureScene } from "../src/runtime/scene-measure.js";
import { compactSceneForCoach, parseToolRequest, revise } from "../src/runtime/visual-revision.js";
import { prepareInteractive } from "../src/runtime/interactive-draft.js";
import { localControl } from "../src/runtime/local-control.js";
import { applyStudioCommands, blankStudio } from "../src/shared/studio-engine.js";
import { studioRequestSchema } from "../src/shared/studio.js";

const req = (baseRevision: number, commands: unknown[]) => studioRequestSchema.parse({ baseRevision, commands });

async function tempSession(run: (studio: StudioSession) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "axiom-harness-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  try {
    await run(studio);
  } finally {
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
}

test("scene_measure computes exact world bounds, center distance, clearance and overlap", () => {
  const scene = applyStudioCommands(blankStudio(), req(0, [
      { op: "add", object: { id: "a", label: "Pier A", position: [0, 0, 0], geometry: { kind: "box", size: [2, 2, 2] } } },
      { op: "add", object: { id: "b", label: "Pier B", position: [5, 0, 0], geometry: { kind: "box", size: [2, 2, 2] } } },
      { op: "add", object: { id: "c", label: "Overlap", position: [1.5, 0, 0], geometry: { kind: "box", size: [2, 2, 2] } } },
    ]));
  const separated = measureScene(scene, { from: "a", to: "b" });
  assert.equal(separated.pair?.centerDistanceM, 5);
  assert.equal(separated.pair?.clearanceM, 3);
  assert.equal(separated.pair?.overlapping, false);

  const colliding = measureScene(scene, { from: "a", to: "c" });
  assert.equal(colliding.pair?.overlapping, true);
  assert.ok((colliding.pair?.clearanceM ?? 0) < 0);

  const caps = describeCapabilities(scene, ["init"]);
  assert.equal(caps.active.objectCount, 3);
  assert.deepEqual(caps.active.snapshots, ["init"]);
  assert.ok(caps.solvers.includes("beam_analyze"));
});

test("LiveCoach executes bounded deterministic tools before returning a visual or verbal reply", async () => {
  await tempSession(async (studio) => {
    const learner = new LearnerCoach(studio);
    const prompts: string[] = [];
    const coach = new LiveCoach(learner, studio, async (prompt) => {
      prompts.push(prompt);
      if (prompts.length === 1) {
        return {
          status: "SUCCESS",
          response: JSON.stringify({
            tool: "beam_analyze",
            args: { beam: { spanM: 6, loads: [{ kind: "point", xM: 3, forceKN: 20 }] } },
          }),
          usage: { total_tokens: 40 },
        };
      }
      return {
        status: "SUCCESS",
        response: JSON.stringify({
          text: "Each support takes 10 kN and peak moment at midspan is 30 kN·m.",
          commands: [],
        }),
        usage: { total_tokens: 55 },
      };
    });

    await coach.ask("What are the reactions for a 6 m beam with 20 kN at midspan?");
    await wait(30);
    assert.equal(prompts.length, 2);
    assert.match(prompts[1], /Tool result \(beam_analyze\)/);
    assert.match(prompts[1], /"left":10/);
    assert.match(prompts[1], /"valueKNm":30/);
    assert.equal(learner.snapshot().reply?.text, "Each support takes 10 kN and peak moment at midspan is 30 kN·m.");
    assert.ok(coach.diagnostics().some(d => d.stage === "tool:beam_analyze" && d.detail === "ok"));
  });
});

test("LiveCoach enforces the tool step budget and rejects malformed tool names", async () => {
  assert.equal(parseToolRequest(JSON.stringify({ tool: "shell_exec", args: {} }))?.ok, false);
  await tempSession(async (studio) => {
    const learner = new LearnerCoach(studio);
    let calls = 0;
    const coach = new LiveCoach(learner, studio, async () => {
      calls++;
      if (calls <= 3) {
        return { status: "SUCCESS", response: JSON.stringify({ tool: "scene_capabilities", args: {} }) };
      }
      return { status: "SUCCESS", response: JSON.stringify({ text: "Capabilities checked.", commands: [] }) };
    });

    await coach.ask("What can you draw?");
    await wait(30);
    assert.equal(calls, 4);
    assert.ok(coach.diagnostics().some(d => d.stage === "tool-limit"));
  });
});

test("prepareInteractive rejects multi-control combinations that fail at joint limits", () => {
  const base = blankStudio();
  const commands = req(0, [
    { op: "add", object: { id: "bar", label: "Bar", position: [0, 0, 0], geometry: { kind: "box", size: [4, 0.5, 0.5] } } },
    {
      op: "model",
      model: {
        inputs: [
          { name: "L", value: 4, min: 2, max: 6, unit: "m" },
          { name: "cut", value: 1, min: 1, max: 3, unit: "m" },
        ],
        formulas: [{ name: "rem", expression: "L - cut", unit: "m" }],
        bindings: [{ id: "bar", path: "geometry.size.0", expression: "rem" }],
        checks: [{ name: "positive", left: [{ quantity: "rem" }], relation: "gte", right: { value: 0.5, unit: "m" }, tolerance: 0.001 }],
      },
    },
    {
      op: "explore",
      explore: {
        name: "L", label: "Length", step: 1,
        additional: [{ name: "cut", label: "Cut", step: 1 }],
      },
    },
    { op: "inspect", targets: ["bar"] },
  ]).commands;

  // Individually valid: L=2 with cut=1 -> rem=1 >= 0.5; L=4 with cut=3 -> rem=1 >= 0.5.
  // Joint corner fails: L=2 with cut=3 -> rem=-1 < 0.5 (and negative box size).
  assert.throws(
    () => prepareInteractive(base, commands),
    /Control combination failed at L=2 m, cut=3 m/,
  );
});

test("revise auto-registers surface pin inspection for default draw tags without overriding locked pins", () => {
  const parsed = revise(JSON.stringify({
    text: "Beam and wall.",
    commands: [
      { op: "draw", id: "beam", at: [0, 0, 0], geometry: { kind: "box", size: [4, 0.4, 0.4] }, tag: "Beam" },
      { op: "draw", id: "wall", at: [2, 0, 0], geometry: { kind: "box", size: [0.4, 2, 0.4] }, tag: "Wall", pin: [0, 1, 0] },
      { op: "inspect", targets: ["beam", "wall"] },
    ],
  }));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const last = parsed.proposal.commands.at(-1);
  assert.equal(last?.op, "inspect");
  if (last?.op !== "inspect") return;
  assert.deepEqual(last.pins, [{ id: "beam_tag", surface: true }]);
});

test("compactSceneForCoach summarizes dense plot points while keeping model and transforms", () => {
  const points: [number, number][] = Array.from({ length: 40 }, (_, i) => [i * 0.1, i * i * 0.01]);
  const scene = applyStudioCommands(blankStudio(), req(0, [
      {
        op: "add",
        object: {
          id: "p1", label: "Curve", position: [0, 0, 0],
          geometry: {
            kind: "plot", width: 4, height: 2,
            x: { label: "x", unit: "m", min: 0, max: 4 },
            y: { label: "y", unit: "m", min: 0, max: 20 },
            points,
          },
        },
      },
    ]));
  const compact = compactSceneForCoach(scene);
  assert.ok(JSON.stringify(compact).length < JSON.stringify(scene).length);
  const plotObj = compact.objects[0] as { geometry: { pointsSummary?: { count: number } } };
  assert.equal(plotObj.geometry.pointsSummary?.count, 40);
});

test("localControl handles relative parameter edits, limits and camera presets without calling AGY", () => {
  const scene = applyStudioCommands(blankStudio(), req(0, [
      { op: "add", object: { id: "block", label: "Block", position: [0, 0, 0], geometry: { kind: "box", size: [2, 1, 1] } } },
      {
        op: "model",
        model: {
          inputs: [{ name: "w", value: 2, min: 1, max: 5, unit: "m" }],
          formulas: [{ name: "area", expression: "w * 1", unit: "m²" }],
          bindings: [{ id: "block", path: "geometry.size.0", expression: "w" }],
        },
      },
      { op: "explore", explore: { name: "w", label: "Width", step: 0.5 } },
      { op: "inspect", targets: ["block"] },
    ]));

  const inc = localControl(scene, "increase width by 1 m");
  assert.ok(inc && "request" in inc && inc.request);
  assert.match(inc.text, /w = 3 m/);

  const doubled = localControl(scene, "double width");
  assert.ok(doubled && "request" in doubled && doubled.request);
  assert.match(doubled.text, /w = 4 m/);

  const maxed = localControl(scene, "set width to maximum");
  assert.ok(maxed && "request" in maxed && maxed.request);
  assert.match(maxed.text, /w = 5 m/);

  const zoomed = localControl(scene, "zoom in");
  assert.ok(zoomed && "request" in zoomed && zoomed.request);
  assert.equal(zoomed.request.commands[0].op, "camera");

  const top = localControl(scene, "show top view");
  assert.ok(top && "request" in top && top.request);
  assert.match(top.text, /top view/i);

  // Explanatory questions still fall through to AGY.
  assert.equal(localControl(scene, "why does increasing width change the area?"), undefined);
});

test("StudioSession captures named snapshots and auto-checkpoints before clear, with undoable restore", async () => {
  await tempSession(async (studio) => {
    const learner = new LearnerCoach(studio);
    const first = await studio.apply({
      baseRevision: 0,
      commands: [
        { op: "add", object: { id: "weir", label: "Weir", position: [0, 0, 0], geometry: { kind: "box", size: [2, 1, 1] } } },
      ],
    });
    assert.equal(first.ok, true);
    const saved = studio.saveSnapshot("weir-initial", "First weir setup");
    assert.equal(saved.objectCount, 1);

    // Clearing a non-empty scene automatically creates a before-clear-1 snapshot.
    const cleared = await studio.apply({
      baseRevision: first.scene.revision,
      commands: [{ op: "clear" }],
    });
    assert.equal(cleared.ok, true);
    assert.equal(studio.snapshot().objects.length, 0);
    assert.ok(studio.listSnapshots().some(s => s.name === "before-clear-1"));
    assert.ok(learner.read().context.snapshots?.some(s => s.name === "weir-initial"));

    // Restore the named snapshot and verify undo works cleanly.
    const restored = await studio.restoreSnapshot("weir-initial", cleared.scene.revision);
    assert.equal(restored.ok, true);
    assert.equal(studio.snapshot().objects[0]?.id, "weir");

    const undone = await studio.history({ baseRevision: restored.scene.revision, direction: "undo" });
    assert.equal(undone.ok, true);
    assert.equal(studio.snapshot().objects.length, 0);
  });
});

test("StudioSession persists named snapshots across restarts and tolerates corrupt memory files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-mem-"));
  const file = join(dir, "scene.json");
  try {
    const first = new StudioSession(file);
    const added = await first.apply({
      baseRevision: 0,
      commands: [{ op: "add", object: { id: "dam", label: "Dam", position: [0, 0, 0], geometry: { kind: "box", size: [3, 2, 1] } } }],
    });
    assert.equal(added.ok, true);
    first.saveSnapshot("dam-base", "Initial dam section");
    await first.close();

    const reopened = new StudioSession(file);
    await reopened.restore();
    assert.equal(reopened.listSnapshots().length, 1);
    assert.equal(reopened.listSnapshots()[0]?.name, "dam-base");
    assert.equal(reopened.getSnapshot("dam-base")?.objects[0]?.id, "dam");
    await reopened.close();

    // Corrupt companion memory file must not prevent restoring the primary scene.
    await writeFile(file + ".memory.json", "{not-valid-json", "utf8");
    const recovered = new StudioSession(file);
    await recovered.restore();
    assert.equal(recovered.snapshot().objects[0]?.id, "dam");
    assert.equal(recovered.listSnapshots().length, 0);
    await recovered.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("LiveCoach handles local undo/restore with zero provider calls and supports scene_read_snapshot", async () => {
  await tempSession(async (studio) => {
    const learner = new LearnerCoach(studio);
    const added = await studio.apply({
      baseRevision: 0,
      commands: [{ op: "add", object: { id: "col", label: "Column", position: [0, 0, 0], geometry: { kind: "box", size: [0.5, 3, 0.5] } } }],
    });
    assert.equal(added.ok, true);
    studio.saveSnapshot("col-v1", "Original column");
    const cleared = await studio.apply({ baseRevision: added.scene.revision, commands: [{ op: "clear" }] });
    assert.equal(cleared.ok, true);

    let providerCalls = 0;
    const prompts: string[] = [];
    const coach = new LiveCoach(learner, studio, async (prompt) => {
      providerCalls++;
      prompts.push(prompt);
      if (prompts.length === 1) {
        return { status: "SUCCESS", response: JSON.stringify({ tool: "scene_read_snapshot", args: { name: "col-v1" } }) };
      }
      return { status: "SUCCESS", response: JSON.stringify({ text: "Snapshot col-v1 had Column.", commands: [] }) };
    });

    const waitIdle = async () => {
      for (let i = 0; i < 40 && learner.snapshot().pending; i++) await wait(15);
    };

    // Local restore: 0 provider calls
    await coach.ask("restore col-v1");
    await waitIdle();
    assert.equal(providerCalls, 0);
    assert.equal(studio.snapshot().objects[0]?.id, "col");
    assert.ok(coach.diagnostics().some(d => d.stage === "local-restore"));

    // Local undo: 0 provider calls
    await coach.ask("undo");
    await waitIdle();
    assert.equal(providerCalls, 0);
    assert.equal(studio.snapshot().objects.length, 0);
    assert.ok(coach.diagnostics().some(d => d.stage === "local-undo"));

    // Agentic snapshot inspection tool
    await coach.ask("What was in col-v1?");
    await waitIdle();
    assert.equal(providerCalls, 2);
    assert.match(prompts[1], /Tool result \(scene_read_snapshot\)/);
    assert.match(prompts[1], /"id":"col"/);
  });
});

test("coach_preview returns multimodal PNG content when private preview supplies a valid screenshot", async () => {
  await tempSession(async (studio) => {
    const pngBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    let learner!: LearnerCoach;
    learner = new LearnerCoach(studio, () => {}, (draft) => {
      queueMicrotask(() => {
        learner.reportPreview({
          id: draft.id,
          screenshot: "data:image/png;base64," + pngBase64,
          view: {
            revision: draft.scene.revision,
            mode: "edit",
            selectedId: null,
            views: [{
              width: 800,
              height: 600,
              camera: draft.scene.camera,
              objects: [{ id: "pier", state: "visible" }],
              inspection: {
                targets: ["pier"],
                action: "unchanged",
                before: [],
                remaining: [],
                samples: [{ id: "pier", tested: 6, clear: 6 }],
              },
            }],
          },
        });
      });
      return true;
    });

    const server = createStudioServer(studio, learner);
    const client = new Client({ name: "axiom-multimodal-test", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const pending = (await learner.ask("Show a pier")).pending!;
      const result = await client.callTool({
        name: "coach_preview",
        arguments: {
          turnId: pending.id,
          baseRevision: 0,
          text: "Pier.",
          commands: [
            { op: "add", object: { id: "pier", label: "Pier", position: [0, 0, 0], geometry: { kind: "box", size: [1, 2, 1] } } },
            { op: "inspect", targets: ["pier"] },
          ],
        },
      });
      assert.equal((result.structuredContent as { status: string }).status, "ready");
      const content = result.content as Array<{ type: string; mimeType?: string; data?: string }>;
      assert.equal(content.length, 1);
      assert.equal(content[0]?.type, "image");
      assert.equal(content[0]?.mimeType, "image/png");
      assert.equal(content[0]?.data, pngBase64);
    } finally {
      await client.close();
      await server.close();
      await learner.close();
    }
  });
});

test("revise expands compact explode choreography into assembled and exploded cues", () => {
  const parsed = revise(JSON.stringify({
    text: "Exploded bearing assembly.",
    commands: [
      { op: "draw", id: "base", at: [0, -1, 0], geometry: { kind: "box", size: [2, 0.4, 2] }, tag: "Base" },
      { op: "draw", id: "cap", at: [0, 1, 0], geometry: { kind: "box", size: [2, 0.4, 2] }, tag: "Cap" },
      { op: "explode", ids: ["base", "cap"], factor: 0.5, durationMs: 1400 },
      { op: "inspect", targets: ["base", "cap"] },
    ],
  }));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const cues = parsed.proposal.commands.filter(c => c.op === "cue_capture");
  assert.equal(cues.length, 2);
  assert.equal(cues[0]?.id, "assembled");
  assert.equal(cues[1]?.id, "exploded");
  const transforms = parsed.proposal.commands.filter(c => c.op === "transform");
  assert.equal(transforms.length, 2);
  assert.deepEqual(transforms[0]?.position, [0, -1.5, 0]);
  assert.deepEqual(transforms[1]?.position, [0, 1.5, 0]);
});

test("CoachPreview flags targets that fly outside the frame during mid-animation", async () => {
  await tempSession(async (studio) => {
    let learner!: LearnerCoach;
    learner = new LearnerCoach(studio, () => {}, (draft) => {
      queueMicrotask(() => {
        learner.reportPreview({
          id: draft.id,
          midframe: { hidden: [], outside: ["beam"] },
          view: {
            revision: draft.scene.revision,
            mode: "edit",
            selectedId: null,
            views: [{
              width: 800,
              height: 600,
              camera: draft.scene.camera,
              objects: [{ id: "beam", state: "visible" }],
              inspection: {
                targets: ["beam"],
                action: "unchanged",
                before: [],
                remaining: [],
                samples: [{ id: "beam", tested: 6, clear: 6 }],
              },
            }],
          },
        });
      });
      return true;
    });

    const pending = (await learner.ask("Animate beam")).pending!;
    const preview = await learner.preview({
      turnId: pending.id,
      baseRevision: 0,
      text: "Moving beam.",
      commands: [
        { op: "add", object: { id: "beam", label: "Beam", position: [0, 0, 0], geometry: { kind: "box", size: [4, 0.4, 0.4] } } },
        { op: "inspect", targets: ["beam"] },
      ],
    });
    assert.equal(preview.status, "review");
    assert.match(preview.message, /beam outside mid-animation/);
    await learner.close();
  });
});

test("LiveCoach delegates to native MCP session when configured and reports incomplete turns cleanly", async () => {
  await tempSession(async (studio) => {
    const learner = new LearnerCoach(studio);
    let callCount = 0;
    const coach = new LiveCoach(
      learner,
      studio,
      async () => { throw new Error("Should not call JSON generator in MCP mode"); },
      async () => {
        callCount++;
        const pending = learner.snapshot().pending!;
        if (callCount === 1) {
          await learner.respond({
            turnId: pending.id,
            baseRevision: 0,
            text: "Published via native MCP.",
            commands: [{ op: "add", object: { id: "wall", label: "Wall", position: [0, 0, 0], geometry: { kind: "box", size: [1, 2, 1] } } }],
          });
        }
        return { response: "done", tokens: 120, toolCalls: 3, warm: callCount > 1 };
      },
    );
    const waitIdle = async () => {
      for (let i = 0; i < 40 && learner.snapshot().pending; i++) await wait(15);
    };
    await coach.ask("Show a wall");
    await waitIdle();
    assert.equal(studio.snapshot().objects[0]?.id, "wall");
    assert.ok(coach.diagnostics().some(d => d.stage === "mcp-presented" && d.detail.includes("tools=3")));

    // Second turn: MCP finishes without calling coach_present/coach_respond -> clean failure
    await coach.ask("Follow-up without present");
    await waitIdle();
    assert.match(learner.snapshot().failure ?? "", /without publishing a view/);
    assert.ok(coach.diagnostics().some(d => d.stage === "mcp-incomplete"));
    await learner.close();
  });
});

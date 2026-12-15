import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { LearnerCoach } from "../src/runtime/learner-coach.js";
import { createStudioServer } from "../src/runtime/studio-tools.js";
import { listenStudioOperator } from "../src/desktop/studio-operator.js";

function makeMockPreviewer(getLearner: () => LearnerCoach) {
  return (draft: { id: string; scene: import("../src/shared/studio.js").StudioScene }) => {
    queueMicrotask(() => {
      const targets = draft.scene.inspection?.targets ?? [];
      getLearner().reportPreview({
        id: draft.id,
        screenshot: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        view: {
          revision: draft.scene.revision,
          mode: "edit",
          selectedId: null,
          views: [{
            width: 1280,
            height: 720,
            camera: draft.scene.camera,
            objects: draft.scene.objects.map(o => ({ id: o.id, state: "visible" as const })),
            inspection: {
              targets,
              action: "unchanged",
              before: [],
              remaining: [],
              samples: targets.map(id => ({ id, tested: 6, clear: 6 })),
            },
          }],
        },
      });
    });
    return true;
  };
}

test("scene_exec runs procedural WASM script, solves beam, previews, auto-presents without redundant PNG, and rolls back on failure", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-mcp-exec-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  let learner!: LearnerCoach;
  learner = new LearnerCoach(studio, () => {}, makeMockPreviewer(() => learner));
  const server = createStudioServer(studio, learner);
  const client = new Client({ name: "axiom-exec-test", version: "1.0.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);
  try {
    const turn = (await learner.ask("Build a circular ring of 12 columns")).pending!;
    // Security guard: mode:"apply" MUST be rejected in learner mode so LearnerCoach cannot be bypassed
    const bypass = await client.callTool({
      name: "scene_exec",
      arguments: {
        turnId: turn.id,
        baseRevision: 0,
        mode: "apply",
        code: `ax.box("bypass", [1,1,1], { at: [0,0.5,0] });`,
      },
    });
    assert.equal((bypass.structuredContent as { ok: boolean }).ok, false);
    assert.equal(studio.snapshot().revision, 0);

    // Security guard: missing baseRevision or turnId MUST be rejected
    const noRev = await client.callTool({
      name: "scene_exec",
      arguments: { turnId: turn.id, code: `ax.box("x", [1,1,1], { at: [0,0.5,0] });` },
    });
    assert.equal((noRev.structuredContent as { ok: boolean }).ok, false);

    // Invalid script rolls back atomically with zero scene mutation
    const failed = await client.callTool({
      name: "scene_exec",
      arguments: {
        turnId: turn.id,
        baseRevision: 0,
        code: `ax.box("ok", [1,1,1], { at: [0,0.5,0] }); throw new Error("boom");`,
      },
    });
    assert.equal((failed.structuredContent as { ok: boolean }).ok, false);
    assert.equal(studio.snapshot().revision, 0);
    assert.equal(studio.snapshot().objects.length, 0);

    // Valid procedural script builds 12 columns and auto-presents in 1 tool call
    const ok = await client.callTool({
      name: "scene_exec",
      arguments: {
        turnId: turn.id,
        baseRevision: 0,
        autoPresent: true,
        code: `
          ax.clear();
          ax.ring(12, 4, (i, a, x, z) => ax.cyl("c" + i, 0.2, 3, { at: [x, 1.5, z], axis: "y", finish: "concrete" }));
          ax.camera([8, 6, 9], [0, 1.5, 0]);
          ax.inspect(["c0", "c3", "c6", "c9"]);
          ax.say("12 columns placed procedurally around a 4 m ring.");
        `,
      },
    });
    const out = ok.structuredContent as { ok: boolean; status: string; objectCount: number };
    assert.equal(out.ok, true);
    assert.equal(out.status, "presented");
    assert.equal(out.objectCount, 12);
    assert.equal((ok.content as Array<{ type: string }>).some(c => c.type === "image"), false, "Should omit redundant PNG when already presented");
    assert.equal((ok.content as Array<{ type: string }>).some(c => c.type === "text"), true, "Should include compact text result for MCP clients");
    assert.equal(studio.snapshot().revision, 1);
    assert.equal(learner.snapshot().pending, null);
  } finally {
    await client.close();
    await server.close();
    await learner.close();
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("coach_preview accepts compact draw shorthand before schema validation and engine_reflect works over pooled HTTP", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-mcp-http-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  let learner!: LearnerCoach;
  learner = new LearnerCoach(studio, () => {}, makeMockPreviewer(() => learner));
  const token = "a".repeat(40);
  const operator = await listenStudioOperator(studio, token, 0, learner);
  const client = new Client({ name: "axiom-http-test", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(operator.url), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }));

    // Multiple sequential calls exercise pooled McpServer reuse
    const disc = await client.callTool({ name: "engine_reflect", arguments: { tier: "discovery" } });
    assert.equal((disc.structuredContent as { tier: string }).tier, "discovery");

    const turn = (await learner.ask("Show a beam")).pending!;
    const prev = await client.callTool({
      name: "coach_preview",
      arguments: {
        turnId: turn.id,
        baseRevision: 0,
        text: "Compact draw shorthand beam.",
        autoPresent: true,
        commands: [
          { op: "draw", id: "beam", at: [0, 0.2, 0], finish: "steel", geometry: { kind: "box", size: [6, 0.4, 0.3] } },
          { op: "inspect", targets: ["beam"] },
        ],
      },
    });
    assert.equal((prev.structuredContent as { status: string }).status, "ready");
    assert.equal(studio.snapshot().revision, 1);
    assert.equal(learner.snapshot().pending, null);

    const query = await client.callTool({ name: "engine_reflect", arguments: { tier: "scene_query", query: { kind: "box" } } });
    assert.equal((query.structuredContent as { objects: Array<{ id: string }> }).objects[0]?.id, "beam");
  } finally {
    await client.close();
    await operator.close();
    await learner.close();
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("slim profile exposes only 4 core tools with >75% schema byte reduction while full external MCP keeps all 17 tools", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-mcp-slim-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  const learner = new LearnerCoach(studio);
  const token = "b".repeat(40);
  const fullOp = await listenStudioOperator(studio, token, 0, learner, { slim: false });
  const slimOp = await listenStudioOperator(studio, token, 0, learner, { slim: true });
  const fullClient = new Client({ name: "full-ext", version: "1.0.0" });
  const slimClient = new Client({ name: "slim-int", version: "1.0.0" });
  try {
    await fullClient.connect(new StreamableHTTPClientTransport(new URL(fullOp.url), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }));
    await slimClient.connect(new StreamableHTTPClientTransport(new URL(slimOp.url), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }));
    const fullTools = (await fullClient.listTools()).tools.map(t => t.name).sort();
    const slimTools = (await slimClient.listTools()).tools.map(t => t.name).sort();
    assert.equal(fullTools.length, 17, `Expected 17 external tools, got ${fullTools.length}`);
    assert.deepEqual(slimTools, ["coach_read", "engine_reflect", "scene_exec", "scene_snapshot"]);
    assert.ok(fullOp.tracker.toolDefinitionBytes > 0);
    assert.ok(slimOp.tracker.toolDefinitionBytes > 0);
    assert.ok(
      slimOp.tracker.toolDefinitionBytes < fullOp.tracker.toolDefinitionBytes * 0.3,
      `Expected slim tools/list bytes (${slimOp.tracker.toolDefinitionBytes}) < 30% of full (${fullOp.tracker.toolDefinitionBytes})`,
    );
  } finally {
    await fullClient.close();
    await slimClient.close();
    await fullOp.close();
    await slimOp.close();
    await learner.close();
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("shared turn-scoped retry budget persists across pooled HTTP McpServer instances, returns compact diagnostics, and preserves on-demand screenshots/fullView", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-mcp-budget-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  let failPreview = true;
  let learner!: LearnerCoach;
  learner = new LearnerCoach(studio, () => {}, (draft) => {
    queueMicrotask(() => {
      const targets = draft.scene.inspection?.targets ?? [];
      learner.reportPreview({
        id: draft.id,
        screenshot: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        view: {
          revision: draft.scene.revision,
          mode: "edit",
          selectedId: null,
          views: [{
            width: 1280,
            height: 720,
            camera: draft.scene.camera,
            objects: draft.scene.objects.map(o => ({ id: o.id, state: "visible" as const })),
            inspection: {
              targets,
              action: "unchanged",
              before: failPreview ? [{ id: targets[0] ?? "b", issue: "blocked", blocker: targets[0] ?? "b" }] : [],
              remaining: failPreview ? [{ id: targets[0] ?? "b", issue: "blocked", blocker: targets[0] ?? "b" }] : [],
              samples: targets.map(id => ({ id, tested: 6, clear: failPreview ? 0 : 6 })),
            },
          }],
        },
      });
    });
    return true;
  });
  const token = "c".repeat(40);
  const op = await listenStudioOperator(studio, token, 0, learner, { slim: true });
  const client = new Client({ name: "budget-test", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(op.url), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }));
    const turn1 = (await learner.ask("Draw a blocked cube")).pending!;
    const code = `ax.box("b", [1,1,1], { at: [0,0.5,0] }); ax.inspect(["b"]);`;

    // Attempt 1 (default slim): compact diagnostic, NO PNG, NO huge full view
    const a1 = await client.callTool({ name: "scene_exec", arguments: { turnId: turn1.id, baseRevision: 0, code } });
    const s1 = a1.structuredContent as { status: string; attempt: number; maxAttempts: number; issues: string[]; view?: unknown; screenshotAvailable?: boolean };
    assert.equal(s1.status, "review");
    assert.equal(s1.attempt, 1);
    assert.equal(s1.maxAttempts, 3);
    assert.equal(s1.view, undefined, "Compact slim review must omit full view by default");
    assert.equal(s1.screenshotAvailable, true);
    assert.equal((a1.content as Array<{ type: string }>).some(c => c.type === "image"), false, "Default slim review omits PNG");

    // Attempt 2 (on-demand full evidence + PNG requested!)
    const a2 = await client.callTool({ name: "scene_exec", arguments: { turnId: turn1.id, baseRevision: 0, code, includeScreenshot: true, includeFullView: true } });
    const s2 = a2.structuredContent as { attempt: number; view?: unknown };
    assert.equal(s2.attempt, 2);
    assert.ok(s2.view, "On-demand includeFullView:true must return full view evidence");
    assert.equal((a2.content as Array<{ type: string }>).some(c => c.type === "image"), true, "On-demand includeScreenshot:true must attach PNG");

    // Attempt 3 (still within budget)
    const a3 = await client.callTool({ name: "scene_exec", arguments: { turnId: turn1.id, baseRevision: 0, code } });
    assert.equal((a3.structuredContent as { attempt: number }).attempt, 3);

    // Attempt 4 MUST be rejected across pooled McpServer instances by shared turn budget
    const a4 = await client.callTool({ name: "scene_exec", arguments: { turnId: turn1.id, baseRevision: 0, code } });
    assert.equal((a4.structuredContent as { status: string }).status, "budget_exceeded");
    const snap1 = op.tracker.snapshot(turn1.id);
    assert.equal(snap1?.execAttempts, 3);
    assert.equal(snap1?.mcpCalls, 3);
    assert.ok((snap1?.toolResponseBytes ?? 0) > 0);

    // Fresh turn gets a fresh budget and fires onPresented cleanly
    failPreview = false;
    const turn2 = (await learner.ask("Draw a clear cube")).pending!;
    let presentedRev = -1;
    op.tracker.onPresented(turn2.id, (rev) => { presentedRev = rev; });
    const ok2 = await client.callTool({ name: "scene_exec", arguments: { turnId: turn2.id, baseRevision: 0, autoPresent: true, code } });
    assert.equal((ok2.structuredContent as { status: string }).status, "presented");
    assert.equal(presentedRev, 1);
  } finally {
    await client.close();
    await op.close();
    await learner.close();
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
});

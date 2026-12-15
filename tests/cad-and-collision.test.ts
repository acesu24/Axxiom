import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { generatedGeometry } from "../src/shared/procedural.js";
import { solidTriangles } from "../src/shared/studio-solids.js";
import { importAsciiMesh } from "../src/shared/mesh-import.js";
import { applyStudioCommands, blankStudio } from "../src/shared/studio-engine.js";
import { studioRequestSchema } from "../src/shared/studio.js";
import { detectCollisions } from "../src/runtime/scene-measure.js";
import { verifyProposal } from "../src/runtime/scene-verification.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { LearnerCoach } from "../src/runtime/learner-coach.js";
import { createStudioServer } from "../src/runtime/studio-tools.js";

test("multi-primitive CSG Boolean chain evaluates 3+ operands (plate minus two bolt holes)", () => {
  const result = generatedGeometry({
    kind: "generated",
    recipe: {
      type: "boolean",
      operation: "difference",
      left: { center: [0, 0, 0], shape: { type: "box", size: [4, 2, 0.4] } },
      right: { center: [-1, 0, 0], shape: { type: "cylinder", radius: 0.3, length: 1 } },
      steps: [
        { operation: "difference", operand: { center: [1, 0, 0], shape: { type: "cylinder", radius: 0.3, length: 1 } } },
      ],
    },
  });
  assert.ok(result.points.length > 50);
  assert.ok(result.faces.length > 50);
});

test("solidTriangles infers a solid cap when cutting a closed triangle mesh", () => {
  // Closed unit cube mesh (8 vertices, 12 triangles)
  const vertices: [number, number, number][] = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ];
  const faces: [number, number, number][] = [
    [0, 2, 1], [0, 3, 2],
    [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4],
    [2, 3, 7], [2, 7, 6],
    [0, 4, 7], [0, 7, 3],
    [1, 2, 6], [1, 6, 5],
  ];
  const cut = solidTriangles({ kind: "mesh", vertices, faces }, { axis: "y", offset: 0, keep: "negative" });
  assert.ok(cut.shell.length > 0);
  assert.ok(cut.section.length >= 18, "Expected at least 2 cap triangles (18 floats) for square section");
});

test("importAsciiMesh parses ASCII OBJ and STL into centered, validated AXIOM meshes", () => {
  const obj = [
    "# Simple pyramid",
    "v 0 0 0",
    "v 2 0 0",
    "v 2 0 2",
    "v 0 0 2",
    "v 1 2 1",
    "f 1 2 3 4",
    "f 1 2 5",
    "f 2 3 5",
    "f 3 4 5",
    "f 4 1 5",
  ].join("\n");
  const parsedObj = importAsciiMesh({ format: "obj", source: obj, scale: 0.5, center: true });
  assert.equal(parsedObj.kind, "mesh");
  assert.equal(parsedObj.vertexCount, 5);
  assert.equal(parsedObj.faceCount, 6);
  assert.deepEqual(parsedObj.sizeM, [1, 1, 1]);

  const stl = [
    "solid tri",
    "  facet normal 0 0 1",
    "    outer loop",
    "      vertex 0 0 0",
    "      vertex 2 0 0",
    "      vertex 0 2 0",
    "    endloop",
    "  endfacet",
    "endsolid tri",
  ].join("\n");
  const parsedStl = importAsciiMesh({ format: "stl", source: stl, scale: 1, center: true });
  assert.equal(parsedStl.vertexCount, 3);
  assert.equal(parsedStl.faceCount, 1);
});

test("3D collision detection catches penetrating solids and rejects animated mid-motion collisions", () => {
  const req = (baseRevision: number, commands: unknown[]) => studioRequestSchema.parse({ baseRevision, commands });
  // Static overlapping opaque boxes
  const overlapping = applyStudioCommands(blankStudio(), req(0, [
    { op: "add", object: { id: "a", label: "A", position: [0, 0, 0], geometry: { kind: "box", size: [2, 2, 2] } } },
    { op: "add", object: { id: "b", label: "B", position: [1, 0, 0], geometry: { kind: "box", size: [2, 2, 2] } } },
    { op: "add", object: { id: "glass", label: "Glass", position: [0, 0, 0], opacity: 0.4, geometry: { kind: "box", size: [4, 4, 4] } } },
  ]));
  const hits = detectCollisions(overlapping);
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.a, "a");
  assert.equal(hits[0]?.b, "b");
  assert.equal(hits[0]?.penetrationM, 1);

  // Animated block passing straight through a stationary pillar mid-motion
  const animated = verifyProposal(blankStudio(), req(0, [
    { op: "add", object: { id: "pillar", label: "Pillar", position: [0, 0, 0], geometry: { kind: "box", size: [1, 2, 1] } } },
    { op: "add", object: { id: "slider", label: "Slider", position: [-4, 0, 0], geometry: { kind: "box", size: [1, 1, 1] } } },
    { op: "cue_capture", id: "start", label: "Start", durationMs: 400 },
    { op: "transform", id: "slider", position: [4, 0, 0] },
    { op: "cue_capture", id: "end", label: "End", durationMs: 1200 },
  ]));
  assert.equal(animated.report.ok, false);
  assert.match(animated.report.message, /Animated collision between pillar and slider/);
});

test("MCP coach_read returns PDF attachments as resource blobs and coach_preview supports autoPresent", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-pdf-mcp-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  let learner!: LearnerCoach;
  learner = new LearnerCoach(studio, () => {}, (draft) => {
    queueMicrotask(() => {
      learner.reportPreview({
        id: draft.id,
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
  const server = createStudioServer(studio, learner);
  const client = new Client({ name: "axiom-pdf-test", version: "0.1.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);
  try {
    const fakePdfBase64 = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n").toString("base64");
    const pending = (await learner.ask({
      question: "Reconstruct problem 1 from this PDF",
      attachment: { name: "margallos-2026.pdf", mimeType: "application/pdf", dataBase64: fakePdfBase64 },
    })).pending!;

    const read = await client.callTool({ name: "coach_read", arguments: { includeContext: true } });
    const content = read.content as Array<{ type: string; resource?: { mimeType: string; blob: string } }>;
    assert.equal(content[0]?.type, "resource");
    assert.equal(content[0]?.resource?.mimeType, "application/pdf");
    assert.equal(content[0]?.resource?.blob, fakePdfBase64);

    // One-shot coach_preview with autoPresent: true immediately commits the scene!
    const preview = await client.callTool({
      name: "coach_preview",
      arguments: {
        turnId: pending.id,
        baseRevision: 0,
        text: "Auto-presented beam.",
        autoPresent: true,
        commands: [
          { op: "add", object: { id: "beam", label: "Beam", position: [0, 0, 0], geometry: { kind: "box", size: [4, 0.4, 0.4] } } },
          { op: "inspect", targets: ["beam"] },
        ],
      },
    });
    assert.equal((preview.structuredContent as { status: string }).status, "ready");
    assert.equal(studio.snapshot().revision, 1);
    assert.equal(learner.snapshot().pending, null);
    assert.equal(learner.snapshot().reply?.text, "Auto-presented beam.");
  } finally {
    await client.close();
    await server.close();
    await learner.close();
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
});

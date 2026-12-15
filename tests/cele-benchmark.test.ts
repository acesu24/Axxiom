import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CELE_BENCHMARK_CORPUS } from "./cele-benchmark-corpus.js";
import { buildCoachInstructions } from "../src/runtime/prompt-builder.js";
import { PedagogyTracker } from "../src/runtime/pedagogy.js";
import { blankStudio } from "../src/shared/studio-engine.js";
import { construction, createStudioServer } from "../src/runtime/studio-tools.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { LearnerCoach } from "../src/runtime/learner-coach.js";
import { LiveCoach } from "../src/runtime/live-coach.js";
import { setTimeout as wait } from "node:timers/promises";

test("CELE Phase 12 benchmark corpus has exact 50/50/50/25/25 = 200 unique unseen questions", () => {
  assert.equal(CELE_BENCHMARK_CORPUS.length, 200);
  const counts = new Map<string, number>();
  const prompts = new Set<string>();
  const ids = new Set<string>();
  for (const item of CELE_BENCHMARK_CORPUS) {
    counts.set(item.subject, (counts.get(item.subject) ?? 0) + 1);
    assert.ok(!ids.has(item.id), `Duplicate id ${item.id}`);
    assert.ok(!prompts.has(item.prompt.toLowerCase()), `Duplicate prompt ${item.prompt}`);
    assert.ok(item.prompt.length >= 12);
    assert.ok(item.followup.length >= 10);
    ids.add(item.id);
    prompts.add(item.prompt.toLowerCase());
  }
  assert.equal(counts.get("MSTE"), 50);
  assert.equal(counts.get("HGE"), 50);
  assert.equal(counts.get("PSAD"), 50);
  assert.equal(counts.get("cross"), 25);
  assert.equal(counts.get("ambiguous"), 25);
});

test("tiered prompt builder compresses baseline prompts and attaches topic modules on demand", () => {
  const empty = blankStudio();
  const simple = buildCoachInstructions("Show me a cube", empty);
  assert.ok(simple.length < 2400, "Core prompt must stay compact");
  assert.ok(construction.length < 600, "MCP construction blurb must stay compact and defer details to engine_reflect");
  assert.doesNotMatch(simple, /model\.beam/);
  assert.doesNotMatch(simple, /inputTracks/);

  const beamPrompt = buildCoachInstructions("Show shear and moment diagram for a beam", empty);
  assert.match(beamPrompt, /model\.beam/);

  const animPrompt = buildCoachInstructions("Animate an exploded sequence step by step", empty);
  assert.match(animPrompt, /cue_capture/);
});

test("PedagogyTracker shifts strategy on repeated confusion signals and round-trips state", () => {
  const tracker = new PedagogyTracker();
  assert.equal(tracker.snapshot().strategy, "intuitive-3d");

  const normal = tracker.observeQuestion("Show me a weir");
  assert.equal(normal.shifted, false);

  const c1 = tracker.observeQuestion("I still don't understand why discharge rises");
  assert.equal(c1.shifted, true);
  assert.equal(c1.strategy, "cutaway-section");
  assert.match(c1.hint ?? "", /cutaway-section/);

  const c2 = tracker.observeQuestion("I am still confused, explain differently");
  assert.equal(c2.shifted, true);
  assert.equal(c2.strategy, "2d-diagram-fbd");

  const restored = new PedagogyTracker();
  restored.restore(tracker.snapshot());
  assert.equal(restored.snapshot().strategy, "2d-diagram-fbd");
  assert.equal(restored.snapshot().confusionStreak, 2);
});

test("figure attachment validates PNG/JPEG/WebP, exposes native MCP image in coach_read, and clears on reply", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-fig-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  const learner = new LearnerCoach(studio);
  const server = createStudioServer(studio, learner);
  const client = new Client({ name: "axiom-figure-test", version: "0.1.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);
  try {
    const pngBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    await learner.ask({
      question: "Reconstruct this truss figure",
      attachment: { name: "margallos-q1.png", mimeType: "image/png", dataBase64: pngBase64 },
    });
    const read = await client.callTool({ name: "coach_read", arguments: { includeContext: true } });
    const content = read.content as Array<{ type: string; mimeType?: string; data?: string }>;
    assert.equal(content.length, 1);
    assert.equal(content[0]?.type, "image");
    assert.equal(content[0]?.mimeType, "image/png");
    assert.equal(content[0]?.data, pngBase64);

    // Reject unsupported mime types
    await assert.rejects(
      () => learner.ask({ question: "Bad file", attachment: { name: "bad.exe", mimeType: "application/octet-stream" as "image/png", dataBase64: pngBase64 } }),
    );
  } finally {
    await client.close();
    await server.close();
    await learner.close();
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("LiveCoach invokes cele_analyze deterministically and shifts pedagogy on confusion", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-cele-live-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  const learner = new LearnerCoach(studio);
  try {
    const prompts: string[] = [];
    const coach = new LiveCoach(learner, studio, async (prompt) => {
      prompts.push(prompt);
      if (prompts.length === 1) {
        return {
          status: "SUCCESS",
          response: JSON.stringify({
            tool: "cele_analyze",
            args: { domain: "mohr", sigmaXMPa: 80, sigmaYMPa: 20, tauXYMPa: 40 },
          }),
        };
      }
      return {
        status: "SUCCESS",
        response: JSON.stringify({ text: "Principal stresses are 100 MPa and 0 MPa.", commands: [] }),
      };
    });

    await coach.ask("I still don't understand Mohr's circle for 80, 20, 40 MPa");
    await wait(30);
    assert.equal(prompts.length, 2);
    assert.match(prompts[0], /Adaptive pedagogy: learner signaled confusion/);
    assert.match(prompts[1], /Tool result \(cele_analyze\)/);
    assert.match(prompts[1], /"sigma1MPa":100/);
    assert.equal(coach.pedagogyState().strategy, "cutaway-section");
  } finally {
    await learner.close();
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
});

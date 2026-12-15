import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { PedagogyTracker, classifyTopic } from "../src/runtime/pedagogy.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { LearnerCoach } from "../src/runtime/learner-coach.js";
import { LiveCoach } from "../src/runtime/live-coach.js";

test("PedagogyTracker classifies CELE domains, adapts strategies on confusion, and tracks misconceptions & mastery", () => {
  assert.deepEqual(classifyTopic("Why does a simply supported beam bend?"), { concept: "beam-bending", domain: "PSAD" });
  assert.deepEqual(classifyTopic("Show a hydraulic jump in an open channel"), { concept: "open-channel", domain: "HGE" });
  assert.deepEqual(classifyTopic("Visualize a simple circular curve tangent"), { concept: "surveying-curves", domain: "MSTE" });

  const tracker = new PedagogyTracker();
  const t1 = tracker.observeQuestion("Why does a beam bend under load?");
  assert.equal(t1.concept, "beam-bending");
  assert.equal(t1.strategy, "intuitive-3d");
  assert.equal(t1.signal, "normal");

  const t2 = tracker.observeQuestion("I still don't understand");
  assert.equal(t2.shifted, true);
  assert.equal(t2.concept, "beam-bending");
  assert.equal(t2.strategy, "cutaway-section");
  assert.equal(t2.depth, "intuitive");
  assert.match(t2.hint ?? "", /cutaway-section/);

  const t3 = tracker.observeQuestion("I thought tension is on the top of a simply supported beam?");
  assert.equal(t3.signal, "misconception");
  assert.match(t3.hint ?? "", /counter-experiment/);

  const t4 = tracker.observeQuestion("Can you derive the bending formula mathematically?");
  assert.equal(t4.signal, "deeper");
  assert.equal(t4.strategy, "step-by-step-derivation");
  assert.equal(t4.depth, "rigorous");

  const t5 = tracker.observeQuestion("Quiz me on this");
  assert.equal(t5.signal, "diagnostic");
  assert.match(t5.hint ?? "", /diagnostic check/);

  const t6 = tracker.observeQuestion("Oh I see, got it!");
  assert.equal(t6.signal, "mastery");
  const snap = tracker.snapshot();
  const beamTopic = snap.topics.find(t => t.concept === "beam-bending");
  assert.ok(beamTopic);
  assert.equal(beamTopic.mastery, "confident");
  assert.equal(beamTopic.confusions, 1);
  assert.equal(beamTopic.misconceptions.length, 1);
});

test("Learner mastery and misconceptions persist across StudioSession restarts and hydrate LiveCoach", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-pedagogy-"));
  const file = join(dir, "scene.json");
  try {
    const s1 = new StudioSession(file);
    await s1.apply({ baseRevision: 0, commands: [{ op: "add", object: { id: "b", label: "Beam", geometry: { kind: "box", size: [4, 0.4, 0.3] } } }] });
    const l1 = new LearnerCoach(s1);
    const c1 = new LiveCoach(l1, s1, async () => ({ status: "SUCCESS", response: JSON.stringify({ text: "ok", commands: [] }) }));
    await c1.ask("Explain beam bending");
    await wait(20);
    await c1.ask("I still don't understand");
    await wait(20);
    await s1.close();

    const s2 = new StudioSession(file);
    await s2.restore();
    const l2 = new LearnerCoach(s2);
    const c2 = new LiveCoach(l2, s2, async () => ({ status: "SUCCESS", response: JSON.stringify({ text: "ok", commands: [] }) }));
    const restored = c2.pedagogyState();
    assert.equal(restored.strategy, "cutaway-section");
    assert.equal(restored.activeConcept, "beam-bending");
    assert.equal(restored.topics.find(t => t.concept === "beam-bending")?.mastery, "struggling");
    await s2.close();
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  }
});

test("LiveCoach normalizes natural beam_analyze aliases on first tool call without schema waste", async () => {
  const studio = new StudioSession("unused.json");
  const learner = new LearnerCoach(studio);
  const prompts: string[] = [];
  const coach = new LiveCoach(learner, studio, async prompt => {
    prompts.push(prompt);
    if (prompts.length === 1) {
      return {
        status: "SUCCESS",
        response: JSON.stringify({
          tool: "beam_analyze",
          args: { span: 8, loads: [{ kind: "point", x: 3, force: 40 }] },
        }),
      };
    }
    return { status: "SUCCESS", response: JSON.stringify({ text: "RA=25 kN, RB=15 kN, Mmax=75 kN·m", commands: [] }) };
  });
  await coach.ask("Solve an 8 m beam with 40 kN at 3 m");
  await wait(25);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /"left":25/);
  assert.match(prompts[1], /"right":15/);
  assert.match(prompts[1], /"valueKNm":75/);
  assert.equal(learner.snapshot().reply?.text, "RA=25 kN, RB=15 kN, Mmax=75 kN·m");
});

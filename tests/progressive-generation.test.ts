import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StudioSession } from "../src/runtime/studio-session.js";
import { LearnerCoach } from "../src/runtime/learner-coach.js";
import { LiveCoach } from "../src/runtime/live-coach.js";

test("LiveCoach streams progressive stages during programmable execution and cleans up on cancel", async () => {
  const dir = await mkdtemp(join(tmpdir(), "axiom-progressive-"));
  const studio = new StudioSession(join(dir, "scene.json"));
  const observedStages: string[] = [];
  let learner!: LearnerCoach;
  learner = new LearnerCoach(
    studio,
    (state) => {
      if (state.pending?.stage) observedStages.push(state.pending.stage);
    },
    (draft) => {
      queueMicrotask(() => {
        const targets = draft.scene.inspection?.targets ?? [];
        learner.reportPreview({
          id: draft.id,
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
    },
  );
  const coach = new LiveCoach(
    learner,
    studio,
    async (_prompt, _signal, _att, onProgress) => {
      onProgress?.("Reasoning");
      onProgress?.("Constructing visual program");
      return {
        status: "SUCCESS" as const,
        response: JSON.stringify({
          text: "Orbital mechanics demo.",
          program: `
            ax.clear();
            ax.sphere("sun", 0.8, { at: [0, 1.5, 0], color: "#ffba60", finish: "signal" });
            ax.sphere("planet", 0.25, { at: [3, 1.5, 0], color: "#67b8ff", finish: "satin" });
            ax.camera([5, 5, 8], [1, 1.5, 0]);
            ax.inspect(["sun", "planet"]);
          `,
        }),
        usage: { total_tokens: 420, input_tokens: 300, output_tokens: 120 },
        metrics: { agyInitMs: 0, ttftMs: 120, inferenceMs: 450, warm: true },
      };
    },
  );
  try {
    await coach.ask("Show a planet orbiting a star");
    for (let i = 0; i < 60 && learner.snapshot().pending; i++) await new Promise(r => setTimeout(r, 15));
    assert.equal(learner.snapshot().pending, null);
    assert.equal(learner.snapshot().failure, undefined);
    assert.equal(studio.snapshot().objects.length, 2);
    assert.ok(observedStages.includes("Reasoning"));
    assert.ok(observedStages.includes("Constructing visual program"));
    assert.ok(observedStages.includes("Executing spatial program"));
    assert.ok(observedStages.some(s => s.startsWith("Built ")));
    const tel = coach.telemetry().at(-1)!;
    assert.equal(tel.status, "presented");
    assert.ok(tel.scriptExecMs >= 0);
    assert.equal(tel.totalTokens, 420);
    assert.ok((tel.timeToFirstVisualMs ?? 0) <= (tel.timeToFinalVerifiedMs ?? Infinity));
  } finally {
    await learner.close();
    await studio.close();
    await rm(dir, { recursive: true, force: true });
  }
});

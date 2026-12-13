import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout } from "node:timers/promises";
import type { AgentRuntime, TutorAnswer } from "../src/runtime/agent-runtime.js";
import { CheckpointStore } from "../src/runtime/checkpoint.js";
import { LessonDirector } from "../src/runtime/director.js";
import { MockRuntime } from "../src/runtime/mock.js";

async function eventually(check: () => boolean) {
  for (let attempt = 0; attempt < 300; attempt++) {
    if (check()) return;
    await setTimeout(10);
  }
  assert.fail("Session did not reach the expected state");
}

test("lesson, misconception, direct interaction and restart share one scene checkpoint", async () => {
  const directory = await mkdtemp(join(tmpdir(), "axiom-session-"));
  const store = new CheckpointStore(join(directory, "session.json"));
  const lesson = new LessonDirector(new MockRuntime(), store, () => undefined);
  try {
    await lesson.restore();
    lesson.send("Teach me the parallel axis theorem");
    await eventually(() => lesson.snapshot().scene?.revision === 1);
    assert.equal(lesson.snapshot().prompt.length > 0, true);
    lesson.send("I think the transfer is linear, it will double");
    await eventually(() => lesson.snapshot().scene?.revision === 2);
    assert.match(lesson.snapshot().misconception, /linearly/);
    assert.equal(lesson.snapshot().scene?.camera, "front");
    await Promise.all([lesson.setDistance(0.25), lesson.setDistance(-0.1)]);
    assert.equal(lesson.snapshot().scene?.section.distanceM, -0.1);
    await store.flush();
    const resumed = new LessonDirector(new MockRuntime(), store, () => undefined);
    try {
      await resumed.restore();
      assert.deepEqual(resumed.snapshot(), lesson.snapshot());
      assert.equal((await store.read())?.recent.length, 2);
    } finally {
      await resumed.close();
    }
  } finally {
    await lesson.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("a superseded or stopped provider cannot commit a late scene", async () => {
  const directory = await mkdtemp(join(tmpdir(), "axiom-turn-"));
  const store = new CheckpointStore(join(directory, "session.json"));
  const pending: ((answer: TutorAnswer) => void)[] = [];
  const ignoringAbort: AgentRuntime = {
    provider: "mock",
    generate: () => new Promise(resolve => pending.push(resolve)),
  };
  const answer = (text: string): TutorAnswer => ({
    beat: { headline: "", text, prompt: "", misconception: "", scene: null },
  });
  const lesson = new LessonDirector(ignoringAbort, store, () => undefined);
  try {
    lesson.send("first");
    lesson.send("second");
    pending[1](answer("second answer"));
    await eventually(() => lesson.snapshot().text === "second answer");
    pending[0](answer("stale answer"));
    lesson.send("third");
    lesson.cancel();
    pending[2](answer("cancelled answer"));
    await lesson.close();
    assert.equal(lesson.snapshot().text, "second answer");
    assert.equal(lesson.snapshot().status, "stopped");
    assert.deepEqual((await store.read())?.recent, [{ student: "second", tutor: "second answer" }]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

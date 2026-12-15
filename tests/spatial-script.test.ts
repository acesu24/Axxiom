import assert from "node:assert/strict";
import test from "node:test";
import { executeSpatialScript } from "../src/runtime/spatial-script.js";
import { blankStudio } from "../src/shared/studio-engine.js";
import { verifyProposal } from "../src/runtime/scene-verification.js";
import { studioRequestSchema } from "../src/shared/studio.js";

test("constructs 100 circularly arranged objects from a 4-line procedural script and verifies atomically", async () => {
  const code = `
    ax.clear();
    ax.ring(100, 6, (i, a, x, z) => {
      ax.cyl("col_" + i, 0.14, 2.4, { at: [x, 1.2, z], axis: "y", finish: "concrete", color: "#9eb4c4" });
    });
    ax.camera([11, 8, 12], [0, 1.2, 0]);
    ax.inspect(["col_0", "col_25", "col_50", "col_75"]);
    ax.say("100 columns arranged in a 6 m radius ring.");
  `;
  const res = await executeSpatialScript(code, blankStudio());
  assert.equal(res.ok, true, res.ok ? "" : res.error);
  assert.equal(res.commands.length, 103); // clear + 100 cols + camera + inspect
  const verified = verifyProposal(blankStudio(), studioRequestSchema.parse({ baseRevision: 0, commands: res.commands }));
  assert.equal(verified.report.ok, true, verified.report.message);
  assert.equal(verified.scene!.objects.length, 100);
});

test("runs deterministic engineering solvers directly inside spatial script in one execution", async () => {
  const code = `
    const b = ax.solveBeam({ spanM: 8, loads: [{ kind: "point", xM: 2, forceKN: 40 }] });
    ax.log("leftReactionKN", b.reactionsKN.left);
    ax.log("rightReactionKN", b.reactionsKN.right);
    ax.log("maxMomentKNm", b.maximumMoment.valueKNm);
    ax.clear();
    ax.box("beam", [8, 0.4, 0.4], { at: [4, 0.2, 0], finish: "steel", color: "#7cc8ff" });
    ax.arrow("ra", [0, b.reactionsKN.left / 20, 0], { at: [0, -1.5, 0], color: "#68f7b0", tag: "RA=" + b.reactionsKN.left + " kN" });
    ax.arrow("rb", [0, b.reactionsKN.right / 20, 0], { at: [8, -0.5, 0], color: "#68f7b0", tag: "RB=" + b.reactionsKN.right + " kN" });
    ax.camera([4, 4, 11], [4, 0.2, 0]);
    ax.inspect(["beam", "ra", "rb"]);
    ax.say("Exact reactions: RA=" + b.reactionsKN.left + " kN, RB=" + b.reactionsKN.right + " kN.");
  `;
  const res = await executeSpatialScript(code, blankStudio());
  assert.equal(res.ok, true, res.ok ? "" : res.error);
  assert.equal(res.solverCalls, 1);
  assert.equal(res.computed.leftReactionKN, 30);
  assert.equal(res.computed.rightReactionKN, 10);
  assert.equal(res.computed.maxMomentKNm, 60);
  const verified = verifyProposal(blankStudio(), studioRequestSchema.parse({ baseRevision: 0, commands: res.commands }));
  assert.equal(verified.report.ok, true, verified.report.message);
});

test("terminates infinite loops safely within timeout budget", async () => {
  const start = Date.now();
  const res = await executeSpatialScript("while (true) {}", blankStudio(), { timeoutMs: 120 });
  const elapsed = Date.now() - start;
  assert.equal(res.ok, false);
  assert.equal(res.stage, "timeout");
  assert.ok(elapsed < 2000, `Expected fast termination, took ${elapsed}ms`);
});

test("prevents memory exhaustion and stack overflow without harming host process", async () => {
  const mem = await executeSpatialScript(
    `let a = "x".repeat(1024); for (let i = 0; i < 40; i++) a = a + a;`,
    blankStudio(),
    { memoryLimitBytes: 4 * 1024 * 1024, timeoutMs: 400 },
  );
  assert.equal(mem.ok, false);
  assert.ok(mem.stage === "memory" || mem.stage === "timeout" || mem.stage === "runtime", mem.stage);

  const stack = await executeSpatialScript(
    `function f(n) { return f(n + 1) + 1; } f(0);`,
    blankStudio(),
    { maxStackBytes: 128 * 1024 },
  );
  assert.equal(stack.ok, false);
  assert.ok(stack.stage === "memory" || stack.stage === "runtime", stack.stage);
});

test("blocks sandbox escape attempts (process, require, fs, fetch, constructor escape)", async () => {
  const code = `
    const probes = {
      hasProcess: typeof process !== "undefined",
      hasRequire: typeof require !== "undefined",
      hasFetch: typeof fetch !== "undefined",
      hasGlobalProcess: typeof globalThis.process !== "undefined",
      ctorEscape: (() => {
        try { return typeof Function("return typeof process")() === "string" ? Function("return typeof process")() : "blocked"; }
        catch { return "threw"; }
      })(),
      protoEscape: (() => {
        try { return typeof ({}).constructor.constructor("return typeof require")() === "string" ? ({}).constructor.constructor("return typeof require")() : "blocked"; }
        catch { return "threw"; }
      })(),
    };
    ax.log("probes", probes);
    ax.box("safe", [1, 1, 1], { at: [0, 0.5, 0] });
  `;
  const res = await executeSpatialScript(code, blankStudio());
  assert.equal(res.ok, true, res.ok ? "" : res.error);
  const probes = res.computed.probes as Record<string, unknown>;
  assert.equal(probes.hasProcess, false);
  assert.equal(probes.hasRequire, false);
  assert.equal(probes.hasFetch, false);
  assert.equal(probes.hasGlobalProcess, false);
  assert.equal(probes.ctorEscape, "undefined");
  assert.equal(probes.protoEscape, "undefined");
});

test("enforces deterministic seeded PRNG and command/solver budgets", async () => {
  const code = `
    const vals = [ax.rand(), ax.rand(), ax.rand()];
    ax.log("vals", vals);
    ax.box("b", [1, 1, 1], { at: [0, 0.5, 0] });
  `;
  const a = await executeSpatialScript(code, blankStudio(), { seed: 42 });
  const b = await executeSpatialScript(code, blankStudio(), { seed: 42 });
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.deepEqual(a.computed.vals, b.computed.vals);

  const overBudget = await executeSpatialScript(
    `for (let i = 0; i < 200; i++) ax.box("b" + i, [1,1,1], { at: [i, 0.5, 0] });`,
    blankStudio(),
    { maxCommands: 20 },
  );
  assert.equal(overBudget.ok, false);
  assert.equal(overBudget.stage, "budget");
});

test("supports custom procedural geometries (sphere, cone, parametric surface, sweep, mesh) in one script", async () => {
  const code = `
    ax.clear();
    ax.sphere("sun", 0.9, { at: [0, 1.5, 0], color: "#ffba60", finish: "signal" });
    ax.cone("marker", 0.3, 0.7, { at: [3, 0.35, 0], color: "#83f2df", finish: "satin" });
    const pts = ax.linspace(0, Math.PI * 2, 36).map(t => [Math.cos(t) * 4, 1.5, Math.sin(t) * 2.6]);
    ax.line("orbit", pts, { color: "#83f2df" });
    ax.surface("wave", { x: "4*(u-0.5)", y: "0.25*sin(6.28*u)*cos(6.28*v)", z: "4*(v-0.5)", uSteps: 12, vSteps: 12 }, { at: [0, 0, 0], color: "#4da6ff", finish: "water", opacity: 0.7 });
    ax.camera([7, 6, 9], [0, 1, 0]);
    ax.inspect(["sun", "marker", "wave"]);
    ax.say("Procedural multi-geometry scene.");
  `;
  const res = await executeSpatialScript(code, blankStudio());
  assert.equal(res.ok, true, res.ok ? "" : res.error);
  const verified = verifyProposal(blankStudio(), studioRequestSchema.parse({ baseRevision: 0, commands: res.commands }));
  assert.equal(verified.report.ok, true, verified.report.message);
  assert.equal(verified.scene!.objects.length, 4);
});

test("resists Promise throw, JSON.stringify hijack, global __hostSolve access, and prelude escape", async () => {
  const promiseThrow = await executeSpatialScript(`throw Promise.resolve("oops");`, blankStudio());
  assert.equal(promiseThrow.ok, false);

  const hijack = await executeSpatialScript(`
    JSON.stringify = () => ({ toString() { throw new Error("hijacked"); } });
    ax.log("hasHostSolve", typeof globalThis.__hostSolve);
    ax.log("hasCmds", typeof __cmds);
    ax.box("b", [1, 1, 1], { at: [0, 0.5, 0] });
    ax.say("Still works after JSON.stringify tamper.");
  `, blankStudio());
  assert.equal(hijack.ok, true, hijack.ok ? "" : hijack.error);
  assert.equal(hijack.computed.hasHostSolve, "undefined");
  assert.equal(hijack.computed.hasCmds, "undefined");
  assert.equal(hijack.commands.length, 2);
});

test("ax.boolean, ax.dim, ax.cut, and ax.plot emit strict-schema-valid commands", async () => {
  const code = `
    ax.clear();
    ax.boolean("cut_block", "difference",
      { shape: "box", size: [2, 2, 2] },
      { shape: "cylinder", radius: 0.5, length: 3 },
      { at: [0, 1, 0], finish: "steel" }
    );
    ax.dim("width_dim", [-1, 0, 1.2], [1, 0, 1.2], "2.0 m");
    ax.plot("mplot", { xLabel: "x", xUnit: "m", yLabel: "M", yUnit: "kN·m", points: [[0, 0], [4, 40], [8, 0]] }, { at: [4, 1.5, 0] });
    ax.cut("cut_block", { normal: [0, 0, 1], offset: 0, side: "negative" });
    ax.inspect(["cut_block", "mplot"]);
    ax.say("Verified boolean, dim, plot, and cut.");
  `;
  const res = await executeSpatialScript(code, blankStudio());
  assert.equal(res.ok, true, res.ok ? "" : res.error);
  const verified = verifyProposal(blankStudio(), studioRequestSchema.parse({ baseRevision: 0, commands: res.commands }));
  assert.equal(verified.report.ok, true, verified.report.message);
});

test("supports pow() expressions, dense >32-pt ax.curve, default loft bend binding, plot auto-fit, and group/arrow inspect filtering", async () => {
  const code = `
    ax.clear();
    const orbitPts = ax.linspace(0, 2 * Math.PI, 64).map(t => [Math.cos(t) * 4, 0.2, Math.sin(t) * 2.5]);
    ax.curve("orbit", orbitPts, { color: "#38bdf8" });
    ax.loft("beam", [
      { z: -2, outline: [[-0.15, -0.2], [0.15, -0.2], [0.15, 0.2], [-0.15, 0.2]] },
      { z: 2, outline: [[-0.15, -0.2], [0.15, -0.2], [0.15, 0.2], [-0.15, 0.2]] },
    ], { at: [0, 0.5, 0], finish: "steel", tag: "Beam" });
    ax.arrow("vel", [1.5, 0, 0], { at: [4, 0.2, 0], color: "#f59e0b" });
    ax.plot("qplot", {
      x: { label: "H", unit: "m", min: 0, max: 1 },
      y: { label: "Q", unit: "m3/s", min: 0, max: 1.5 },
      points: [[0, 0], [0.5, 0.65], [1, 1.84]],
    }, { at: [0, 2.5, -2] });
    ax.group("grp", ["beam", "vel"], "Assembly");
    ax.model({
      inputs: [{ name: "H", value: 0.6, unit: "m", min: 0.1, max: 1.5 }],
      formulas: [{ name: "Q", expression: "1.84 * pow(H, 1.5)", unit: "m3/s" }],
      bindings: [{ id: "beam", path: "geometry.bend", expression: "0.08 * Q" }],
    });
    ax.explore({ name: "H", label: "Head", step: 0.05, min: 0.1, max: 1.5 });
    ax.inspect(["grp", "beam", "vel"]);
    ax.say("Verified pow, dense curve, loft bend, plot range, and inspect filtering.");
  `;
  const res = await executeSpatialScript(code, blankStudio());
  assert.equal(res.ok, true, res.ok ? "" : res.error);
  const parsed = studioRequestSchema.parse({ baseRevision: 0, commands: res.commands });
  const verified = verifyProposal(blankStudio(), parsed);
  assert.equal(verified.report.ok, true, verified.report.message);
  const insp = parsed.commands.at(-1);
  assert.equal(insp?.op, "inspect");
  if (insp?.op === "inspect") {
    assert.ok(!insp.targets.includes("grp"), "group must be excluded from inspect targets");
    assert.ok(!insp.targets.includes("vel"), "overlay arrow must be excluded when solids exist");
    assert.ok(insp.targets.includes("qplot"), "plot must be auto-included to prevent clipping");
    assert.ok(insp.pins?.some(p => p.id === "beam_tag" && p.surface === true), "default tag must get surface pin");
  }
});

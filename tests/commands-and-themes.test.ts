import test from "node:test";
import assert from "node:assert/strict";
import { formatModelBadge, parseSlashCommand, resolveAiModel, suggestSlashCommands } from "../src/renderer/commands.js";
import { AXIOM_THEMES, THEME_LIST } from "../src/renderer/themes.js";
import { lightColor } from "../src/renderer/surface.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { LearnerCoach } from "../src/runtime/learner-coach.js";
import { effortForModel, parseAgyModelsOutput, VisualStream } from "../src/runtime/live-cli.js";

test("parseSlashCommand resolves all core slash commands, aliases, arguments, and unknown commands", () => {
  assert.equal(parseSlashCommand("How does a beam bend?"), null);
  assert.deepEqual(parseSlashCommand("/home"), { kind: "home" });
  assert.deepEqual(parseSlashCommand("/globe"), { kind: "home" });
  assert.deepEqual(parseSlashCommand("/settings"), { kind: "settings" });
  assert.deepEqual(parseSlashCommand("/config"), { kind: "settings" });
  assert.deepEqual(parseSlashCommand("/help"), { kind: "help" });
  assert.deepEqual(parseSlashCommand("/sound"), { kind: "sound" });
  assert.deepEqual(parseSlashCommand("/replay"), { kind: "replay" });
  assert.deepEqual(parseSlashCommand("/undo"), { kind: "undo" });
  assert.deepEqual(parseSlashCommand("/reset"), { kind: "reset" });
  assert.deepEqual(parseSlashCommand("/source"), { kind: "source" });
  assert.deepEqual(parseSlashCommand("/fullscreen"), { kind: "fullscreen" });
  assert.deepEqual(parseSlashCommand("/theme emerald"), { kind: "theme", themeId: "emerald", rawArg: "emerald" });
  assert.deepEqual(parseSlashCommand("/theme Aurora"), { kind: "theme", themeId: "aurora", rawArg: "Aurora" });
  assert.deepEqual(parseSlashCommand("/snapshot beam_case_1"), { kind: "snapshot", name: "beam_case_1" });
  assert.deepEqual(parseSlashCommand("/restore beam_case_1"), { kind: "restore", name: "beam_case_1" });
  assert.deepEqual(parseSlashCommand("/doesnotexist"), { kind: "unknown", raw: "/doesnotexist" });
});

test("suggestSlashCommands filters live autocomplete options cleanly", () => {
  assert.equal(suggestSlashCommands("normal text").length, 0);
  const all = suggestSlashCommands("/");
  assert.equal(all.length, 8);
  const homeMatches = suggestSlashCommands("/ho");
  assert.equal(homeMatches[0]?.name, "/home");
  const sMatches = suggestSlashCommands("/s").map(c => c.name);
  assert.ok(sMatches.includes("/settings"));
  assert.ok(sMatches.includes("/sound"));
  assert.ok(sMatches.includes("/snapshot"));
});

test("all AXIOM themes provide valid hex colors and 3-component shader vectors", () => {
  assert.equal(THEME_LIST.length, 10);
  for (const {id} of THEME_LIST) {
    assert.deepEqual(parseSlashCommand(`/theme ${id}`), {kind:"theme",themeId:id,rawArg:id});
    const t = AXIOM_THEMES[id];
    assert.match(t.teal, /^#[0-9a-fA-F]{6}$/);
    assert.match(t.amber, /^#[0-9a-fA-F]{6}$/);
    assert.equal(t.horizonTint.length, 3);
    assert.equal(t.globeDeep.length, 3);
    assert.equal(t.globeBright.length, 3);
    assert.equal(t.globeAccent.length, 3);
  }
});

test("lesson steel and load markers follow distinct palette colors without losing water blue",()=>{
  const beams=new Set<number>();
  for(const t of THEME_LIST){
    const beam=lightColor("#69dfea","steel",t);
    const load=lightColor("#ffad58","signal",t);
    const water=lightColor("#459aff","water",t);
    assert.notEqual(beam.getHex(),load.getHex());
    assert.ok(water.b>water.r);
    beams.add(beam.getHex());
  }
  assert.equal(beams.size,THEME_LIST.length);
});

test("LearnerCoach.home clears the scene back to the AXIOM globe with zero provider calls", async () => {
  const studio = new StudioSession("unused.json");
  await studio.apply({
    baseRevision: 0,
    commands: [{ op: "add", object: { id: "beam", label: "Beam", geometry: { kind: "box", size: [4, 0.4, 0.3] } } }],
  });
  assert.equal(studio.snapshot().objects.length, 1);
  const learner = new LearnerCoach(studio);
  const receipt = await learner.home();
  assert.equal(receipt.ok, true);
  assert.equal(studio.snapshot().objects.length, 0);
  assert.equal(learner.snapshot().pending, null);
  assert.equal(learner.snapshot().reply, null);
});

test("/model slash command, fuzzy resolution, live autocomplete, and agy models parser work cleanly", () => {
  assert.deepEqual(parseSlashCommand("/model"), { kind: "model", query: "" });
  assert.deepEqual(parseSlashCommand("/model hydrogen"), { kind: "model", query: "hydrogen" });
  assert.deepEqual(parseSlashCommand("/m claude-sonnet-5-5-medium"), { kind: "model", query: "claude-sonnet-5-5-medium" });
  assert.deepEqual(parseSlashCommand("/ai neon high"), { kind: "model", query: "neon high" });

  const sampleStdout = [
    "Fetching available models...",
    "gemini-4-neon-low\tGemini 4 Neon (Low)",
    "gemini-4-neon-high\tGemini 4 Neon (High)",
    "gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)",
    "claude-sonnet-5-5-low\tClaude Sonnet 5.5 (Low)",
    "claude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)",
    "bad model id!!\tShould Be Ignored",
  ].join("\n");
  const models = parseAgyModelsOutput(sampleStdout);
  assert.equal(models.length, 5);
  assert.equal(resolveAiModel("hydrogen", models)?.id, "gemini-4-hydrogen-low");
  assert.equal(resolveAiModel("neon high", models)?.id, "gemini-4-neon-high");
  assert.equal(resolveAiModel("sonnet", models)?.id, "claude-sonnet-5-5-low");
  assert.equal(resolveAiModel("claude-sonnet-5-5-medium", models)?.id, "claude-sonnet-5-5-medium");
  assert.equal(resolveAiModel("invalid model name!!!", models), undefined);
  assert.equal(formatModelBadge("gemini-4-hydrogen-low", models), "Hydrogen (Low)");
  assert.equal(formatModelBadge("claude-sonnet-5-5-medium", models), "Sonnet 5.5 (Medium)");

  const picker = suggestSlashCommands("/model son", models);
  assert.equal(picker.length, 2);
  assert.equal(picker[0]?.name, "/model claude-sonnet-5-5-low");

  assert.equal(effortForModel("gemini-4-hydrogen-low"), "low");
  assert.equal(effortForModel("gemini-4-neon-medium"), "medium");
  assert.equal(effortForModel("gemini-4-neon-high"), "high");
  assert.equal(effortForModel("gemini-4-neon-xhigh"), "xhigh");

  const stream = new VisualStream("C:\\tmp\\ws", false, "gemini-4-hydrogen-low");
  assert.equal(stream.accept(JSON.stringify({
    event: "init",
    init: { cwd: "C:\\tmp\\ws", agent: "axiom-visual", permission_mode: "request-review", tools: [], model: "gemini-4-hydrogen-low" },
  })), true);
  const wrongStream = new VisualStream("C:\\tmp\\ws", false, "gemini-4-hydrogen-low");
  assert.throws(() => wrongStream.accept(JSON.stringify({
    event: "init",
    init: { cwd: "C:\\tmp\\ws", agent: "axiom-visual", permission_mode: "request-review", tools: [], model: "gemini-4-neon-low" },
  })));
});

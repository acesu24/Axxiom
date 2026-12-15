import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SETTINGS, OUTPUT_STYLE_IDS, OUTPUT_STYLE_LIST } from "../src/renderer/themes.js";
import { parseSlashCommand, suggestSlashCommands } from "../src/renderer/commands.js";
import { clampCardPosition, deriveEditorialKicker, nextDockCorner } from "../src/renderer/output-meta.js";

test("all 4 AI output text styles are registered and Spatial HUD is default", () => {
  assert.equal(DEFAULT_SETTINGS.outputStyle, "hud");
  assert.deepEqual(OUTPUT_STYLE_LIST.map(s => s.id), ["hud", "subtitle", "draggable", "editorial"]);
  for (const s of OUTPUT_STYLE_LIST) {
    assert.ok(OUTPUT_STYLE_IDS.has(s.id));
    assert.ok(s.name.length > 0 && s.tagline.length > 0);
  }
});

test("slash command /style and aliases resolve all 4 output styles", () => {
  assert.deepEqual(parseSlashCommand("/style hud"), { kind: "style", styleId: "hud", rawArg: "hud" });
  assert.deepEqual(parseSlashCommand("/output subtitle"), { kind: "style", styleId: "subtitle", rawArg: "subtitle" });
  assert.deepEqual(parseSlashCommand("/caption draggable"), { kind: "style", styleId: "draggable", rawArg: "draggable" });
  assert.deepEqual(parseSlashCommand("/style editorial"), { kind: "style", styleId: "editorial", rawArg: "editorial" });
  assert.deepEqual(parseSlashCommand("/style"), { kind: "style", styleId: undefined, rawArg: "" });
  assert.ok(suggestSlashCommands("/st").some(c => c.name === "/style"));
});

test("deriveEditorialKicker classifies PSAD, HGE, MSTE and fallback explanations", () => {
  assert.equal(deriveEditorialKicker("The simply supported beam experiences bending moment of 75 kN·m."), "PSAD · BENDING");
  assert.equal(deriveEditorialKicker("Water accelerates over the rectangular weir crest."), "HGE · WEIR FLOW");
  assert.equal(deriveEditorialKicker("Compute the traverse closure and bearing."), "MSTE · SURVEYING");
  assert.equal(deriveEditorialKicker("Observe the highlighted axis."), "AXIOM · EXPLANATION");
});

test("draggable insight card cycles dock corners and clamps inside viewport bounds", () => {
  assert.equal(nextDockCorner("bl"), "tl");
  assert.equal(nextDockCorner("tl"), "tr");
  assert.equal(nextDockCorner("tr"), "br");
  assert.equal(nextDockCorner("br"), "bl");

  assert.deepEqual(clampCardPosition(-100, -50, 320, 140, 1280, 720), { x: 16, y: 16 });
  assert.deepEqual(clampCardPosition(1500, 900, 320, 140, 1280, 720), { x: 944, y: 564 });
  assert.deepEqual(clampCardPosition(420, 260, 320, 140, 1280, 720), { x: 420, y: 260 });
});

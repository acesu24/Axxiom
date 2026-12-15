import test from "node:test";
import assert from "node:assert/strict";
import { blankStudio, applyStudioCommands } from "../src/shared/studio-engine.js";
import { studioRequestSchema } from "../src/shared/studio.js";
import { buildCoachInstructions } from "../src/runtime/prompt-builder.js";

test("model.steps accepts why, unitsCheck, cue, and termLinks and preserves them in scene state", () => {
  const base = blankStudio();
  const res = applyStudioCommands(base, studioRequestSchema.parse({
    baseRevision: 0,
    commands: [
      { op: "add", object: { id: "wall", label: "Wall", color: "#76edff", geometry: { kind: "box", size: [1, 4, 2] } } },
      { op: "add", object: { id: "water", label: "Water", color: "#4fc3f7", geometry: { kind: "box", size: [3, 4, 2] } } },
      {
        op: "model",
        model: {
          inputs: [
            { name: "gamma", value: 9.81, unit: "kN/m^3", min: 9, max: 11 },
            { name: "H", value: 4, unit: "m", min: 1, max: 8 },
            { name: "b", value: 2, unit: "m", min: 1, max: 6 },
          ],
          formulas: [
            { name: "p_max", expression: "gamma * H", unit: "kPa" },
            { name: "F", expression: "0.5 * p_max * H * b", unit: "kN" },
          ],
          bindings: [
            { id: "water", path: "geometry.size.1", expression: "H" },
          ],
          steps: [
            {
              title: "Base hydrostatic pressure",
              quantity: "p_max",
              targets: ["water"],
              why: "Pressure grows linearly with depth H below the free surface.",
              unitsCheck: "kN/m³ · m → kN/m² (kPa)",
              cue: "stage1",
              termLinks: { H: "water" },
            },
            {
              title: "Total hydrostatic force",
              quantity: "F",
              targets: ["wall", "water"],
              why: "Force equals the area of the pressure triangle times wall width b.",
              unitsCheck: "kN/m² · m · m → kN",
              cue: "stage2",
              termLinks: { p_max: "water", b: "wall" },
            },
          ],
        },
      },
    ],
  }));
  assert.equal(res.model?.steps?.length, 2);
  assert.equal(res.model?.steps?.[0].why, "Pressure grows linearly with depth H below the free surface.");
  assert.equal(res.model?.steps?.[0].unitsCheck, "kN/m³ · m → kN/m² (kPa)");
  assert.equal(res.model?.steps?.[0].cue, "stage1");
  assert.deepEqual(res.model?.steps?.[1].termLinks, { p_max: "water", b: "wall" });
});

test("buildCoachInstructions activates arbitrary physics animation and procedural deformation on natural action verbs", () => {
  const { timeline: _, ...blank } = blankStudio();
  const bendPrompt = buildCoachInstructions("How does a beam bend under a downward load?", blank);
  assert.match(bendPrompt, /Arbitrary physics animation & choreography/);
  assert.match(bendPrompt, /geometry\.bend/);

  const derivePrompt = buildCoachInstructions("Derive the hydrostatic force on a submerged wall", blank);
  assert.match(derivePrompt, /Equations & step-locked derivations/);
  assert.match(derivePrompt, /unitsCheck/);
  assert.match(derivePrompt, /termLinks/);
});

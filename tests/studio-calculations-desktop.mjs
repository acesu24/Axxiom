import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import electronPath from "electron";
import { _electron } from "playwright";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const evidence = resolve(process.env.AXIOM_EVIDENCE_DIR ?? resolve(root, "test-results", "calculations"));
await mkdir(evidence, { recursive: true });
const profile = await mkdtemp(resolve(tmpdir(), "axiom-calculations-"));
const pageErrors = [];
let desktop;
let client;

async function availablePort() {
  const server = createServer();
  await new Promise((done, fail) => server.once("error", fail).listen(0, "127.0.0.1", done));
  const { port } = server.address();
  await new Promise((done, fail) => server.close(error => error ? fail(error) : done()));
  return port;
}

async function launch() {
  const port = await availablePort();
  const token = randomBytes(32).toString("base64url");
  desktop = await _electron.launch({
    cwd: root,
    executablePath: electronPath,
    args: [".", "--axiom-studio", "--axiom-operator", "--force-device-scale-factor=1"],
    env: { ...process.env, AXIOM_DATA_DIR: profile, AXIOM_OPERATOR_PORT: String(port), AXIOM_OPERATOR_TOKEN: token },
  });
  const page = await desktop.firstWindow();
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.locator("#studio-canvas").waitFor();
  await page.locator("#studio-revision[data-revision]").waitFor();
  client = new Client({ name: "axiom-live-calculation-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:" + port + "/mcp"), {
    requestInit: { headers: { Authorization: "Bearer " + token } },
  }));
  return page;
}

async function close() {
  try {
    await client?.close();
  } finally {
    client = undefined;
    const instance = desktop;
    desktop = undefined;
    await instance?.close();
  }
}

async function tool(name, args = {}) {
  const response = await client.callTool({ name, arguments: args });
  const message = response.content?.filter(item => item.type === "text").map(item => item.text).join(" ");
  assert.notEqual(response.isError, true, name + (message ? ": " + message : " failed"));
  assert.ok(response.structuredContent, name + " returned no structured content");
  return response.structuredContent;
}

async function apply(baseRevision, commands) {
  const { receipt } = await tool("scene_apply", { baseRevision, commands });
  assert.equal(receipt.ok, true, receipt.message);
  assert.equal(receipt.scene.revision, baseRevision + 1);
  return receipt.scene;
}

async function waitForView(revision, condition) {
  const deadline = Date.now() + 10_000;
  let state;
  do {
    state = await tool("scene_observe");
    if (state.revision === revision && state.view?.mode === "edit" && condition(state.view.views[0], state.view)) {
      return state;
    }
    await sleep(100);
  } while (Date.now() < deadline);
  const last = state?.view?.views[0]?.objects.map(({ id, state: visibility }) => id + "=" + visibility).join(", ");
  assert.fail("Did not observe the expected viewport at revision " + revision
    + " (latest revision " + state?.revision + ", viewport " + (last || "unavailable") + ")");
}

function shows(view, ...ids) {
  return ids.every(id => view.objects.some(object => object.id === id && object.state === "visible"));
}

function closeTo(actual, expected, term) {
  assert.ok(Math.abs(actual - expected) <= 1e-9, term + ": expected " + expected + ", got " + actual);
}

function add(id, label, geometry, appearance = {}) {
  return { op: "add", object: { id, label, geometry, ...appearance } };
}

async function verifyRenderedBeam(page, reactionText) {
  const shearLabels = page.locator('.studio-drawing-label[data-object-id="beam-shear"]:visible');
  const momentLabels = page.locator('.studio-drawing-label[data-object-id="beam-moment"]:visible');
  await shearLabels.nth(1).waitFor();
  await momentLabels.nth(1).waitFor();
  const [shearY, shearX] = await shearLabels.allTextContents();
  const [momentY, momentX] = await momentLabels.allTextContents();
  assert.match(shearY, /^Shear \(kN\) · /);
  assert.match(momentY, /^Bending moment \(kN·m\) · /);
  assert.equal(shearX, "Distance from left support (m) · 0 to 6");
  assert.equal(momentX, shearX);
  const summary = page.locator('#studio-labels .studio-note-label[data-object-id="beam-facts"]');
  await summary.waitFor();
  assert.equal(await summary.textContent(), reactionText);
}

try {
  let page = await launch();
  const initial = await tool("scene_observe");
  assert.equal(initial.objects.length, 0);

  const section = {
    kind: "profile",
    outline: [[-2, -1.5], [2, -1.5], [2, 1.5], [-2, 1.5]],
    holes: [[[0.5, -0.5], [1.5, -0.5], [1.5, 0.5], [0.5, 0.5]]],
    length: 2,
  };
  const built = await apply(initial.revision, [
    { op: "title", title: "Checked section and beam" },
    add("section-reference", "Section", { kind: "box", size: [2, 1, 2] }, { position: [-5, 0, 0] }),
    add("section-selected", "Section", section, { color: "#79b8bb" }),
    { op: "frame", id: "section-selected", view: "front" },
  ]);
  await page.locator('#studio-object-list [data-object-id="section-selected"]').click();
  const selected = await waitForView(built.revision, (surface, view) =>
    view.selectedId === "section-selected" && shows(surface, "section-selected"));
  assert.deepEqual(selected.objects.filter(object => object.label === "Section").map(object => object.id),
    ["section-reference", "section-selected"]);

  const atZM = 0.35;
  const analyzed = await tool("section_analyze", { baseRevision: selected.revision, id: selected.view.selectedId, atZM });
  assert.equal(analyzed.revision, selected.revision);
  assert.equal(analyzed.objectId, selected.view.selectedId);
  // A 4 m × 3 m rectangle less a 1 m × 1 m hole centered at (1, 0).
  const { areaM2, centroidM, ixM4, iyM4, ixyM4, assumptions } = analyzed.properties;
  closeTo(areaM2, 11, "section area");
  closeTo(centroidM[0], -1 / 11, "section centroid x");
  closeTo(centroidM[1], 0, "section centroid y");
  closeTo(ixM4, 9 - 1 / 12, "section Ix");
  closeTo(iyM4, 16 - 1 / 12 - 1 - 1 / 11, "section Iy");
  closeTo(ixyM4, 0, "section Ixy");
  assert.ok(assumptions.length > 0);
  assert.equal(analyzed.note.kind, "note");
  assert.equal(analyzed.note.anchor.kind, "object");
  assert.equal(analyzed.note.anchor.id, selected.view.selectedId);
  closeTo(analyzed.note.anchor.point[0], -1 / 11, "section note anchor x");
  closeTo(analyzed.note.anchor.point[1], 0, "section note anchor y");
  closeTo(analyzed.note.anchor.point[2], atZM, "section note anchor z");
  assert.match(analyzed.note.text, /11 m².*8\.916667 m⁴.*14\.82576 m⁴/);
  assert.equal((await tool("scene_observe")).revision, selected.revision, "section calculation must not change the scene");

  const staleSection = await client.callTool({
    name: "section_analyze", arguments: { baseRevision: initial.revision, id: selected.view.selectedId },
  });
  assert.equal(staleSection.isError, true, "a section result requires the current revision");
  const stagedSection = await apply(selected.revision, [
    add("section-facts", "Checked section properties", analyzed.note, { color: "#c7f2ea" }),
    { op: "isolate", id: selected.view.selectedId },
  ]);
  await waitForView(stagedSection.revision, surface => shows(surface, "section-selected", "section-facts"));
  const renderedSection = page.locator('#studio-labels .studio-note-label[data-object-id="section-facts"]');
  await renderedSection.waitFor();
  assert.equal(await renderedSection.textContent(), analyzed.note.text);
  await page.screenshot({ path: resolve(evidence, "section-properties.png"), animations: "disabled" });

  const checkedBeam = await tool("beam_analyze", {
    beam: {
      spanM: 6,
      loads: [
        { kind: "point", xM: 3, forceKN: 12 },
        { kind: "uniform", fromM: 0, toM: 6, loadKNPerM: 2 },
      ],
    },
    widthM: 6,
    heightM: 1.5,
  });
  const { result, visual } = checkedBeam;
  // The symmetric load sums to 24 kN. At midspan M = 12(3) − 2(3²)/2.
  closeTo(result.reactionsKN.left, 12, "left beam reaction");
  closeTo(result.reactionsKN.right, 12, "right beam reaction");
  closeTo(result.maximumMoment.xM, 3, "maximum moment station");
  closeTo(result.maximumMoment.valueKNm, 27, "maximum moment");
  assert.ok(result.assumptions.length > 0);
  assert.equal(visual.shear.kind, "plot");
  assert.equal(visual.moment.kind, "plot");
  assert.equal(visual.shear.y.unit, "kN");
  assert.equal(visual.moment.y.unit, "kN·m");
  assert.deepEqual(result.shearKN, [[0, 0], [0, 12], [3, 6], [3, -6], [6, -12], [6, 0]]);
  const moments = new Map(result.momentKNm);
  for (const [station, moment] of [[0, 0], [1.5, 15.75], [3, 27], [4.5, 15.75], [6, 0]]) {
    closeTo(moments.get(station), moment, "moment at " + station + " m");
  }
  assert.deepEqual(visual.shear.points, result.shearKN);
  assert.deepEqual(visual.moment.points, result.momentKNm);
  assert.ok(visual.arrowScaleMPerKN > 0);
  for (const arrow of [visual.leftReaction, visual.rightReaction]) {
    assert.equal(arrow.kind, "arrow");
    closeTo(arrow.vector[0], 0, "reaction arrow x component");
    closeTo(arrow.vector[1], 12 * visual.arrowScaleMPerKN, "reaction arrow y component");
    closeTo(arrow.vector[2], 0, "reaction arrow z component");
  }
  assert.equal((await tool("scene_observe")).revision, stagedSection.revision, "beam calculation must not change the scene");

  const reactionText = "Left " + result.reactionsKN.left + " kN · Right " + result.reactionsKN.right
    + " kN · Peak moment " + result.maximumMoment.valueKNm + " kN·m at " + result.maximumMoment.xM + " m";
  const beamIds = ["beam-body", "beam-shear", "beam-moment", "beam-left", "beam-right", "beam-facts"];
  const beamScene = await apply(stagedSection.revision, [
    add("beam-body", "6 m simply supported beam", { kind: "box", size: [6, 0.24, 0.32] }, { position: [18, 2.05, 0], color: "#a9c0c2" }),
    add("beam-shear", "Shear diagram", visual.shear, { position: [15, -0.92, 0], color: "#85d9c3" }),
    add("beam-moment", "Bending moment diagram", visual.moment, { position: [15, -3.5, 0], color: "#f5c184" }),
    add("beam-left", "Left reaction", visual.leftReaction, { position: [15, 1.93 - visual.leftReaction.vector[1], 0], color: "#95bef0" }),
    add("beam-right", "Right reaction", visual.rightReaction, { position: [21, 1.93 - visual.rightReaction.vector[1], 0], color: "#95bef0" }),
    add("beam-facts", "Checked beam values", { kind: "note", text: reactionText }, { position: [18, 2.9, 0], color: "#c9eee8" }),
    { op: "group", id: "beam-analysis", label: "Checked beam analysis", memberIds: beamIds },
    { op: "isolate", id: "beam-analysis" },
    { op: "camera", camera: { eye: [18, -0.46, 12.7], target: [18, -0.46, 0] } },
  ]);
  const beamGeometry = new Map(beamScene.objects.map(object => [object.id, object.geometry]));
  assert.deepEqual(beamGeometry.get("section-facts"), analyzed.note);
  assert.deepEqual(beamGeometry.get("beam-shear"), visual.shear);
  assert.deepEqual(beamGeometry.get("beam-moment"), visual.moment);
  assert.deepEqual(beamGeometry.get("beam-left"), visual.leftReaction);
  assert.deepEqual(beamGeometry.get("beam-right"), visual.rightReaction);
  await page.locator('#studio-object-list [data-object-id="beam-analysis"]').click();
  await waitForView(beamScene.revision, (surface, view) =>
    view.selectedId === "beam-analysis" && shows(surface, "beam-shear", "beam-moment", "beam-facts"));
  await verifyRenderedBeam(page, reactionText);
  await page.screenshot({ path: resolve(evidence, "beam-diagrams.png"), animations: "disabled" });

  await close();
  page = await launch();
  assert.deepEqual(await page.evaluate(() => window.studio.load()), beamScene);
  await waitForView(beamScene.revision, surface => shows(surface, "beam-shear", "beam-moment", "beam-facts"));
  await verifyRenderedBeam(page, reactionText);
  await page.screenshot({ path: resolve(evidence, "calculations-restarted.png"), animations: "disabled" });
  assert.deepEqual(pageErrors, [], "Electron page errors");
  console.log("Live calculations passed: selected section, area and inertia, beam reactions and plots, rendered labels, and restart persistence.");
} finally {
  try {
    await close();
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
}

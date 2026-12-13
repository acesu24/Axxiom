import assert from "node:assert/strict";
import { readFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import electronPath from "electron";
import { _electron } from "playwright";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const profile = await mkdtemp(resolve(tmpdir(), "axiom-studio-desktop-"));
const evidence = resolve(process.env.AXIOM_EVIDENCE_DIR ?? resolve(root, "test-results", "studio"));
await mkdir(evidence, { recursive: true });
const pageErrors = [];
let instance;

async function launch() {
  instance = await _electron.launch({
    cwd: root,
    executablePath: electronPath,
    args: [".", "--axiom-studio", "--force-device-scale-factor=1"],
    env: { ...process.env, AXIOM_DATA_DIR: profile },
  });
  const page = await instance.firstWindow();
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.locator("#studio-canvas").waitFor();
  await page.waitForFunction(() => typeof window.studio?.load === "function");
  await page.locator("#studio-revision").waitFor();
  return page;
}

async function load(page) {
  return page.evaluate(() => window.studio.load());
}

async function reaches(page, expected) {
  // Wait for the renderer to acknowledge the commit before interacting again.
  await page.waitForFunction(revision =>
    document.querySelector("#studio-revision")?.dataset.revision === String(revision), expected);
  const scene = await load(page);
  assert.equal(scene.revision, expected);
  return scene;
}

async function commands(page, batch, expectChange = true) {
  const before = await load(page);
  const input = page.locator("#studio-command-input");
  if (!await input.isVisible()) await page.keyboard.press("Backquote");
  await input.waitFor();
  await input.fill(JSON.stringify(batch, null, 2));
  await page.locator("#studio-command-run").click();
  const after = expectChange ? await reaches(page, before.revision + 1) : await load(page);
  if (await input.isVisible()) await page.keyboard.press("Escape");
  return after;
}

async function shot(page, filename) {
  await page.waitForTimeout(750);
  return page.screenshot({ path: resolve(evidence, filename), animations: "disabled" });
}

try {
  let page = await launch();
  const permissionSurface = await page.evaluate(() => ({
    windowAxiom: typeof window.axiom,
    node: typeof window.require,
    studio: Object.keys(window.studio).sort(),
    popup: window.open("https://example.com") === null,
  }));
  assert.deepEqual(permissionSurface, { windowAxiom: "undefined", node: "undefined", studio: ["apply", "history", "load", "reportView", "subscribe"], popup: true });
  assert.equal((await load(page)).objects.length, 0);

  await page.locator('[data-primitive="box"]').click();
  const withPrimitive = await reaches(page, 1);
  assert.equal(withPrimitive.objects[0].geometry.kind, "box");
  await page.locator("#studio-dimension-0").fill("2.4");
  await page.locator("#studio-geometry-apply").click();
  assert.equal((await reaches(page, 2)).objects[0].geometry.size[0], 2.4);
  await page.locator("#studio-undo").click();
  assert.deepEqual((await reaches(page, 3)).objects[0].geometry, withPrimitive.objects[0].geometry);
  await page.locator("#studio-undo").click();
  assert.equal((await reaches(page, 4)).objects.length, 0);

  // Coach request: make a structural member and show how the applied load is oriented.
  const beam = await commands(page, [
    { op: "title", title: "Beam and point load" },
    { op: "add", object: { id: "beam", label: "Beam", geometry: { kind: "box", size: [6, 0.55, 0.58] }, color: "#78b8c7" } },
    { op: "add", object: { id: "left", label: "Left support", position: [-2.45, -0.52, 0], color: "#597988", geometry: { kind: "box", size: [0.55, 0.48, 0.72] } } },
    { op: "add", object: { id: "right", label: "Right support", position: [2.45, -0.52, 0], color: "#597988", geometry: { kind: "box", size: [0.55, 0.48, 0.72] } } },
    { op: "add", object: { id: "load", label: "Applied load", position: [0.65, 1.65, 0], color: "#ffaf73", geometry: { kind: "arrow", vector: [0, -1.32, 0] } } },
    { op: "add", object: { id: "load-label", label: "Load label", position: [0.65, 1.83, 0], color: "#ffbe91", geometry: { kind: "note", text: "Applied load" } } },
    { op: "camera", camera: { eye: [5.6, 3.6, 7.7], target: [0, 0.45, 0] } },
  ]);
  assert.equal(beam.objects.length, 5);
  const overview = await shot(page, "beam-overview.png");

  // Student asks for the section at an unfamiliar point, then asks for a closer view.
  await page.locator('#studio-object-list [data-object-id="beam"]').click();
  await page.locator("#studio-cut-axis").selectOption("x");
  await page.locator("#studio-cut-offset").fill("0.95");
  await page.locator("#studio-cut-keep").selectOption("negative");
  await page.locator("#studio-cut-apply").click();
  let updated = await reaches(page, beam.revision + 1);
  assert.deepEqual(updated.objects.find(item => item.id === "beam").cut, { axis: "x", offset: 0.95, keep: "negative" });

  updated = await commands(page, [
    { op: "title", title: "Beam section" },
    { op: "style", id: "right", visible: false },
    { op: "style", id: "load", opacity: 0.35 },
    { op: "style", id: "load-label", visible: false },
    { op: "add", object: { id: "cut-label", label: "Section label", position: [0.95, -0.44, 0.28], color: "#abd4f2", geometry: { kind: "note", text: "Cut face • x = 0.95 m" } } },
    { op: "camera", camera: { eye: [3.5, 2.15, 3.2], target: [0.55, 0.07, 0] } },
  ]);
  assert.deepEqual(updated.objects.find(item => item.id === "beam").geometry, beam.objects[0].geometry);
  const closer = await shot(page, "beam-cutaway.png");
  assert.notDeepEqual(overview, closer);

  const bad = await page.evaluate(({ revision }) => window.studio.apply({
    baseRevision: revision,
    commands: [{ op: "title", title: "Rollback marker" }, {
      op: "cut", id: "beam", cut: { axis: "x", offset: 60, keep: "negative" },
    }],
  }), updated);
  assert.equal(bad.ok, false);
  assert.deepEqual(await load(page), updated);
  const viewport = await page.locator("#studio-canvas").boundingBox();
  assert.ok(viewport);
  await page.mouse.move(viewport.x + viewport.width * 0.6, viewport.y + viewport.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(viewport.x + viewport.width * 0.69, viewport.y + viewport.height * 0.56, { steps: 10 });
  await page.mouse.up();
  const orbited = await reaches(page, updated.revision + 1);
  assert.notDeepEqual(orbited.camera.eye, updated.camera.eye);

  // A different topic uses the same authoring surface. Begin with a blank scene again.
  const pipe = await commands(page, [
    { op: "clear" },
    { op: "title", title: "Pipe wall and bore" },
    { op: "add", object: { id: "pipe", label: "Pipe wall", color: "#77c3b6", geometry: { kind: "tube", outerRadius: 0.76, innerRadius: 0.56, length: 3.8 } } },
    { op: "add", object: { id: "flow", label: "Flow direction", position: [0, 0, -1.28], color: "#78baff", geometry: { kind: "arrow", vector: [0, 0, 2.1] } } },
    { op: "add", object: { id: "bore-label", label: "Bore label", position: [0.05, 0.12, 1.75], color: "#b6daff", geometry: { kind: "note", text: "Bore" } } },
    { op: "camera", camera: { eye: [3.05, 1.82, 4.15], target: [0, 0.04, 0] } },
  ]);
  assert.equal(pipe.objects.length, 3);

  // Student asks to peel away the near wall and then look at the wall end-on.
  const exposed = await commands(page, [
    { op: "cut", id: "pipe", cut: { axis: "x", offset: 0, keep: "negative" } },
    { op: "transform", id: "bore-label", position: [0.06, 0.38, 0.25] },
  ]);
  assert.equal(exposed.objects[0].cut.axis, "x");
  await shot(page, "pipe-longitudinal.png");
  const end = await commands(page, [
    { op: "cut", id: "pipe", cut: { axis: "z", offset: 0.45, keep: "negative" } },
    { op: "transform", id: "bore-label", position: [0.22, 0.36, 0.51] },
    { op: "camera", camera: { eye: [1.61, 1.08, 3.34], target: [0, 0, 0.34] } },
  ]);
  assert.deepEqual(end.objects[0].geometry, pipe.objects[0].geometry);
  await shot(page, "pipe-cross-section.png");

  await page.locator("#studio-undo").click();
  assert.equal((await reaches(page, end.revision + 1)).objects[0].cut.axis, "x");
  await page.locator("#studio-redo").click();
  const saved = await reaches(page, end.revision + 2);
  assert.equal(saved.objects[0].cut.axis, "z");

  await instance.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(860, 650));
  await page.locator("#studio-canvas").waitFor();
  const narrow = await shot(page, "pipe-narrow.png");
  assert.ok(narrow.length > 10_000);
  await instance.close();
  instance = undefined;

  page = await launch();
  assert.deepEqual(await load(page), saved);

  // A new outline is authored from coordinates instead of a section catalog.
  const cleared = await commands(page, [{ op: "clear" }, { op: "title", title: "I-section and reference gap" }]);
  await page.locator('[data-primitive="profile"]').click();
  const withProfile = await reaches(page, cleared.revision + 1);
  const sectionId = withProfile.objects[0].id;
  const outline = [
    [-0.6, -0.7], [0.6, -0.7], [0.6, -0.48], [0.1, -0.48], [0.1, 0.48], [0.6, 0.48],
    [0.6, 0.7], [-0.6, 0.7], [-0.6, 0.48], [-0.1, 0.48], [-0.1, -0.48], [-0.6, -0.48],
  ];
  await page.locator("#studio-profile-outline").fill(outline.map(point => point.join(", ")).join("\n"));
  await page.locator("#studio-profile-length").fill("3");
  await page.locator("#studio-profile-apply").click();
  const authored = await reaches(page, withProfile.revision + 1);
  assert.deepEqual(authored.objects[0].geometry, { kind: "profile", outline, length: 3 });

  await page.locator("#studio-profile-outline").fill("0, 0\n1, 1\n0, 1\n1, 0");
  await page.locator("#studio-profile-apply").click();
  await page.waitForFunction(() => document.querySelector("#studio-status").textContent.includes("cannot cross"));
  assert.deepEqual(await load(page), authored);

  await page.locator("#studio-cut-offset").fill("0.35");
  await page.locator("#studio-cut-keep").selectOption("negative");
  await page.locator("#studio-cut-apply").click();
  const cutProfile = await reaches(page, authored.revision + 1);
  assert.deepEqual(cutProfile.objects[0].cut, { axis: "z", offset: 0.35, keep: "negative" });
  const datum = await commands(page, [
    { op: "add", object: { id: "datum", label: "Reference", position: [2.1, 0.7, 0.35], color: "#748bac", geometry: { kind: "box", size: [0.16, 0.16, 0.16] } } },
    { op: "camera", camera: { eye: [2.1, 1.35, 5.2], target: [0.75, 0.12, 0] } },
  ]);

  // Anchor one endpoint to the flange and the other to a reference object.
  await page.locator('[data-primitive="dimension"]').click();
  const withDimension = await reaches(page, datum.revision + 1);
  const dimensionId = withDimension.objects.find(object => object.geometry.kind === "dimension").id;
  assert.deepEqual(withDimension.camera, datum.camera);
  for (const [end, id, point] of [["from", sectionId, [0.6, 0.7, 0.35]], ["to", "datum", [0, 0, 0]]]) {
    await page.locator(`#studio-dimension-${end}-kind`).selectOption("object");
    await page.locator(`#studio-dimension-${end}-object`).selectOption(id);
    for (const [index, axis] of ["x", "y", "z"].entries()) {
      await page.locator(`#studio-dimension-${end}-${axis}`).fill(String(point[index]));
    }
  }
  await page.locator("#studio-dimension-apply").click();
  const measured = await reaches(page, withDimension.revision + 1);
  const annotation = page.locator(`.studio-dimension-label[data-object-id="${dimensionId}"]`);
  await annotation.waitFor();
  assert.equal(await page.locator("#studio-dimension-length").innerText(), "1.5 m");
  assert.match(await annotation.innerText(), /1\.5 m/);
  await shot(page, "profile-clearance.png");

  // The student asks to move closer to the reference, then rotate the same section.
  await page.locator(`#studio-object-list [data-object-id="${sectionId}"]`).click();
  await page.locator("#studio-position-x").fill("0.45");
  await page.locator("#studio-transform-apply").click();
  const shifted = await reaches(page, measured.revision + 1);
  assert.deepEqual(shifted.camera, measured.camera);
  await page.waitForFunction(id => document.querySelector(`.studio-dimension-label[data-object-id="${id}"]`)?.textContent.includes("1.05 m"), dimensionId);

  await page.locator("#studio-rotation-z").fill("90");
  await page.locator("#studio-transform-apply").click();
  const rotated = await reaches(page, shifted.revision + 1);
  await page.waitForFunction(id => document.querySelector(`.studio-dimension-label[data-object-id="${id}"]`)?.textContent.includes("2.35213 m"), dimensionId);
  assert.deepEqual(rotated.objects.find(object => object.id === dimensionId).geometry, measured.objects.find(object => object.id === dimensionId).geometry);
  await shot(page, "profile-rotated.png");

  await instance.close();
  instance = undefined;
  page = await launch();
  assert.deepEqual(await load(page), rotated);
  await page.locator(`.studio-dimension-label[data-object-id="${dimensionId}"]`).waitFor();

  // The author assembles a new beam and attaches teaching guides before moving it.
  const parts = await commands(page, [
    { op: "clear" },
    { op: "title", title: "Beam, supports and reference" },
    { op: "add", object: { id: "member", label: "Beam", color: "#78b8c7", geometry: { kind: "box", size: [6, 0.55, 0.58] } } },
    { op: "add", object: { id: "bearing-left", label: "Left bearing", position: [-2.4, -0.52, 0], color: "#c99b70", geometry: { kind: "box", size: [0.55, 0.49, 0.74] } } },
    { op: "add", object: { id: "bearing-right", label: "Right bearing", position: [2.4, -0.52, 0], color: "#c99b70", geometry: { kind: "box", size: [0.55, 0.49, 0.74] } } },
    { op: "add", object: { id: "bearing-tag", label: "Bearing note", geometry: { kind: "note", text: "Left bearing" } } },
    { op: "add", object: { id: "reference-gap", label: "Distance to datum", color: "#f5c785", geometry: {
      kind: "dimension", from: { kind: "world", point: [-4.4, -0.5, 0.45] },
      to: { kind: "object", id: "bearing-left", point: [0, 0.02, 0.45] },
    } } },
    { op: "camera", camera: { eye: [4.3, 3.2, 9.7], target: [-0.4, -0.12, 0] } },
  ]);
  const selectObject = id => page.locator(`#studio-object-list [data-object-id="${id}"]`).click();
  await selectObject("bearing-tag");
  await page.locator("#studio-note-anchor-object").selectOption("bearing-left");
  for (const [axis, point] of [["x", 0], ["y", 0.35], ["z", 0.47]]) {
    await page.locator(`#studio-note-anchor-${axis}`).fill(String(point));
  }
  await page.locator("#studio-style-apply").click();
  const anchored = await reaches(page, parts.revision + 1);
  assert.equal(anchored.objects.find(item => item.id === "bearing-tag").geometry.anchor.id, "bearing-left");

  for (const id of ["member", "bearing-left", "bearing-right", "bearing-tag", "reference-gap"]) {
    await page.locator(`#studio-object-list [data-mark-id="${id}"]`).check();
  }
  await page.locator("#studio-group").click();
  const assembly = await reaches(page, anchored.revision + 1);
  const groupId = assembly.objects.find(item => item.geometry.kind === "group").id;
  assert.equal(assembly.objects.filter(item => item.parentId === groupId).length, 5);
  const gapLabel = page.locator('.studio-dimension-label[data-object-id="reference-gap"]');
  await gapLabel.waitFor();
  assert.equal(await gapLabel.innerText(), "2 m");
  const noteLabel = page.locator('.studio-note-label[data-object-id="bearing-tag"]');
  const originalNote = await noteLabel.boundingBox();
  assert.ok(originalNote);
  await page.locator("#studio-position-x").fill("1");
  await page.locator("#studio-transform-apply").click();
  const translated = await reaches(page, assembly.revision + 1);
  await page.waitForFunction(() => document.querySelector('[data-object-id="reference-gap"].studio-dimension-label')?.textContent === "3 m");
  const movedNote = await noteLabel.boundingBox();
  assert.ok(movedNote && movedNote.x > originalNote.x + 20);
  assert.deepEqual(translated.camera, assembly.camera);
  await shot(page, "assembly-moved.png");

  // The next student request chooses the left bearing for a close-up.
  await selectObject("bearing-left");
  await page.locator("#studio-isolate").click();
  const isolated = await reaches(page, translated.revision + 1);
  assert.equal(isolated.isolatedId, "bearing-left");
  assert.deepEqual(isolated.objects, translated.objects);
  await page.locator('[data-frame="iso"]').click();
  const closeup = await reaches(page, isolated.revision + 1);
  await page.locator("#studio-isolation-label").waitFor();
  assert.match(await page.locator("#studio-isolation-label").innerText(), /Left bearing/);
  assert.match(await page.locator('#studio-object-list [data-object-id="bearing-right"]').innerText(), /Outside/);
  await noteLabel.waitFor();
  await shot(page, "assembly-isolated.png");

  await page.locator("#studio-clear-isolation").click();
  const restoredAssembly = await reaches(page, closeup.revision + 1);
  assert.equal(restoredAssembly.isolatedId, undefined);
  assert.deepEqual(restoredAssembly.objects, translated.objects);
  await selectObject(groupId);
  await page.locator("#studio-duplicate").click();
  const copiedAssembly = await reaches(page, restoredAssembly.revision + 1);
  const duplicate = copiedAssembly.objects.find(item => item.geometry.kind === "group" && item.id !== groupId);
  const children = copiedAssembly.objects.filter(item => item.parentId === duplicate.id);
  const copiedBearing = children.find(item => item.label === "Left bearing");
  assert.equal(children.length, 5);
  assert.equal(children.find(item => item.geometry.kind === "note").geometry.anchor.id, copiedBearing.id);

  await instance.close();
  instance = undefined;
  page = await launch();
  assert.deepEqual(await load(page), copiedAssembly);

  // A student asks to see the cut and movement again at a slower pace.
  const timelineStart = await commands(page, [
    { op: "clear" },
    { op: "title", title: "Reveal the section" },
    { op: "add", object: { id: "timeline-group", label: "Beam assembly", geometry: { kind: "group" } } },
    { op: "add", object: { id: "timeline-beam", label: "Beam", parentId: "timeline-group", color: "#78b8c7", geometry: { kind: "box", size: [4, 0.78, 0.72] } } },
    { op: "add", object: { id: "timeline-dim", label: "Distance to datum", color: "#f4c47e", geometry: {
      kind: "dimension", from: { kind: "world", point: [-2, 0.72, 0.52] },
      to: { kind: "object", id: "timeline-beam", point: [0, 0.72, 0.52] },
    } } },
    { op: "camera", camera: { eye: [4.2, 3.1, 9.5], target: [0.25, 0, 0] } },
  ]);
  const capture = async (label, revision) => {
    await page.locator("#studio-cue-name").fill(label);
    await page.locator("#studio-cue-duration").fill("3000");
    await page.locator("#studio-cue-capture").click();
    return reaches(page, revision + 1);
  };
  const before = await capture("Before cut", timelineStart.revision);
  const cutAndShift = await commands(page, [
    { op: "transform", id: "timeline-group", position: [2, 0, 0] },
    { op: "cut", id: "timeline-beam", cut: { axis: "x", offset: 0.15, keep: "negative" } },
    { op: "style", id: "timeline-beam", opacity: 0.56 },
    { op: "camera", camera: { eye: [3.4, 2.3, 7.7], target: [0.75, 0, 0] } },
  ]);
  assert.equal(before.timeline[0].state.objects[1].cut, null);
  const authoredTimeline = await capture("Cut and shifted", cutAndShift.revision);
  assert.equal(authoredTimeline.timeline.length, 2);
  const play = page.locator("#studio-timeline-play");
  const scrub = page.locator("#studio-timeline-scrub");
  await play.click();
  await page.waitForFunction(() => Number(document.querySelector("#studio-timeline-scrub").value) >= 300);
  await play.click();
  const paused = Number(await scrub.inputValue());
  await page.waitForTimeout(240);
  assert.equal(Number(await scrub.inputValue()), paused);
  await page.locator("#studio-timeline-speed").selectOption("0.5");
  await play.click();
  const resumedAt = performance.now();
  await page.waitForTimeout(480);
  await play.click();
  const slow = Number(await scrub.inputValue());
  const rate = (slow - paused) / (performance.now() - resumedAt);
  assert.ok(rate > 0.25 && rate < 0.75, `Expected approximately half speed, got ${rate}`);
  await scrub.fill("1500");
  await page.waitForFunction(() => [...document.querySelectorAll('.studio-dimension-label[data-object-id="timeline-dim"]')]
    .some(label => !label.hidden && label.textContent === "3 m"));
  await shot(page, "timeline-midpoint.png");

  await page.locator("#studio-timeline-compare").click();
  await page.locator("#studio-compare-canvas").waitFor();
  await page.waitForFunction(() => {
    const values = [...document.querySelectorAll('.studio-dimension-label[data-object-id="timeline-dim"]')]
      .filter(label => !label.hidden).map(label => label.textContent).sort();
    return values.join("|") === "2 m|4 m";
  });
  await shot(page, "timeline-comparison.png");
  assert.deepEqual(await load(page), authoredTimeline);
  await page.locator("#studio-timeline-replay").click();
  await page.waitForFunction(() => document.querySelector("#studio").dataset.timelineMode === "preview");
  assert.ok(Number(await scrub.inputValue()) < 1000);
  await page.locator("#studio-timeline-edit").click();
  assert.deepEqual(await load(page), authoredTimeline);
  await instance.close();
  instance = undefined;
  page = await launch();
  assert.deepEqual(await load(page), authoredTimeline);
  await page.locator('#studio-cue-list [data-cue-jump="cue-2"]').waitFor();
  await page.locator("#studio-cue-name").fill("Zoomed view");
  await page.evaluate(() => {
    document.querySelector("#studio-canvas").dispatchEvent(new WheelEvent("wheel", { deltaY: -240, cancelable: true }));
    document.querySelector("#studio-cue-form").requestSubmit();
  });
  const zoomCue = await reaches(page, authoredTimeline.revision + 1);
  assert.notDeepEqual(zoomCue.camera, authoredTimeline.camera);
  assert.deepEqual(zoomCue.timeline[2].state.camera, zoomCue.camera);

  // The same cut plane is used first on a hollow beam, then across three soil layers.
  const profileOutline = [[-1.7, -0.8], [1.7, -0.8], [1.7, 0.8], [-1.7, 0.8]];
  const beamSection = await commands(page, [
    { op: "clear" }, { op: "title", title: "Two-cell box girder" },
    { op: "add", object: { id: "girder", label: "Box girder", color: "#78b8c7", geometry: {
      kind: "profile", outline: profileOutline, length: 5,
    } } },
    { op: "camera", camera: { eye: [3.9, 2.35, 6.1], target: [0.05, 0, -0.55] } },
  ]);
  const cells = [
    [[-1.38, -0.53], [-0.16, -0.53], [-0.16, 0.53], [-1.38, 0.53]],
    [[0.16, -0.53], [1.38, -0.53], [1.38, 0.53], [0.16, 0.53]],
  ];
  await page.locator('#studio-object-list [data-object-id="girder"]').click();
  await page.locator("#studio-profile-holes").fill(cells.map(loop => loop.map(point => point.join(", ")).join("\n")).join("\n\n"));
  await page.locator("#studio-profile-apply").click();
  assert.deepEqual((await reaches(page, beamSection.revision + 1)).objects[0].geometry.holes, cells);
  await page.locator("#studio-cut-axis").selectOption("custom");
  const oblique = { normal: [1, 0, 2], offset: 0.58, keep: "negative" };
  for (const [index, axis] of ["x", "y", "z"].entries()) {
    await page.locator(`#studio-cut-normal-${axis}`).fill(String(oblique.normal[index]));
  }
  await page.locator("#studio-cut-offset").fill(String(oblique.offset));
  await page.locator("#studio-cut-keep").selectOption(oblique.keep);
  await page.locator("#studio-cut-apply").click();
  const cutGirder = await reaches(page, beamSection.revision + 2);
  assert.deepEqual(cutGirder.objects[0].cut, oblique);
  assert.deepEqual(cutGirder.objects[0].geometry.holes, cells);
  await shot(page, "oblique-girder.png");

  const layers = [
    { id: "topsoil", label: "Topsoil", color: "#716a4f", center: 0.69, thickness: 0.26 },
    { id: "sand", label: "Sand", color: "#c9a476", center: 0.22, thickness: 0.68 },
    { id: "clay", label: "Clay", color: "#946d70", center: -0.6, thickness: 0.96 },
  ];
  const ground = await commands(page, [
    { op: "clear" }, { op: "title", title: "Soil layers on the same oblique plane" },
    ...layers.map(layer => ({ op: "add", object: {
      id: layer.id, label: layer.label, color: layer.color, position: [0, layer.center, 0],
      geometry: { kind: "box", size: [4.2, layer.thickness, 4.8] },
    } })),
    { op: "camera", camera: { eye: [4.3, 2.55, 6.6], target: [0, -0.04, -0.55] } },
  ]);
  const cutGround = await commands(page, layers.map(({ id }) => ({ op: "cut", id, cut: oblique })));
  assert.equal(cutGround.objects.length, layers.length);
  for (const [index, item] of cutGround.objects.entries()) {
    assert.deepEqual(item, { ...ground.objects[index], cut: oblique });
  }
  await shot(page, "oblique-soil.png");

  // Follow-up: make an illustrative seepage path and put arrows on the same section.
  const seepage = {
    kind: "vectorField", unit: "mm/s", scale: 0.9,
    samples: [
      { position: [-2.15, 0.48, 0.24], vector: [0.4, -0.24, 0] },
      { position: [-1.2, 0.3, 0.24], vector: [0.47, -0.24, 0] },
      { position: [-0.28, 0, 0.24], vector: [0.57, -0.22, 0] },
      { position: [0.67, -0.24, 0.24], vector: [0.69, -0.16, 0] },
      { position: [1.62, -0.36, 0.24], vector: [0.79, -0.1, 0] },
    ],
  };
  const path = {
    kind: "curve", samples: 64, points: [[-2.52, 0.6, 0.24], [-1.34, 0.13, 0.24],
      [-0.3, -0.38, 0.24], [0.85, -0.63, 0.24], [2.47, -0.66, 0.24]],
  };
  const flow = await commands(page, [
    { op: "clear" }, { op: "title", title: "Illustrative seepage toward a drain" },
    { op: "add", object: { id: "sand-face", label: "Soil section", color: "#725943", geometry: { kind: "box", size: [5.6, 2.04, 0.36] } } },
    { op: "add", object: { id: "flow-path", label: "Path through soil", color: "#ffd5a1", geometry: path } },
    { op: "add", object: { id: "flow-field", label: "Velocity samples", color: "#96e7ff", geometry: seepage } },
    { op: "add", object: { id: "drain", label: "Drain", color: "#679bae", position: [2.55, -0.61, 0.02],
      geometry: { kind: "tube", innerRadius: 0.22, outerRadius: 0.29, length: 0.44 } } },
    { op: "camera", camera: { eye: [0.35, 0.2, 6.3], target: [0, 0, 0] } },
  ]);
  assert.deepEqual(flow.objects.find(item => item.id === "flow-path").geometry, path);
  await page.locator('.studio-drawing-label[data-object-id="flow-field"]').filter({ hasText: "0.9 m per mm/s" }).waitFor();
  const boosted = await commands(page, [{ op: "geometry", id: "flow-field", geometry: { ...seepage, scale: 1.15 } }]);
  assert.deepEqual(boosted.objects.find(item => item.id === "flow-field").geometry.samples, seepage.samples);
  await page.locator('.studio-drawing-label[data-object-id="flow-field"]').filter({ hasText: "1.15 m per mm/s" }).waitFor();
  await shot(page, "seepage-curve-field.png");

  // Keep plot data ranges and physical units independent from display dimensions.
  const plot = { kind: "plot", width: 4.35, height: 2.25,
    x: { label: "Distance", unit: "m", min: 0, max: 6 },
    y: { label: "Hydraulic head", unit: "m", min: 0, max: 3 },
    points: [[0, 2.7], [1.5, 2.45], [3, 1.9], [4.5, 1.15], [6, 0.62]],
  };
  const plotted = await commands(page, [
    { op: "clear" }, { op: "title", title: "Illustrative hydraulic head along the section" },
    { op: "add", object: { id: "head-plot", label: "Hydraulic head", color: "#90e2c8", geometry: plot } },
    { op: "camera", camera: { eye: [2.18, 1.05, 6.4], target: [2.18, 0.95, 0] } },
  ]);
  assert.deepEqual(plotted.objects[0].geometry, plot);
  const plotLabels = page.locator('.studio-drawing-label[data-object-id="head-plot"]:visible');
  await plotLabels.first().waitFor();
  assert.deepEqual(await plotLabels.allTextContents(), ["Hydraulic head (m) · 0 to 3", "Distance (m) · 0 to 6"]);
  await shot(page, "hydraulic-head-plot.png");
  await instance.close();
  instance = undefined;
  page = await launch();
  assert.deepEqual(await load(page), plotted);
  const model = await commands(page, JSON.parse(await readFile(resolve(root,"docs/benchmarks/continuity.json"),"utf8")));
  await page.locator('[data-parameter="D"]').fill("0.6");
  await page.getByRole("button",{name:"Update model"}).click();
  const changed = await reaches(page,model.revision+1);
  assert.equal(changed.objects.find(o=>o.id==="wall").geometry.stations[3].bore,.3);
  assert.match(await page.locator("#parameter-results").innerText(),/1\.41471/);
  await shot(page,"parameters.png");
  for (const [subject,name,value] of [["circle","R",2],["hydrostatic","H",4.5],
    ["beam-span","L",8],["survey","rise",-2],["soil","K",.5]]) {
    const fixture = JSON.parse(await readFile(resolve(root,"docs/benchmarks/"+subject+".json"),"utf8"));
    const revision = (await commands(page,fixture)).revision;
    await page.locator('[data-parameter="'+name+'"]').fill(String(value));
    await page.getByRole("button",{name:"Update model"}).click();
    const updated = await reaches(page,revision+1);
    assert.equal(updated.model.inputs.find(p=>p.name===name).value,value);
    await shot(page,subject+".png");
  }
  assert.deepEqual(pageErrors, []);
  console.log("Scene Studio passed: authoring, assemblies, timelines, reusable drawing, and restart.");
} finally {
  await instance?.close();
  await rm(profile, { recursive: true, force: true });
}

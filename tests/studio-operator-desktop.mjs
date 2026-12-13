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

async function availablePort() {
  const server = createServer();
  await new Promise((done, fail) => server.once("error", fail).listen(0, "127.0.0.1", done));
  const { port } = server.address();
  await new Promise((done, fail) => server.close(error => error ? fail(error) : done()));
  return port;
}

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const profile = await mkdtemp(resolve(tmpdir(), "axiom-operator-"));
const token = randomBytes(32).toString("base64url");
const port = await availablePort();
const endpoint = new URL(`http://127.0.0.1:${port}/mcp`);
const evidence = resolve(process.env.AXIOM_EVIDENCE_DIR ?? resolve(root, "test-results", "studio"));
await mkdir(evidence, { recursive: true });
const client = new Client({ name: "axiom-live-inspection-test", version: "1.0.0" });
let desktop;

try {
  desktop = await _electron.launch({
    cwd: root,
    executablePath: electronPath,
    args: [".", "--axiom-studio", "--axiom-operator", "--force-device-scale-factor=1"],
    env: { ...process.env, AXIOM_DATA_DIR: profile, AXIOM_OPERATOR_PORT: String(port), AXIOM_OPERATOR_TOKEN: token },
  });
  const page = await desktop.firstWindow();
  await page.locator('[data-primitive="box"]').waitFor();
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await fetch(endpoint, { headers: { Authorization: "Bearer " + token, Origin: "https://example.test" } })).status, 403);
  await client.connect(new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization: "Bearer " + token } },
  }));
  const observe = async () => {
    const response = await client.callTool({ name: "scene_observe", arguments: {} });
    assert.notEqual(response.isError, true);
    return response.structuredContent;
  };
  const apply = async (baseRevision, commands) => {
    const response = await client.callTool({ name: "scene_apply", arguments: { baseRevision, commands } });
    assert.notEqual(response.isError, true);
    return response.structuredContent.receipt;
  };
  const nextView = async predicate => {
    const deadline = Date.now() + 10_000;
    do {
      const state = await observe();
      if (state.view && predicate(state)) return state;
      await sleep(100);
    } while (Date.now() < deadline);
    throw new Error("Timed out waiting for the viewport report.");
  };

  const initial = await observe();
  const built = await apply(initial.revision, [
    { op: "title", title: "Bearing inspection" },
    { op: "add", object: { id: "bearing-a", label: "Bearing", position: [-0.9, 0, 0], geometry: { kind: "box", size: [0.9, 0.6, 0.8] } } },
    { op: "add", object: { id: "bearing-b", label: "Bearing", color: "#89bbc9", position: [0.9, 0, 0], geometry: { kind: "box", size: [0.9, 0.6, 0.8] } } },
    { op: "add", object: { id: "far", label: "Reference outside camera", position: [70, 0, 0], geometry: { kind: "box", size: [1, 1, 1] } } },
    { op: "camera", camera: { eye: [2.2, 2.1, 6], target: [0, 0, 0] } },
  ]);
  assert.equal(built.ok, true);
  await page.locator('#studio-object-list [data-object-id="bearing-b"]').click();
  const selected = await nextView(state => state.revision === built.scene.revision && state.view.selectedId === "bearing-b");
  assert.deepEqual(selected.objects.filter(object => object.label === "Bearing").map(object => object.id), ["bearing-a", "bearing-b"]);
  assert.equal(selected.view.views[0].objects.find(object => object.id === "far").state, "outside");
  assert.equal(selected.view.views[0].objects.find(object => object.id === "bearing-b").state, "visible");
  assert.equal(selected.lastChange.action, "apply");

  const target = selected.view.selectedId;
  const receipt = await apply(selected.revision, [
    { op: "transform", id: target, rotation: [0, 0.6, 0] },
    { op: "isolate", id: target },
    { op: "frame", id: target, view: "iso" },
  ]);
  assert.equal(receipt.ok, true);
  const framed = await nextView(state => state.revision === receipt.scene.revision
    && state.view.views[0].objects.some(object => object.id === target && object.state === "visible")
    && Math.hypot(...state.view.views[0].camera.eye.map((value, i) => value - state.camera.eye[i])) < 0.001);
  assert.deepEqual(framed.lastChange.edited, [target]);
  assert.ok(framed.lastChange.affected.includes("bearing-a"));
  assert.equal(framed.lastChange.cameraChanged, true);
  assert.equal(framed.view.views[0].objects.find(object => object.id === "bearing-a").state, "hidden");
  assert.equal((await apply(selected.revision, [{ op: "clear" }])).ok, false);
  assert.equal((await observe()).revision, framed.revision);
  await page.screenshot({ path: resolve(evidence, "operator-observation.png"), animations: "disabled" });
  const offscreen = selected.view.views[0].warnings.find(w=>w.issue==="outside" && w.id==="far");
  assert.ok(offscreen);
  const refit = await apply(framed.revision, [
    {op:"isolate",id:null}, {op:"inspect",targets:[offscreen.id]},
  ]);
  assert.ok(refit.ok);
  const recovered = await nextView(state=>state.revision===refit.scene.revision && state.view.views[0].inspection);
  const check = recovered.view.views[0].inspection;
  assert.equal(check.action,"reframed");
  assert.ok(check.before.some(f=>f.id===offscreen.id && f.issue==="outside"));
  assert.deepEqual(check.remaining,[]);
  assert.ok(check.raster.coverage.find(item=>item.id===offscreen.id).pixels>100);
  assert.equal(recovered.lastChange.cameraChanged,false);
  console.log("Live operator passed: authentication, selection with duplicate labels, offscreen detection, edit, camera confirmation, isolation, stale edit.");
} finally {
  await client.close();
  await desktop?.close();
  await rm(profile, { recursive: true, force: true });
}

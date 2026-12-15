import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import electronPath from "electron";
import { _electron } from "playwright";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const profile = await mkdtemp(resolve(tmpdir(), "axiom-desktop-"));
const evidence = resolve(process.env.AXIOM_EVIDENCE_DIR ?? resolve(root, "test-results"));
const checkInstalledAgy = process.argv.includes("--check-agy");
await mkdir(evidence, { recursive: true });

let instance;
const pageErrors = [];
async function launch({ mock = true, windowed = true } = {}) {
  instance = await _electron.launch({
    executablePath: electronPath,
    cwd: root,
    args: [".", "--force-device-scale-factor=1", ...(windowed ? ["--axiom-windowed"] : []),
      ...(mock ? ["--axiom-mock"] : [])],
    env: { ...process.env, AXIOM_DATA_DIR: profile },
  });
  instance.process().stderr?.on("data", data => {
    if (process.env.AXIOM_TEST_VERBOSE === "1") process.stderr.write(data);
  });
  const page = await instance.firstWindow();
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.locator("#app[data-status]").waitFor();
  await page.locator("#app:not([data-intro])").waitFor();
  return page;
}

async function submit(page, message) {
  await page.keyboard.press("Backquote");
  const question = page.locator("#question");
  await question.fill(message);
  await question.press("Enter");
  await page.locator("#console[inert]").waitFor({ state: "attached" });
}

async function frames(page) {
  return page.evaluate(() => new Promise(resolve => {
    const gaps = [];
    let previous;
    function measure(timestamp) {
      if (previous !== undefined) gaps.push(timestamp - previous);
      previous = timestamp;
      if (gaps.length < 60) requestAnimationFrame(measure);
      else {
        const sorted = [...gaps].sort((a, b) => a - b);
        resolve({ frames: gaps.length, medianMs: sorted[30], p95Ms: sorted[56] });
      }
    }
    requestAnimationFrame(measure);
  }));
}

try {
  let page = await launch();
  const renderer = await page.locator("#app").getAttribute("data-renderer");
  assert.ok(renderer === "webgl" || renderer === "2d");
  assert.equal(await page.evaluate(() => typeof window.require), "undefined");
  assert.equal(await page.evaluate(() => typeof window.axiom.send), "function");
  const prefs = await instance.evaluate(({ BrowserWindow }) => {
    const { sandbox, contextIsolation, nodeIntegration } = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
    return { sandbox, contextIsolation, nodeIntegration };
  });
  assert.deepEqual(prefs, { sandbox: true, contextIsolation: true, nodeIntegration: false });

  const world = page.locator("#world");
  await page.screenshot({ path: resolve(evidence, "idle.png") });
  let particlesMoved = false;
  if (renderer === "webgl") {
    const before = await world.screenshot();
    await page.waitForTimeout(350);
    particlesMoved = !(await world.screenshot()).equals(before);
    assert.ok(particlesMoved, "Idle WebGL frames should change over time");
  }
  const idleFrames = await frames(page);

  await page.keyboard.press("Backquote");
  await page.locator("#console[data-open=true]").waitFor();
  assert.equal(await page.locator("#question").evaluate(node => node === document.activeElement), true);
  await page.screenshot({ path: resolve(evidence, "console.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await page.locator("#console[inert]").waitFor({ state: "attached" });

  await submit(page, "Teach me the parallel axis theorem");
  await page.locator("#lesson[data-revision='1']").waitFor();
  assert.match(await page.locator("#lesson-heading").innerText(), /parallel axis theorem/i);
  assert.equal((await page.evaluate(() => window.axiom.load())).scene.revision, 1);
  await page.waitForTimeout(800);
  await page.screenshot({ path: resolve(evidence, "lesson.png") });
  const lessonFrames = await frames(page);
  if (renderer === "webgl") {
    const label = page.locator('[data-spatial-label="offset"]');
    const initial = await label.boundingBox();
    const { width, height } = await world.boundingBox();
    await page.mouse.move(width * 0.65, height * 0.52);
    await page.mouse.down();
    await page.mouse.move(width * 0.75, height * 0.42, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(350);
    const orbited = await label.boundingBox();
    assert.ok(initial && orbited && Math.hypot(initial.x - orbited.x, initial.y - orbited.y) > 4);
  }

  await submit(page, "I think the transfer is linear and it will double");
  let transitionBefore;
  if (renderer === "webgl") transitionBefore = await world.screenshot();
  await page.locator("#lesson[data-revision='2']").waitFor();
  const revised = await page.evaluate(() => window.axiom.load());
  assert.equal(revised.scene.camera, "front");
  assert.match(revised.misconception, /linearly/);
  assert.ok(Math.abs(revised.scene.result.totalM4 - 0.0416) < 1e-12);
  await page.waitForTimeout(800);
  if (transitionBefore) assert.ok(!(await world.screenshot()).equals(transitionBefore));
  await page.screenshot({ path: resolve(evidence, "follow-up.png") });

  await submit(page, "What if the rectangle is taller?");
  await page.locator("#stop").waitFor();
  const interruptStarted = performance.now();
  await page.keyboard.press("Escape");
  await page.locator("#app[data-status='stopped']").waitFor();
  const interruptMs = Math.round(performance.now() - interruptStarted);
  await page.waitForTimeout(850);
  assert.equal((await page.evaluate(() => window.axiom.load())).scene.revision, 2);

  await page.locator("#axis-distance").fill("0.100");
  await page.locator("#lesson[data-revision='3']").waitFor();
  assert.equal((await page.evaluate(() => window.axiom.load())).scene.section.distanceM, 0.1);
  await instance.close();
  instance = undefined;
  page = await launch({ windowed: false });
  assert.equal(await instance.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()), true);
  await page.locator("#lesson[data-revision='3']").waitFor();
  const resumed = await page.evaluate(() => window.axiom.load());
  assert.equal(resumed.scene.section.distanceM, 0.1);
  assert.match(resumed.misconception, /linearly/);
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
      return kind.startsWith("webgl") ? null : getContext.call(this, kind, ...options);
    };
  });
  await page.reload();
  await page.locator("#app[data-renderer='2d']").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#lesson[data-revision='3']").waitFor();
  assert.equal(await page.locator("#fallback-diagram").isVisible(), true);
  await page.screenshot({ path: resolve(evidence, "fallback.png") });
  if (checkInstalledAgy) {
    await instance.close();
    instance = undefined;
    page = await launch({ mock: false });
    await submit(page, "Teach me the parallel axis theorem");
    await page.locator("#app[data-status='error']").waitFor({ timeout: 65_000 });
    const live = await page.evaluate(() => window.axiom.load());
    assert.equal(live.provider, "agy");
    assert.match(live.error, /No student message was sent/);
    assert.equal(live.scene, null);
    await page.screenshot({ path: resolve(evidence, "agy-preflight.png") });
  }
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ renderer, particlesMoved, idleFrames, lessonFrames, interruptMs, mock: "passed", agyPreflight: checkInstalledAgy ? "blocked-before-prompt" : "skipped" }, null, 2));
} finally {
  await instance?.close();
  await rm(profile, { recursive: true, force: true });
}

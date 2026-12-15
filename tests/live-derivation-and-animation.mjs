import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const electronExe = require("electron");
const root = resolve(process.cwd());
const outDir = join(root, "test-results", "live-derivation-anim");
await mkdir(outDir, { recursive: true });

const port = 9349;
const dataDir = await mkdtemp(join(tmpdir(), "axiom-da-"));
const child = spawn(
  electronExe,
  [join(root, "build", "node", "src", "desktop", "main.js"), "--axiom-live", "--axiom-windowed", `--remote-debugging-port=${port}`],
  { cwd: root, env: { ...process.env, AXIOM_DATA_DIR: dataDir }, stdio: "pipe" },
);

async function waitForPage() {
  for (let i = 0; i < 60; i++) {
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      const page = browser.contexts()[0]?.pages()[0];
      if (page) {
        await page.waitForFunction(() => Boolean(window.axiomLearner), { timeout: 10000 });
        return { browser, page };
      }
    } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error("Electron CDP did not become ready");
}

async function askAndWait(page, question) {
  const t0 = Date.now();
  await page.evaluate(async (q) => { await window.axiomLearner.ask(q); }, question);
  const deadline = Date.now() + 150_000;
  let data;
  while (Date.now() < deadline) {
    data = await page.evaluate(() => window.axiomLearner.load());
    if (!data.state.pending) break;
    await new Promise(r => setTimeout(r, 900));
  }
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(1));
  return { data, elapsedSec };
}

try {
  const { browser, page } = await waitForPage();
  await page.setViewportSize({ width: 1280, height: 720 });

  // Test A: Arbitrary default physics animation (beam bending under increasing load)
  const anim = await askAndWait(page, "How does a beam bend under a downward load? Show it bending as the load increases.");
  await new Promise(r => setTimeout(r, 3500));
  await page.screenshot({ path: join(outDir, "anim-beam-bend.png") });
  const animResult = {
    passed: Boolean(anim.data.state.reply && !anim.data.state.failure && anim.data.scene.objects.length > 0),
    elapsedSec: anim.elapsedSec,
    cues: anim.data.scene.timeline?.length ?? 0,
    objects: anim.data.scene.objects.length,
    replayVisible: await page.locator("#replay-motion").isVisible().catch(() => false),
    reply: anim.data.state.reply?.text ?? null,
    failure: anim.data.state.failure ?? null,
  };

  // Test B: Step-locked derivation with why, unitsCheck, color-coded terms & live slider
  const deriv = await askAndWait(page, "Derive the hydrostatic force on a vertical rectangular dam wall step by step with units and a live water depth slider.");
  await new Promise(r => setTimeout(r, 3500));
  await page.screenshot({ path: join(outDir, "deriv-step1.png") });
  const nextBtn = page.locator(".derivation button[aria-label='Next equation']");
  let stepped = false;
  if (await nextBtn.isVisible().catch(() => false) && await nextBtn.isEnabled().catch(() => false)) {
    await nextBtn.click();
    await new Promise(r => setTimeout(r, 600));
    stepped = true;
    await page.screenshot({ path: join(outDir, "deriv-step2.png") });
  }
  const derivResult = {
    passed: Boolean(deriv.data.state.reply && !deriv.data.state.failure && deriv.data.scene.objects.length > 0),
    elapsedSec: deriv.elapsedSec,
    steps: deriv.data.scene.model?.steps?.length ?? 0,
    hasWhy: Boolean(deriv.data.scene.model?.steps?.some(s => s.why)),
    hasUnits: Boolean(await page.locator(".derivation-units").isVisible().catch(() => false)),
    stepped,
    reply: deriv.data.state.reply?.text ?? null,
    failure: deriv.data.state.failure ?? null,
  };

  const summary = { passed: animResult.passed && derivResult.passed, animResult, derivResult };
  await writeFile(join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  await browser.close();
  if (!summary.passed) process.exitCode = 1;
} finally {
  child.kill();
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}

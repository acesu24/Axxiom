import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const electronExe = require("electron");
const root = resolve(process.cwd());
const outDir = join(root, "test-results", "live-phase8");
await mkdir(outDir, { recursive: true });

const port = 9345;
const dataDir = await mkdtemp(join(tmpdir(), "axiom-phase8-"));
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

async function askAndWait(page, question, shotName) {
  const t0 = Date.now();
  await page.evaluate(async (q) => { await window.axiomLearner.ask(q); }, question);
  const deadline = Date.now() + 150_000;
  let data;
  while (Date.now() < deadline) {
    data = await page.evaluate(() => window.axiomLearner.load());
    if (!data.state.pending) break;
    await new Promise(r => setTimeout(r, 1000));
  }
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(1));
  await new Promise(r => setTimeout(r, 3200));
  await page.screenshot({ path: join(outDir, shotName) });
  return {
    question,
    passed: Boolean(data.state.reply && !data.state.failure && data.scene.objects.length > 0),
    elapsedSec,
    objects: data.scene.objects.length,
    reply: data.state.reply?.text ?? null,
    failure: data.state.failure ?? null,
  };
}

try {
  const { browser, page } = await waitForPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  const turn1 = await askAndWait(page, "Why does bending happen in a beam?", "turn1-intuitive-3d.png");
  const turn2 = await askAndWait(page, "I still don't understand — can you show what happens inside the cross-section?", "turn2-cutaway-adapted.png");
  const summary = { passed: turn1.passed && turn2.passed, turn1, turn2 };
  await writeFile(join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  await browser.close();
  if (!summary.passed) process.exitCode = 1;
} finally {
  child.kill();
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}

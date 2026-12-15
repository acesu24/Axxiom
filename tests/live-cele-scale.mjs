import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import electron from "electron";
import { _electron } from "playwright";
import { CELE_BENCHMARK_CORPUS } from "../build/node/tests/cele-benchmark-corpus.js";

// 15 unseen questions (3 per pillar) with zero overlap with prior live runs.
const targetIds = [
  // MSTE (3)
  "mste-04", "mste-07", "mste-15",
  // HGE (3)
  "hge-05", "hge-08", "hge-12",
  // PSAD (3)
  "psad-02", "psad-07", "psad-08",
  // Cross-disciplinary (3)
  "cross-03", "cross-06", "cross-14",
  // Ambiguous conceptual (3)
  "ambiguous-05", "ambiguous-11", "ambiguous-16",
];

const cases = targetIds.map(id => {
  const found = CELE_BENCHMARK_CORPUS.find(q => q.id === id);
  if (!found) throw new Error(`Missing benchmark id ${id}`);
  return found;
});

const dir = resolve(process.env.AXIOM_SCALE_DIR ?? "test-results/live-cele-scale");
await mkdir(dir, { recursive: true });
const selected = process.argv.slice(2);
const summary = [];

for (const item of cases) {
  if (selected.length && !selected.includes(item.id)) continue;
  const profile = await mkdtemp(join(tmpdir(), "axiom-scale-"));
  let app;
  const started = Date.now();
  try {
    app = await _electron.launch({
      executablePath: electron,
      args: [".", "--axiom-live", "--axiom-windowed", "--force-device-scale-factor=1"],
      env: { ...process.env, AXIOM_DATA_DIR: profile },
    });
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.getByText("AGY · Live", { exact: true }).waitFor();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720));
    const read = () => page.evaluate(() => window.axiomLearner.load());
    assert.equal((await read()).scene.revision, 0);
    await page.keyboard.press("Backquote");
    await page.locator("#question").fill(item.prompt);
    await page.keyboard.press("Enter");
    let count = 0;
    console.log(`[${item.id}] (${item.subject}) submitted:`, item.prompt);
    for (;;) {
      const { state, diagnostics } = await read();
      for (const d of diagnostics.slice(count)) console.log(`[${item.id}]`, d.attempt, d.stage, d.ms + "ms", d.detail.slice(0, 120));
      count = diagnostics.length;
      if (!state.pending && state.sequence >= 2) break;
      assert.ok(Date.now() - started < 240000, "Turn timeout");
      await page.waitForTimeout(500);
    }
    const elapsedSec = Number(((Date.now() - started) / 1000).toFixed(1));
    const result = await read();
    const { scene, state, diagnostics } = result;
    await writeFile(join(dir, item.id + ".json"), JSON.stringify(result, null, 2));
    await page.waitForTimeout(3000);
    const shotPath = join(dir, item.id + ".png");
    await page.screenshot({ path: shotPath });
    const lastStage = diagnostics.at(-1)?.stage;
    const passed = !state.failure && scene.revision >= 1 && (lastStage === "presented" || lastStage === "mcp-presented") && errors.length === 0;
    summary.push({
      id: item.id,
      subject: item.subject,
      prompt: item.prompt,
      passed,
      elapsedSec,
      attempts: diagnostics.filter(d => !d.stage.startsWith("tool:")).length,
      objects: scene.objects.length,
      tokens: diagnostics.at(-1)?.tokens ?? null,
      failure: state.failure ?? (errors.length ? errors.join("; ") : null),
      screenshot: shotPath,
    });
    const passCount = summary.filter(s => s.passed).length;
    console.log(`[${item.id}] ${passed ? "PASS" : "FAIL"} (${elapsedSec}s, ${summary.at(-1).attempts} att, ${scene.objects.length} obj) | Running: ${passCount}/${summary.length}`);
  } catch (e) {
    summary.push({
      id: item.id,
      subject: item.subject,
      prompt: item.prompt,
      passed: false,
      elapsedSec: Number(((Date.now() - started) / 1000).toFixed(1)),
      failure: e.message,
    });
    console.error(`[${item.id}] ERROR:`, e.message);
  } finally {
    await app?.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
    await writeFile(join(dir, "summary.json"), JSON.stringify(summary, null, 2));
  }
}

const passedTotal = summary.filter(s => s.passed).length;
console.log(`FINAL SCALE SCORE: ${passedTotal}/${summary.length} (${Math.round((passedTotal / Math.max(1, summary.length)) * 100)}%)`);

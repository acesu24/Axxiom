import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import electron from "electron";
import { _electron } from "playwright";

// 5 unseen questions covering all 5 pillars of the 200-question CELE corpus.
const cases = [
  { id: "mste-superelevation", subject: "MSTE", question: "How does superelevation prevent a vehicle from skidding outward on a horizontal curve?" },
  { id: "hge-sluice-gate", subject: "HGE", question: "Show why the center of pressure on a vertical submerged gate is below its centroid." },
  { id: "psad-column-buckling", subject: "PSAD", question: "Show why a slender column buckles laterally at Euler's critical load compared to a short column." },
  { id: "cross-dam-overturning", subject: "cross", question: "Show how hydrostatic water pressure behind a concrete dam creates overturning moment and base bearing stress." },
  { id: "ambiguous-arch-thrust", subject: "ambiguous", question: "Why do arches carry heavy loads without sagging?" },
];

const dir = resolve(process.env.AXIOM_BATCH_DIR ?? "test-results/live-cele-batch");
await mkdir(dir, { recursive: true });
const selected = process.argv.slice(2);
const summary = [];

for (const item of cases) {
  if (selected.length && !selected.includes(item.id)) continue;
  const profile = await mkdtemp(join(tmpdir(), "axiom-cele-batch-"));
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
    await page.locator("#question").fill(item.question);
    await page.keyboard.press("Enter");
    let count = 0;
    console.log(`[${item.id}] submitted:`, item.question);
    for (;;) {
      const { state, diagnostics } = await read();
      for (const d of diagnostics.slice(count)) console.log(`[${item.id}]`, d);
      count = diagnostics.length;
      if (!state.pending && state.sequence >= 2) break;
      assert.ok(Date.now() - started < 240000, "Turn timeout");
      await page.waitForTimeout(500);
    }
    const elapsedSec = Number(((Date.now() - started) / 1000).toFixed(1));
    const result = await read();
    const { scene, state, diagnostics } = result;
    await writeFile(join(dir, item.id + ".json"), JSON.stringify(result, null, 2));
    await page.waitForTimeout(3500);
    const shotPath = join(dir, item.id + ".png");
    await page.screenshot({ path: shotPath });
    const lastStage = diagnostics.at(-1)?.stage;
    const passed = !state.failure && scene.revision >= 1 && (lastStage === "presented" || lastStage === "mcp-presented") && errors.length === 0;
    summary.push({
      id: item.id,
      subject: item.subject,
      passed,
      elapsedSec,
      attempts: diagnostics.filter(d => !d.stage.startsWith("tool:")).length,
      objects: scene.objects.length,
      failure: state.failure ?? (errors.length ? errors.join("; ") : null),
      screenshot: shotPath,
    });
    console.log(`[${item.id}] ${passed ? "PASS" : "FAIL"} (${elapsedSec}s) objects=${scene.objects.length} ${state.failure ?? ""}`);
  } catch (e) {
    summary.push({ id: item.id, subject: item.subject, passed: false, elapsedSec: Number(((Date.now() - started) / 1000).toFixed(1)), failure: e.message });
    console.error(`[${item.id}] ERROR:`, e.message);
  } finally {
    await app?.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

await writeFile(join(dir, "summary.json"), JSON.stringify(summary, null, 2));
console.log("BATCH SUMMARY:", JSON.stringify(summary, null, 2));

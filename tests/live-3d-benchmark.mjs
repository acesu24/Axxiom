import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import electron from "electron";
import { _electron } from "playwright";

const cases = [
  { id: "hge-retaining-wall", subject: "HGE", question: "Show how a concrete retaining wall holds back soil with Rankine active earth pressure.", followup: "Add a uniform surcharge load on top of the backfill soil and show how the lateral pressure shifts." },
  { id: "psad-truss-3d", subject: "PSAD", question: "Show a simple triangular 3D roof truss carrying a downward load at the peak, distinguishing tension and compression members." },
  { id: "mste-vertical-curve", subject: "MSTE", question: "Visualize a symmetrical crest vertical curve connecting an uphill grade to a downhill grade with the high point marked." },
];

const dir = resolve(process.env.AXIOM_BENCH_DIR ?? "test-results/live-3d");
await mkdir(dir, { recursive: true });
const selected = process.argv.slice(2);
const summary = [];

for (const item of cases) {
  if (selected.length && !selected.includes(item.id)) continue;
  const profile = await mkdtemp(join(tmpdir(), "axiom-3d-bench-"));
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
      assert.ok(Date.now() - started < 300000, "Turn timeout");
      await page.waitForTimeout(500);
    }
    const elapsedSec = Number(((Date.now() - started) / 1000).toFixed(1));
    const result = await read();
    const { scene, state, diagnostics } = result;
    await writeFile(join(dir, item.id + ".json"), JSON.stringify(result, null, 2));
    await page.waitForTimeout(4000);
    const shotPath = join(dir, item.id + ".png");
    await page.screenshot({ path: shotPath });
    const lastStage = diagnostics.at(-1)?.stage;
    const passed = !state.failure && scene.revision >= 1 && (lastStage === "presented" || lastStage === "mcp-presented") && errors.length === 0;
    let followupResult = null;
    if (passed && item.followup) {
      const fStart = Date.now();
      const prevSeq = state.sequence;
      await page.keyboard.press("Backquote");
      await page.locator("#question").fill(item.followup);
      await page.keyboard.press("Enter");
      console.log(`[${item.id}-followup] submitted:`, item.followup);
      for (;;) {
        const cur = await read();
        for (const d of cur.diagnostics.slice(count)) console.log(`[${item.id}-followup]`, d);
        count = cur.diagnostics.length;
        if (!cur.state.pending && cur.state.sequence >= prevSeq + 2) break;
        assert.ok(Date.now() - fStart < 240000, "Follow-up timeout");
        await page.waitForTimeout(500);
      }
      const fElapsed = Number(((Date.now() - fStart) / 1000).toFixed(1));
      const fRead = await read();
      await page.waitForTimeout(3000);
      const fShot = join(dir, item.id + "-followup.png");
      await page.screenshot({ path: fShot });
      const fStage = fRead.diagnostics.at(-1)?.stage;
      followupResult = {
        passed: !fRead.state.failure && fRead.scene.revision > scene.revision && (fStage === "presented" || fStage === "mcp-presented"),
        elapsedSec: fElapsed,
        stage: fStage,
        detail: fRead.diagnostics.at(-1)?.detail,
        objects: fRead.scene.objects.length,
        screenshot: fShot,
      };
      console.log(`[${item.id}-followup] ${followupResult.passed ? "PASS" : "FAIL"} (${fElapsed}s) objects=${fRead.scene.objects.length}`);
    }
    summary.push({
      id: item.id,
      subject: item.subject,
      passed,
      elapsedSec,
      stage: lastStage,
      detail: diagnostics.at(-1)?.detail,
      attempts: diagnostics.filter(d => !d.stage.startsWith("tool:")).length,
      tools: diagnostics.filter(d => d.stage.startsWith("tool:")).map(d => d.stage),
      objects: scene.objects.length,
      failure: state.failure ?? (errors.length ? errors.join("; ") : null),
      screenshot: shotPath,
      ...(followupResult && { followup: followupResult }),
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
console.log("SUMMARY:", JSON.stringify(summary, null, 2));

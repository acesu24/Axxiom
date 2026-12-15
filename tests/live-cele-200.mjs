import { spawn } from "node:child_process";
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { CELE_BENCHMARK_CORPUS } from "../build/node/tests/cele-benchmark-corpus.js";

const require = createRequire(import.meta.url);
const electronExe = require("electron");
const root = resolve(process.cwd());
const outDir = join(root, "test-results", "live-cele-200");
await mkdir(outDir, { recursive: true });
const jsonlPath = join(outDir, "results.jsonl");

// Load already-completed records for seamless resume
const completed = new Map();
try {
  const existing = await readFile(jsonlPath, "utf8");
  for (const line of existing.split("\n")) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    if (rec?.id) completed.set(rec.id, rec);
  }
} catch {}

// Run follow-up on every 10th question (20 multi-turn follow-ups across all 5 pillars)
const FOLLOWUP_INDICES = new Set(Array.from({ length: 20 }, (_, i) => i * 10));

let port = 9360;
let activeChild = null;
let activeBrowser = null;
let activePage = null;
let activeDataDir = null;

async function stopElectron() {
  try { await activeBrowser?.close(); } catch {}
  try { activeChild?.kill(); } catch {}
  if (activeDataDir) {
    await rm(activeDataDir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  }
  activeBrowser = null;
  activePage = null;
  activeChild = null;
  activeDataDir = null;
}

async function startElectron() {
  await stopElectron();
  port = port >= 9390 ? 9360 : port + 1;
  activeDataDir = await mkdtemp(join(tmpdir(), "axiom-200-"));
  activeChild = spawn(
    electronExe,
    [join(root, "build", "node", "src", "desktop", "main.js"), "--axiom-live", "--axiom-windowed", `--remote-debugging-port=${port}`],
    { cwd: root, env: { ...process.env, AXIOM_DATA_DIR: activeDataDir }, stdio: "pipe" },
  );
  for (let i = 0; i < 60; i++) {
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      const page = browser.contexts()[0]?.pages()[0];
      if (page) {
        await page.waitForFunction(() => Boolean(window.axiomLearner), { timeout: 10000 });
        await page.setViewportSize({ width: 1280, height: 720 });
        activeBrowser = browser;
        activePage = page;
        return;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error("Electron CDP did not become ready");
}

async function runTurn(prompt) {
  const t0 = Date.now();
  await activePage.evaluate(async (q) => { await window.axiomLearner.ask(q); }, prompt);
  const deadline = Date.now() + 140_000;
  let data = null;
  while (Date.now() < deadline) {
    data = await activePage.evaluate(() => window.axiomLearner.load());
    if (!data.state.pending) break;
    await new Promise(r => setTimeout(r, 800));
  }
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(1));
  if (!data || data.state.pending) {
    try { await activePage.evaluate(() => window.axiomLearner.cancel()); } catch {}
    return { passed: false, elapsedSec, attempts: 0, objects: 0, tokens: null, failure: "Turn timeout (>140s)" };
  }
  const passed = Boolean(data.state.reply && !data.state.failure && data.scene.objects.length > 0);
  const lastTurnId = data.state.reply?.turnId ?? data.diagnostics?.at(-1)?.turnId;
  const diags = (data.diagnostics ?? []).filter(d => d.turnId === lastTurnId);
  const attempts = diags.reduce((m, d) => Math.max(m, d.attempt ?? 1), 1);
  const tokens = diags.reduce((s, d) => s + (d.tokens ?? 0), 0) || null;
  return {
    passed,
    elapsedSec,
    attempts,
    objects: data.scene.objects.length,
    tokens,
    failure: passed ? null : (data.state.failure ?? "Unknown failure"),
  };
}

let sinceRecycle = 0;
try {
  await startElectron();
  for (let i = 0; i < CELE_BENCHMARK_CORPUS.length; i++) {
    const item = CELE_BENCHMARK_CORPUS[i];
    if (completed.has(item.id)) continue;

    if (sinceRecycle >= 15) {
      await startElectron();
      sinceRecycle = 0;
    }

    let first;
    let followup = null;
    try {
      // Clear previous scene if not fresh
      if (sinceRecycle > 0) {
        // Start each independent benchmark question cleanly without carrying stale objects
        // (startElectron every 15 items; in-between, prompt naturally triggers {"op":"clear"} for new topics)
      }
      first = await runTurn(item.prompt);
      if (first.passed && FOLLOWUP_INDICES.has(i)) {
        followup = await runTurn(item.followup);
      }
      if (i % 20 === 0 || !first.passed) {
        await new Promise(r => setTimeout(r, 800));
        await activePage.screenshot({ path: join(outDir, `${item.id}.png`) }).catch(() => {});
      }
    } catch (err) {
      first = { passed: false, elapsedSec: 0, attempts: 0, objects: 0, tokens: null, failure: String(err?.message ?? err).slice(0, 200) };
      await startElectron();
      sinceRecycle = 0;
    }

    sinceRecycle++;
    const record = {
      index: i + 1,
      id: item.id,
      subject: item.subject,
      prompt: item.prompt,
      ...first,
      ...(followup ? { followup: { prompt: item.followup, ...followup } } : {}),
    };
    completed.set(item.id, record);
    await appendFile(jsonlPath, JSON.stringify(record) + "\n");

    const all = Array.from(completed.values());
    const passCount = all.filter(r => r.passed).length;
    const fuAll = all.filter(r => r.followup);
    const fuPass = fuAll.filter(r => r.followup.passed).length;
    console.log(
      `[${all.length}/${CELE_BENCHMARK_CORPUS.length}] ${item.id} (${item.subject}): ${first.passed ? "PASS" : "FAIL"} ${first.elapsedSec}s att=${first.attempts} obj=${first.objects}` +
      (followup ? ` | FU: ${followup.passed ? "PASS" : "FAIL"} ${followup.elapsedSec}s` : "") +
      ` | Total: ${passCount}/${all.length} (${((passCount / all.length) * 100).toFixed(1)}%)` +
      (fuAll.length ? ` FU:${fuPass}/${fuAll.length}` : "")
    );
  }
} finally {
  await stopElectron();
}

const all = CELE_BENCHMARK_CORPUS.map(q => completed.get(q.id)).filter(Boolean);
const bySubject = {};
for (const r of all) {
  bySubject[r.subject] ??= { total: 0, passed: 0, avgSec: 0, times: [] };
  bySubject[r.subject].total++;
  if (r.passed) {
    bySubject[r.subject].passed++;
    bySubject[r.subject].times.push(r.elapsedSec);
  }
}
for (const s of Object.values(bySubject)) {
  s.avgSec = s.times.length ? Number((s.times.reduce((a, b) => a + b, 0) / s.times.length).toFixed(1)) : 0;
  delete s.times;
}
const passed = all.filter(r => r.passed);
const times = passed.map(r => r.elapsedSec).sort((a, b) => a - b);
const medianSec = times.length ? times[Math.floor(times.length / 2)] : 0;
const avgSec = times.length ? Number((times.reduce((a, b) => a + b, 0) / times.length).toFixed(1)) : 0;
const followups = all.filter(r => r.followup);
const followupsPassed = followups.filter(r => r.followup.passed);
const summary = {
  total: all.length,
  passed: passed.length,
  passRatePct: Number(((passed.length / all.length) * 100).toFixed(1)),
  medianSec,
  avgSec,
  followupsTotal: followups.length,
  followupsPassed: followupsPassed.length,
  followupRatePct: followups.length ? Number(((followupsPassed.length / followups.length) * 100).toFixed(1)) : 0,
  bySubject,
  failures: all.filter(r => !r.passed).map(r => ({ id: r.id, subject: r.subject, elapsedSec: r.elapsedSec, failure: r.failure })),
};
await writeFile(join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
console.log("\n=== FINAL 200-QUESTION SUMMARY ===");
console.log(JSON.stringify(summary, null, 2));

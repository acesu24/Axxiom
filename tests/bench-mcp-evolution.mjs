import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import electron from "electron";
import { _electron } from "playwright";

const args = process.argv.slice(2);
const modeArg = args.find(a => a.startsWith("--mode="))?.slice("--mode=".length) ?? "warm-json";
const tagArg = args.find(a => a.startsWith("--tag="))?.slice("--tag=".length) ?? modeArg;
const modelArg = args.find(a => a.startsWith("--model="))?.slice("--model=".length);
const recycleArg = args.find(a => a.startsWith("--recycle="))?.slice("--recycle=".length);
const earlyCompleteArg = args.includes("--early-complete");
const onlyIds = args.filter(a => !a.startsWith("--"));

const SUITE = [
  {
    id: "simple-concept",
    category: "Simple conceptual",
    question: "Show a simply supported beam carrying a center point load.",
    followup: "Move the point load closer to the left support and show how the reactions change.",
  },
  {
    id: "engineering-weir",
    category: "Standard engineering",
    question: "Visualize water flowing over a sharp-crested rectangular weir with upstream head H labeled.",
  },
  {
    id: "procedural-radial",
    category: "Complex procedural 3D",
    question: "Build a circular ring of 16 evenly spaced columns supporting a cylindrical dome roof.",
  },
  {
    id: "cross-orbital",
    category: "Unseen cross-domain",
    question: "Visualize an elliptical planetary orbit with the sun at one focus and velocity vectors showing faster speed at perihelion.",
  },
];

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(1));
}

const outDir = resolve(process.env.AXIOM_BENCH_DIR ?? `test-results/bench-${tagArg}`);
await mkdir(outDir, { recursive: true });

const electronFlags = [".", "--axiom-live", "--axiom-windowed", "--force-device-scale-factor=1"];
if (modeArg === "cold-json") electronFlags.push("--axiom-cold");
if (modeArg === "native-mcp") electronFlags.push("--axiom-live-mcp");
if (modelArg) electronFlags.push(`--axiom-model=${modelArg}`);
if (recycleArg) electronFlags.push(`--axiom-mcp-recycle=${recycleArg}`);
if (earlyCompleteArg) electronFlags.push("--axiom-mcp-early-complete");

const profile = await mkdtemp(join(tmpdir(), `axiom-bench-${tagArg}-`));
const appBootStart = Date.now();
const app = await _electron.launch({
  executablePath: electron,
  args: electronFlags,
  env: { ...process.env, AXIOM_DATA_DIR: profile },
});

const results = [];
try {
  const page = await app.firstWindow();
  const pageErrors = [];
  page.on("pageerror", e => pageErrors.push(e.message));
  await page.getByText("AGY · Live", { exact: true }).waitFor({ timeout: 30000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720));
  const appBootMs = Date.now() - appBootStart;
  // Wait briefly for warm session background init if not cold-json, distinguishing startup from question latency
  if (modeArg !== "cold-json") {
    await page.waitForTimeout(3500);
  }
  const read = () => page.evaluate(() => window.axiomLearner.load());

  async function runQuestion(id, category, question, isFollowup = false) {
    const before = await read();
    const prevSeq = before.state.sequence;
    const prevTelLen = (before.telemetry ?? []).length;
    const qStart = Date.now();
    await page.keyboard.press("Backquote");
    await page.locator("#question").fill(question);
    await page.keyboard.press("Enter");
    for (;;) {
      const cur = await read();
      if (!cur.state.pending && cur.state.sequence >= prevSeq + 2) break;
      if (Date.now() - qStart > 180000) throw new Error("Turn timeout (>180s)");
      await page.waitForTimeout(350);
    }
    const wallMs = Date.now() - qStart;
    // Wait for globe-to-geometry flight animation (~2.4s) & async native-mcp telemetry flush (outside wallMs)
    await page.waitForTimeout(2800);
    // In native-mcp normal mode, wait up to 5s extra if telemetry hasn't flushed yet after scene_exec autoPresent
    let after = await read();
    for (let waitI = 0; waitI < 12 && (after.telemetry ?? []).length <= prevTelLen; waitI++) {
      await page.waitForTimeout(400);
      after = await read();
    }
    const tel = (after.telemetry ?? []).slice(prevTelLen).at(-1) ?? null;
    const diags = (after.diagnostics ?? []).filter(d => tel && d.turnId === tel.turnId);
    const passed = !after.state.failure && after.scene.revision > before.scene.revision && pageErrors.length === 0;
    const shotPath = join(outDir, `${id}.png`);
    await page.screenshot({ path: shotPath }).catch(() => {});
    const entry = {
      id,
      category,
      isFollowup,
      passed,
      wallMs,
      objects: after.scene.objects.length,
      failure: after.state.failure ?? (pageErrors.length ? pageErrors.join("; ") : null),
      telemetry: tel,
      diagnostics: diags,
      screenshot: shotPath,
    };
    results.push(entry);
    console.log(
      `[${tagArg}][${id}] ${passed ? "PASS" : "FAIL"} wall=${(wallMs / 1000).toFixed(2)}s ` +
      `present=${tel?.firstVerifiedPresentMs !== undefined ? (tel.firstVerifiedPresentMs / 1000).toFixed(2) + "s" : "-"} ` +
      `total=${tel?.totalTurnMs !== undefined ? (tel.totalTurnMs / 1000).toFixed(2) + "s" : "-"} ` +
      `inf=${tel ? (tel.modelInferenceMs / 1000).toFixed(2) + "s" : "-"} ` +
      `retry=${tel ? (tel.retryMs / 1000).toFixed(2) + "s" : "-"} ` +
      `in=${tel?.inputTokens ?? "-"} out=${tel?.outputTokens ?? "-"} think=${tel?.reasoningTokens ?? "-"} cache=${tel?.cachedTokens ?? "-"} ` +
      `tok=${tel?.totalTokens ?? "-"} rRounds=${tel?.remoteInferenceRounds ?? "-"} mcp=${tel?.mcpCallCount ?? "-"} ` +
      `toolDefB=${tel?.toolDefinitionBytes ?? "-"} toolResB=${tel?.toolResponseBytes ?? "-"} objs=${after.scene.objects.length}` +
      (entry.failure ? ` ERR=${entry.failure}` : ""),
    );
    return entry;
  }

  for (const item of SUITE) {
    if (onlyIds.length && !onlyIds.includes(item.id)) continue;
    const first = await runQuestion(item.id, item.category, item.question, false);
    if (first.passed && item.followup) {
      await runQuestion(`${item.id}-followup`, `${item.category} (follow-up)`, item.followup, true);
    }
  }

  const passedCount = results.filter(r => r.passed).length;
  const walls = results.map(r => r.wallMs);
  const presents = results.map(r => r.telemetry?.firstVerifiedPresentMs ?? 0).filter(v => v > 0);
  const totals = results.map(r => r.telemetry?.totalTurnMs ?? 0).filter(v => v > 0);
  const infs = results.map(r => r.telemetry?.modelInferenceMs ?? 0).filter(v => v > 0);
  const retries = results.map(r => r.telemetry?.retryMs ?? 0);
  const toks = results.map(r => r.telemetry?.totalTokens ?? 0).filter(v => v > 0);
  const inToks = results.map(r => r.telemetry?.inputTokens ?? 0).filter(v => v > 0);
  const outToks = results.map(r => r.telemetry?.outputTokens ?? 0).filter(v => v > 0);
  const thinkToks = results.map(r => r.telemetry?.reasoningTokens).filter(v => typeof v === "number");
  const cacheToks = results.map(r => r.telemetry?.cachedTokens).filter(v => typeof v === "number");
  const rRounds = results.map(r => r.telemetry?.remoteInferenceRounds ?? 0).filter(v => v > 0);
  const mcpCalls = results.map(r => r.telemetry?.mcpCallCount ?? 0);
  const toolDefBytes = results.map(r => r.telemetry?.toolDefinitionBytes ?? 0).filter(v => v > 0);
  const toolResBytes = results.map(r => r.telemetry?.toolResponseBytes ?? 0).filter(v => v > 0);
  const recycledCount = results.filter(r => r.telemetry?.recycledBeforeTurn).length;
  const mean = (arr) => arr.length ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : 0;
  const report = {
    mode: modeArg,
    model: modelArg ?? "gemini-4-neon-low",
    recycleThreshold: recycleArg ? Number(recycleArg) : undefined,
    earlyComplete: earlyCompleteArg,
    tag: tagArg,
    timestamp: new Date().toISOString(),
    appBootMs,
    summary: {
      total: results.length,
      passed: passedCount,
      failureRate: results.length ? Number(((results.length - passedCount) / results.length).toFixed(3)) : 0,
      wallP50Ms: percentile(walls, 50),
      wallP95Ms: percentile(walls, 95),
      wallMeanMs: mean(walls),
      firstPresentP50Ms: percentile(presents, 50),
      firstPresentMeanMs: mean(presents),
      totalTurnP50Ms: percentile(totals, 50),
      totalTurnMeanMs: mean(totals),
      inferenceP50Ms: percentile(infs, 50),
      inferenceP95Ms: percentile(infs, 95),
      retryMeanMs: mean(retries),
      inputTokensMean: mean(inToks),
      outputTokensMean: mean(outToks),
      reasoningTokensMean: thinkToks.length ? mean(thinkToks) : null,
      cachedTokensMean: cacheToks.length ? mean(cacheToks) : null,
      tokensP50: percentile(toks, 50),
      tokensMean: mean(toks),
      toolDefinitionBytes: toolDefBytes[0] ?? 0,
      toolResponseBytesMean: mean(toolResBytes),
      remoteInferenceRoundsMean: rRounds.length ? Number((rRounds.reduce((s, v) => s + v, 0) / rRounds.length).toFixed(2)) : 0,
      mcpCallsMean: mcpCalls.length ? Number((mcpCalls.reduce((s, v) => s + v, 0) / mcpCalls.length).toFixed(2)) : 0,
      recycledCount,
    },
    results,
  };
  await writeFile(join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log("\nREPORT SUMMARY:", JSON.stringify(report.summary, null, 2));
} finally {
  await app.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
}

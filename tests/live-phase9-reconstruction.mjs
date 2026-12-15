import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const electronExe = require("electron");
const root = resolve(process.cwd());
const outDir = join(root, "test-results", "live-phase9");
await mkdir(outDir, { recursive: true });

// Generate an authentic CELE textbook-style beam problem figure PNG in an offscreen canvas
async function makeProblemFigurePng(page) {
  return page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 460;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);

    // Header
    ctx.fillStyle = "#111827";
    ctx.font = "bold 24px Arial";
    ctx.fillText("CELE PSAD Problem — Simply Supported Beam", 40, 48);
    ctx.font = "18px Arial";
    ctx.fillStyle = "#374151";
    ctx.fillText("Find reactions RA, RB and maximum bending moment Mmax.", 40, 78);

    // Beam bar (L = 8 m from x=120 to x=760 -> 80px/m)
    const xA = 120, xB = 760, yBeam = 260, xP = xA + 3 * 80; // 3 m from A
    ctx.fillStyle = "#cbd5e1";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3;
    ctx.fillRect(xA, yBeam - 14, xB - xA, 28);
    ctx.strokeRect(xA, yBeam - 14, xB - xA, 28);

    // Pin support at A
    ctx.beginPath();
    ctx.moveTo(xA, yBeam + 14);
    ctx.lineTo(xA - 22, yBeam + 54);
    ctx.lineTo(xA + 22, yBeam + 54);
    ctx.closePath();
    ctx.fillStyle = "#94a3b8";
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 22px Arial";
    ctx.fillText("A (Pin)", xA - 32, yBeam + 84);

    // Roller support at B
    ctx.beginPath();
    ctx.arc(xB, yBeam + 32, 18, 0, Math.PI * 2);
    ctx.fillStyle = "#94a3b8";
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(xB - 28, yBeam + 52);
    ctx.lineTo(xB + 28, yBeam + 52);
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.fillText("B (Roller)", xB - 48, yBeam + 84);

    // Concentrated Load P = 40 kN at 3 m from A
    ctx.strokeStyle = "#dc2626";
    ctx.fillStyle = "#dc2626";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(xP, 130);
    ctx.lineTo(xP, yBeam - 22);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(xP, yBeam - 14);
    ctx.lineTo(xP - 12, yBeam - 34);
    ctx.lineTo(xP + 12, yBeam - 34);
    ctx.closePath();
    ctx.fill();
    ctx.font = "bold 26px Arial";
    ctx.fillText("P = 40 kN", xP - 58, 118);

    // Dimension lines: 3 m and 5 m, total L = 8 m
    ctx.strokeStyle = "#1d4ed8";
    ctx.fillStyle = "#1d4ed8";
    ctx.lineWidth = 2;
    const drawDim = (x1, x2, y, label) => {
      ctx.beginPath();
      ctx.moveTo(x1, y); ctx.lineTo(x2, y);
      ctx.moveTo(x1, y - 8); ctx.lineTo(x1, y + 8);
      ctx.moveTo(x2, y - 8); ctx.lineTo(x2, y + 8);
      ctx.stroke();
      ctx.font = "bold 20px Arial";
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect((x1 + x2) / 2 - tw / 2 - 6, y - 14, tw + 12, 26);
      ctx.fillStyle = "#1d4ed8";
      ctx.fillText(label, (x1 + x2) / 2 - tw / 2, y + 7);
    };
    drawDim(xA, xP, 378, "a = 3 m");
    drawDim(xP, xB, 378, "b = 5 m");
    drawDim(xA, xB, 424, "L = 8 m");

    return c.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
  });
}

const port = 9344;
const dataDir = await mkdtemp(join(tmpdir(), "axiom-phase9-"));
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

try {
  const { browser, page } = await waitForPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  const pngBase64 = await makeProblemFigurePng(page);
  await writeFile(join(outDir, "source-beam-problem.png"), Buffer.from(pngBase64, "base64"));

  const t0 = Date.now();
  await page.evaluate(async (base64) => {
    await window.axiomLearner.ask({
      question: "Reconstruct this CELE beam problem in 3D with verified reactions and let me adjust the point load P.",
      attachment: { name: "cele-beam-8m-40kn.png", mimeType: "image/png", dataBase64: base64 },
    });
  }, pngBase64);

  const deadline = Date.now() + 180_000;
  let finalData;
  while (Date.now() < deadline) {
    finalData = await page.evaluate(() => window.axiomLearner.load());
    if (!finalData.state.pending) break;
    await new Promise(r => setTimeout(r, 1000));
  }
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(1));
  const passed = Boolean(finalData.state.reply && !finalData.state.failure && finalData.scene.objects.length > 0);
  await new Promise(r => setTimeout(r, 3200));
  await page.screenshot({ path: join(outDir, "reconstructed-3d.png") });

  const report = {
    passed,
    elapsedSec,
    objects: finalData.scene.objects.length,
    reply: finalData.state.reply?.text ?? null,
    failure: finalData.state.failure ?? null,
    controls: finalData.scene.model?.inputs?.filter(i => i.control)?.map(i => ({ name: i.name, value: i.value, unit: i.unit })) ?? [],
    diagnostics: finalData.diagnostics,
  };
  await writeFile(join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
  if (!passed) process.exitCode = 1;
} finally {
  child.kill();
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}

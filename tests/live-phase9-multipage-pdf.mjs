import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const electronExe = require("electron");
const root = resolve(process.cwd());
const outDir = join(root, "test-results", "live-phase9-pdf");
await mkdir(outDir, { recursive: true });

// Minimal valid 2-page PDF 1.4 generator (zero external dependencies)
function buildTwoPageCelePdf() {
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const page1Stream = [
    "BT /F1 18 Tf 50 740 Td (" + esc("MARGALLOS 2026 CELE REVIEW SET (SAMPLE)") + ") Tj ET",
    "BT /F1 14 Tf 50 700 Td (" + esc("Page 1 - Problem 1 (HGE): Rectangular Sharp-Crested Weir") + ") Tj ET",
    "BT /F1 12 Tf 50 670 Td (" + esc("A rectangular sharp-crested weir has crest length L = 2.4 m and") + ") Tj ET",
    "BT /F1 12 Tf 50 652 Td (" + esc("upstream head H = 0.6 m with discharge coefficient Cd = 0.62.") + ") Tj ET",
    "BT /F1 12 Tf 50 634 Td (" + esc("Compute the discharge Q in cubic meters per second.") + ") Tj ET",
  ].join("\n");

  const page2Stream = [
    "BT /F1 18 Tf 50 740 Td (" + esc("MARGALLOS 2026 CELE REVIEW SET (SAMPLE)") + ") Tj ET",
    "BT /F1 14 Tf 50 700 Td (" + esc("Page 2 - Problem 2 (PSAD): Cantilever Beam") + ") Tj ET",
    "BT /F1 12 Tf 50 670 Td (" + esc("A horizontal cantilever beam of span L = 5 m is fixed at wall A") + ") Tj ET",
    "BT /F1 12 Tf 50 652 Td (" + esc("on the left and free at end B on the right.") + ") Tj ET",
    "BT /F1 12 Tf 50 634 Td (" + esc("Loads: uniform distributed load w = 12 kN/m over the full 5 m span") + ") Tj ET",
    "BT /F1 12 Tf 50 616 Td (" + esc("plus a downward concentrated tip load P = 20 kN at free end B.") + ") Tj ET",
    "BT /F1 12 Tf 50 598 Td (" + esc("Determine the vertical wall reaction VA and fixed-end moment MA.") + ") Tj ET",
    // Simple vector sketch of the cantilever wall + beam
    "2 w 60 500 m 60 560 l S",
    "60 530 m 360 530 l S",
  ].join("\n");

  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >> endobj",
    "4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >> endobj",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    `6 0 obj << /Length ${Buffer.byteLength(page1Stream)} >> stream\n${page1Stream}\nendstream endobj`,
    `7 0 obj << /Length ${Buffer.byteLength(page2Stream)} >> stream\n${page2Stream}\nendstream endobj`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += obj + "\n";
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

const pdfBytes = buildTwoPageCelePdf();
await writeFile(join(outDir, "margallos-2026-sample-set.pdf"), pdfBytes);

const port = 9346;
const dataDir = await mkdtemp(join(tmpdir(), "axiom-pdf-"));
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
  const t0 = Date.now();
  await page.evaluate(async (base64) => {
    await window.axiomLearner.ask({
      question: "From page 2 (Problem 2) of this attached PDF, reconstruct the cantilever beam in 3D with verified vertical wall reaction VA and fixed-end moment MA.",
      attachment: { name: "margallos-2026-sample-set.pdf", mimeType: "application/pdf", dataBase64: base64 },
    });
  }, pdfBytes.toString("base64"));

  const deadline = Date.now() + 180_000;
  let finalData;
  while (Date.now() < deadline) {
    finalData = await page.evaluate(() => window.axiomLearner.load());
    if (!finalData.state.pending) break;
    await new Promise(r => setTimeout(r, 1000));
  }
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(1));
  const reply = finalData.state.reply?.text ?? "";
  const exactMath = /\b80\b/.test(reply) && /\b250\b/.test(reply);
  const passed = Boolean(reply && !finalData.state.failure && finalData.scene.objects.length > 0 && exactMath);
  await new Promise(r => setTimeout(r, 3200));
  await page.screenshot({ path: join(outDir, "reconstructed-pdf-page2.png") });
  const report = { passed, exactMath, elapsedSec, objects: finalData.scene.objects.length, reply, failure: finalData.state.failure ?? null };
  await writeFile(join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
  if (!passed) process.exitCode = 1;
} finally {
  child.kill();
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}

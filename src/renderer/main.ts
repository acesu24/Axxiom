import { Horizon } from "./horizon";
import {openAxiom} from "./opening";
import { MysterySound } from "./sound";
import { formatModelBadge, parseSlashCommand, resolveAiModel, SLASH_COMMANDS, suggestSlashCommands } from "./commands";
import { applyCssTheme, AXIOM_THEMES, DEFAULT_SETTINGS, loadSettings, OUTPUT_STYLE_LIST, saveSettings, THEME_LIST, type AxiomSettings } from "./themes";
import { OutputDisplay } from "./output-display";
import { AxisGizmo, axisSnapDirection } from "./axis-gizmo";
import type { SceneView, SessionView } from "../shared/contracts";
import type { AgyModelInfo, FigureAttachment } from "../shared/learner-coach";
import { LearnerStudy } from "./learner-study";
import { SpatialRenderer } from "./spatial";

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error("The AXIOM renderer is missing #" + id);
  return found as T;
}

function spatialLabel(label: string): HTMLElement {
  const found = document.querySelector<HTMLElement>('[data-spatial-label="' + label + '"]');
  if (!found) throw new Error("Missing annotation for " + label);
  return found;
}

const app = element("app");
const canvas = element<HTMLCanvasElement>("world");
const fallback = element("spatial-fallback");
const fallbackDiagram = element("fallback-diagram");
const providerLabel = element("provider-label");
const lesson = element("lesson");
const lessonKey = element("lesson-key");
const headline = element("lesson-heading");
const body = element("lesson-body");
const geometrySummary = element("geometry-summary");
const equation = element("equation");
const centroidal = element("centroidal-value");
const transfer = element("transfer-value");
const total = element("total-value");
const distanceControl = element("distance-control");
const slider = element<HTMLInputElement>("axis-distance");
const distanceValue = element("distance-value");
const checkpoint = element("checkpoint");
const stageStatus = element("stage-status");
const announcement = element("announcement");
const orbitHint = element("orbit-hint");
const stop = element<HTMLButtonElement>("stop");
const replayMotion = document.getElementById("replay-motion") as HTMLButtonElement | null;
const soundToggle = document.getElementById("toggle-sound") as HTMLButtonElement | null;
const soundLabel = document.getElementById("sound-label");
const toggle = element<HTMLButtonElement>("toggle-console");
const sound = new MysterySound();
let lastStudyPending = false;
let lastStudyFailure = "";
window.addEventListener("pagehide", () => sound.dispose(), { once: true });
window.addEventListener("pointerdown", () => sound.unlock(), { once: true });
window.addEventListener("keydown", () => sound.unlock(), { once: true });
function syncSoundButton(): void {
  if (!soundToggle) return;
  soundToggle.setAttribute("aria-pressed", String(!sound.muted));
  if (soundLabel) soundLabel.textContent = sound.muted ? "Muted" : "Sound";
}
syncSoundButton();
soundToggle?.addEventListener("click", () => {
  applySettings({...settings,soundEnabled:sound.muted});
});
element("study-stage").addEventListener("input", (event) => {
  if (event.target instanceof HTMLInputElement && event.target.type === "range") {
    const min = Number(event.target.min), max = Number(event.target.max), val = Number(event.target.value);
    sound.adjust(max > min ? (val - min) / (max - min) : 0.5);
  }
});
const consoleShell = element("console");
const consoleForm = element<HTMLFormElement>("console-form");
const question = element<HTMLInputElement>("question");
const figureInput = document.getElementById("figure-input") as HTMLInputElement | null;
const attachFigure = document.getElementById("attach-figure") as HTMLButtonElement | null;
const figurePill = document.getElementById("figure-pill") as HTMLButtonElement | null;
const toggleSource = document.getElementById("toggle-source") as HTMLButtonElement | null;
const sourceCompare = document.getElementById("source-compare") as HTMLElement | null;
const sourceCompareTitle = document.getElementById("source-compare-title") as HTMLElement | null;
const sourceCompareImg = document.getElementById("source-compare-img") as HTMLImageElement | null;
const sourceCompareDoc = document.getElementById("source-compare-doc") as HTMLElement | null;
const sourceCompareClose = document.getElementById("source-compare-close") as HTMLButtonElement | null;
let pendingFigure: FigureAttachment | undefined;
function setSourceComparison(file?: FigureAttachment): void {
  if (!toggleSource || !sourceCompare) return;
  if (!file) {
    toggleSource.hidden = true;
    toggleSource.setAttribute("aria-pressed", "false");
    sourceCompare.hidden = true;
    return;
  }
  toggleSource.hidden = false;
  if (sourceCompareTitle) sourceCompareTitle.textContent = file.name.slice(0, 32);
  if (file.mimeType === "application/pdf") {
    if (sourceCompareImg) { sourceCompareImg.hidden = true; sourceCompareImg.removeAttribute("src"); }
    if (sourceCompareDoc) { sourceCompareDoc.hidden = false; sourceCompareDoc.textContent = `PDF document attached: ${file.name}`; }
  } else {
    if (sourceCompareDoc) sourceCompareDoc.hidden = true;
    if (sourceCompareImg) {
      sourceCompareImg.src = `data:${file.mimeType};base64,${file.dataBase64}`;
      sourceCompareImg.hidden = false;
    }
  }
}
toggleSource?.addEventListener("click", () => {
  if (!sourceCompare) return;
  const open = sourceCompare.hidden;
  sourceCompare.hidden = !open;
  toggleSource.setAttribute("aria-pressed", String(open));
});
sourceCompareClose?.addEventListener("click", () => {
  if (sourceCompare) sourceCompare.hidden = true;
  toggleSource?.setAttribute("aria-pressed", "false");
});
function clearFigure(): void {
  pendingFigure = undefined;
  if (figureInput) figureInput.value = "";
  if (figurePill) { figurePill.hidden = true; figurePill.textContent = ""; }
}
async function loadFigureFile(file: File): Promise<void> {
  if (!["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(file.type)) {
    reject(null, "Attach a PNG, JPEG, WebP, or PDF file.");
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    reject(null, "Attachment exceeds the 10 MB size limit.");
    return;
  }
  const dataUrl = await new Promise<string>((resolve, rejectRead) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => rejectRead(new Error("Could not read figure."));
    reader.readAsDataURL(file);
  });
  const idx = dataUrl.indexOf(",");
  if (idx < 0) return;
  pendingFigure = {
    name: (file.name || "pasted-figure.png").slice(0, 120),
    mimeType: file.type as FigureAttachment["mimeType"],
    dataBase64: dataUrl.slice(idx + 1),
  };
  if (figurePill) {
    figurePill.textContent = pendingFigure.name.slice(0, 22) + " ×";
    figurePill.hidden = false;
  }
  sound.attach();
}
attachFigure?.addEventListener("click", () => figureInput?.click());
figurePill?.addEventListener("click", () => clearFigure());
figureInput?.addEventListener("change", () => {
  const file = figureInput.files?.[0];
  if (file) void loadFigureFile(file).catch(e => reject(e, "Could not attach figure."));
});
consoleShell.addEventListener("paste", (event) => {
  const item = Array.from(event.clipboardData?.items ?? []).find(i => i.type.startsWith("image/"));
  const file = item?.getAsFile();
  if (file) {
    event.preventDefault();
    void loadFigureFile(file).catch(e => reject(e, "Could not paste figure."));
  }
});
function isSupportedFigure(file: File | undefined): file is File {
  return Boolean(file && (file.type.startsWith("image/") || file.type === "application/pdf"));
}
window.addEventListener("dragover", (event) => {
  if (event.dataTransfer?.types?.includes("Files")) event.preventDefault();
});
window.addEventListener("drop", (event) => {
  const file = event.dataTransfer?.files?.[0];
  if (isSupportedFigure(file)) {
    event.preventDefault();
    if (!consoleOpen) setConsole(true);
    void loadFigureFile(file).catch(e => reject(e, "Could not attach dropped figure."));
  }
});
const bridge = window.axiom;
const learnerBridge = window.axiomLearner;
const labels = { centroid: spatialLabel("centroid"), offset: spatialLabel("offset"), distance: spatialLabel("distance") };
let activeView: SessionView | undefined;
let world: SpatialRenderer | undefined;
let localError = "";
let notice = "";
let consoleOpen = false;
let pendingDistance: number | undefined;
let applyingDistance = false;
let sliderSection = "";
let sliderLimit = 0;
let requestHistory: string[] = [];
let historyIndex = 0;
let historyDraft = "";

function showFallback(): void {
  world = undefined;
  canvas.hidden = true;
  fallback.hidden = false;
  orbitHint.hidden = true;
  Object.values(labels).forEach((label) => { label.style.display = "none"; });
  app.dataset.renderer = "2d";
  updateFallback(activeView?.scene ?? null);
}

try {
  world = new SpatialRenderer(canvas, labels, showFallback);
  app.dataset.renderer = "webgl";
} catch {
  showFallback();
}

let horizon: Horizon | undefined;
if (world) {
  try { horizon = new Horizon(element<HTMLCanvasElement>("horizon")); }
  catch { element("horizon").hidden = true; }
  window.addEventListener("pagehide", () => horizon?.dispose(), { once: true });
}

const outputDisplay = new OutputDisplay({
  root: element("study-reply"),
  chrome: element("reply-chrome"),
  kicker: element("reply-kicker"),
  body: element("reply-body"),
  dockBtn: element<HTMLButtonElement>("reply-dock"),
  copyBtn: element<HTMLButtonElement>("reply-copy"),
  collapseBtn: element<HTMLButtonElement>("reply-collapse"),
  hideBtn: element<HTMLButtonElement>("reply-hide"),
  restorePill: element<HTMLButtonElement>("reply-restore-pill"),
});

const axisGizmo = new AxisGizmo(
  element("axis-gizmo"),
  (axis) => {
    if (study?.snapAxis(axisSnapDirection(axis))) sound.commandOk();
  },
  () => {
    if (study?.resetCamera()) sound.commandOk();
  },
);

const study = learnerBridge ? new LearnerStudy(learnerBridge, {
  stage: element("study-stage"),
  canvas: element<HTMLCanvasElement>("study-world"),
  labels: element("study-labels"),
  fallback: element("study-fallback"),
  notes: element("study-notes"),
  reply: element("study-reply"),
  outputDisplay,
}, renderStudy, () => world, view => {
  horizon?.follow(view);
  axisGizmo.update(view);
}) : undefined;

function format(value: number): string {
  if (value !== 0 && (Math.abs(value) < .0001 || Math.abs(value) >= 100000)) return value.toExponential(3);
  return Number(value.toPrecision(5)).toLocaleString("en-US", { maximumFractionDigits: 9 });
}

function busy(): boolean {
  if (study) return study.pending;
  return activeView?.status === "thinking" || activeView?.status === "speaking";
}

function updateFallback(scene: SceneView | null): void {
  if (fallback.hidden || !scene) return;
  const { widthM, heightM, distanceM } = scene.section;
  const scale = 77 / Math.max(widthM, heightM, Math.abs(distanceM) * 2.12);
  fallbackDiagram.dataset.axis = scene.axis;
  fallbackDiagram.dataset.coincident = String(distanceM === 0);
  fallbackDiagram.style.setProperty("--shape-width", widthM * scale + "%");
  fallbackDiagram.style.setProperty("--shape-height", heightM * scale + "%");
  fallbackDiagram.style.setProperty("--parallel-x", 50 + distanceM * scale + "%");
  fallbackDiagram.style.setProperty("--parallel-y", 50 - distanceM * scale + "%");
  element("fallback-centroid").hidden = !scene.show.includes("centroid") && scene.focus !== "centroid";
  element("fallback-offset").hidden = !scene.show.includes("offset") && scene.focus !== "offset";
}

function updateDistance(scene: SceneView): void {
  const { distanceM, widthM, heightM } = scene.section;
  if (!applyingDistance && pendingDistance === undefined) {
    const sectionKey = scene.axis + "/" + widthM + "/" + heightM;
    if (sectionKey !== sliderSection) {
      sliderSection = sectionKey;
      sliderLimit = Math.min(20, Math.ceil(Math.max(widthM, heightM) * 150) / 100);
    }
    sliderLimit = Math.max(sliderLimit, Math.abs(distanceM));
    slider.min = String(-sliderLimit);
    slider.max = String(sliderLimit);
    slider.step = "any";
    slider.value = String(distanceM);
  }
  distanceValue.textContent = format(distanceM) + " m";
}

function showStatus(): void {
  const status = activeView?.status;
  const currentError = localError || (status === "error" ? activeView?.error || "" : "");
  stageStatus.dataset.busy = String(busy() && !currentError);
  const studyStatus = study?.pending ? study.progress : study?.failure || notice;
  stageStatus.textContent = currentError || (study ? studyStatus
    : status === "thinking" ? "Preparing explanation…"
    : status === "speaking" ? "Updating lesson…" : status === "stopped" ? "Interrupted" : "");
  stop.hidden = !busy();
}

function renderStudy(): void {
  if (!study) return;
  if (study.live) {
    providerLabel.textContent = "AGY · Live";
    syncModelBadge();
  }
  app.dataset.mode = study.active ? "study" : "idle";
  app.dataset.status = study.pending ? "thinking" : study.failure?"error":"idle";
  if (lastStudyPending && !study.pending) {
    if (study.failure) sound.error();
    else if (study.active) sound.reveal();
  } else if (study.failure && study.failure !== lastStudyFailure) {
    sound.error();
  }
  lastStudyPending = study.pending;
  lastStudyFailure = study.failure || "";
  world?.setActivity(study.pending);
  // During follow-ups keep the current drawing readable. The live particle
  // renderer yields its canvas to the swarm as soon as formation starts.
  const waiting=study.active && study.pending && !study.animating;
  app.toggleAttribute("data-waiting-globe",waiting);
  world?.setSuspended(!app.dataset.intro && study.active && !waiting);
  if (!study.active) horizon?.reset();
  orbitHint.textContent = study.motionHint || "Drag to orbit";
  orbitHint.hidden = !study.canOrbit && !study.motionHint;
  if (replayMotion) replayMotion.hidden = !study.hasMotion;
  showStatus();
}

function render(state: SessionView): void {
  const previous = activeView;
  activeView = state;
  const scene = state.scene;
  const hasContent = Boolean(scene || state.headline || state.text || state.prompt);
  app.dataset.mode = scene ? "lesson" : hasContent ? "response" : "idle";
  app.dataset.status = state.status;
  providerLabel.dataset.provider = state.provider;
  providerLabel.textContent = state.provider === "mock" ? "Mock runtime" : busy() ? "AGY" : "";
  lesson.hidden = !hasContent;
  if (scene) lesson.dataset.revision = String(scene.revision);
  else delete lesson.dataset.revision;
  lessonKey.textContent = scene ? "Section properties" : "";
  headline.textContent = state.headline || (scene ? "Parallel axes" : "AXIOM");
  body.textContent = state.text;
  body.hidden = !state.text;
  checkpoint.textContent = state.prompt;
  checkpoint.hidden = !state.prompt;
  geometrySummary.textContent = scene
    ? "Rectangular section, " + format(scene.section.widthM) + " metres wide and "
      + format(scene.section.heightM) + " metres high. Parallel " + scene.axis + " axes separated by "
      + format(Math.abs(scene.section.distanceM)) + " metres."
    : "";
  equation.hidden = !scene?.show.includes("equation");
  distanceControl.hidden = !scene || (!scene.show.includes("distance") && scene.focus !== "distance");
  orbitHint.hidden = !world || !scene;
  if (scene) {
    centroidal.textContent = format(scene.result.centroidalM4);
    transfer.textContent = format(scene.result.transferM4);
    total.textContent = format(scene.result.totalM4);
    updateDistance(scene);
  }
  if (previous && state.headline !== previous.headline && hasContent
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    lesson.animate([{ opacity: .48 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
  }
  if(!app.dataset.intro)world?.setScene(scene);
  world?.setActivity(busy());
  updateFallback(scene);
  showStatus();
  if (state.status === "idle" && state.headline !== previous?.headline) {
    announcement.textContent = state.headline;
    if (previous && hasContent) sound.reveal();
  }
}

function setConsole(open: boolean, returnFocus = true): void {
  if (open !== consoleOpen) {
    if (open) sound.consoleOpen();
    else sound.consoleClose();
  }
  consoleOpen = open;
  consoleShell.inert = !open;
  consoleShell.dataset.open = String(open);
  toggle.setAttribute("aria-expanded", String(open));
  if (open) {
    historyIndex = requestHistory.length;
    historyDraft = question.value;
    question.focus({ preventScroll: true });
  } else if (returnFocus) {
    toggle.focus({ preventScroll: true });
  }
}

function reject(error: unknown, message: string): void {
  localError = error instanceof Error && error.message ? error.message : message;
  sound.error();
  showStatus();
}

async function interrupt(): Promise<void> {
  if ((!bridge && !study) || !busy()) return;
  sound.interrupt();
  localError = "";
  try {
    if (study) {
      await study.cancel();
      if (!study.pending) notice = "Interrupted";
      showStatus();
    } else await bridge?.cancel();
  } catch (error) {
    reject(error, "This turn could not be interrupted.");
  }
}

async function send(): Promise<void> {
  const input = question.value.trim();
  if (!input) return;
  const slash = parseSlashCommand(input);
  if (slash) {
    question.value = "";
    renderSlashMenu();
    setConsole(false);
    await executeSlashCommand(slash);
    return;
  }
  if ((!bridge && !study) || (study && !study.ready)) {
    localError = study ? "The scene is still opening." : "Open the AXIOM desktop app to ask a question.";
    showStatus();
    return;
  }
  if (requestHistory.at(-1) !== input) requestHistory = [...requestHistory.slice(-49), input];
  pendingDistance = undefined;
  question.value = "";
  historyDraft = "";
  localError = "";
  notice = "";
  const attached = pendingFigure;
  clearFigure();
  if (attached) setSourceComparison(attached);
  setConsole(false);
  sound.submit();
  try {
    if (study) await study.ask(input, attached);
    else await bridge?.send(input);
  } catch (error) {
    reject(error, "The question could not be sent.");
  }
}

async function flushDistance(): Promise<void> {
  if (!bridge || applyingDistance || pendingDistance === undefined) return;
  applyingDistance = true;
  try {
    while (pendingDistance !== undefined) {
      const next = pendingDistance;
      pendingDistance = undefined;
      await bridge.setDistance(next);
    }
  } catch (error) {
    pendingDistance = undefined;
    reject(error, "The axis distance could not be changed.");
  } finally {
    applyingDistance = false;
    if (activeView?.scene) updateDistance(activeView.scene);
  }
}

slider.addEventListener("input", () => {
  pendingDistance = Number(slider.value);
  distanceValue.textContent = format(pendingDistance) + " m";
  const min = Number(slider.min), max = Number(slider.max);
  sound.adjust(max > min ? (pendingDistance - min) / (max - min) : 0.5);
  void flushDistance();
});
toggle.addEventListener("click", () => { setConsole(!consoleOpen); });
element("dismiss-console").addEventListener("click", () => { setConsole(false); });
consoleForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void send();
});
stop.addEventListener("click", () => { void interrupt(); });
replayMotion?.addEventListener("click", () => { if (study?.replay()) sound.replay(); });
element("study-stage").addEventListener("click", (event) => {
  const btn = (event.target as Element | null)?.closest?.(".derivation button");
  if (!btn) return;
  const label = btn.getAttribute("aria-label") ?? "";
  if (label.includes("Next")) sound.step(true);
  else if (label.includes("Previous")) sound.step(false);
  else sound.adjust(0.75);
});
element("study-stage").addEventListener("pointerover", (event) => {
  if ((event.target as Element | null)?.closest?.("[data-term-target]")) sound.hoverTerm();
});
question.addEventListener("keydown", (event) => {
  if ((event.key !== "ArrowUp" && event.key !== "ArrowDown") || requestHistory.length === 0) return;
  if (historyIndex === requestHistory.length) historyDraft = question.value;
  event.preventDefault();
  historyIndex = Math.max(0, Math.min(requestHistory.length, historyIndex + (event.key === "ArrowUp" ? -1 : 1)));
  question.value = requestHistory[historyIndex] ?? historyDraft;
});
window.addEventListener("keydown", (event) => {
  if (event.repeat || event.isComposing) return;
  if (!consoleOpen && !event.ctrlKey && !event.altKey && !event.metaKey && event.code === "KeyH" &&
      !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement)) {
    if (outputDisplay.toggleUserHidden()) {
      event.preventDefault();
      return;
    }
  }
  if (!consoleOpen && !event.ctrlKey && !event.altKey && !event.metaKey && study?.control(event.code)) {
    event.preventDefault();
    return;
  }
  if ((event.code === "Backquote" && !event.ctrlKey && !event.metaKey && !event.altKey)
    || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) {
    event.preventDefault();
    setConsole(!consoleOpen);
  } else if (event.key === "Escape") {
    if (settingsModal && !settingsModal.hidden) setSettingsOpen(false);
    else if (helpModal && !helpModal.hidden) setHelpOpen(false);
    else if (consoleOpen) setConsole(false);
    else if (study?.animating) study.finish();
    else if (busy()) void interrupt();
  }
});

// --- AXIOM Settings, Themes, Slash Commands & Globe Sound FX ---
const openSettingsBtn = document.getElementById("open-settings") as HTMLButtonElement | null;
const settingsModal = document.getElementById("settings-modal") as HTMLElement | null;
const closeSettingsBtn = document.getElementById("close-settings") as HTMLButtonElement | null;
const themeGrid = document.getElementById("theme-grid") as HTMLElement | null;
const outputStyleGrid = document.getElementById("output-style-grid") as HTMLElement | null;
const setSoundInput = document.getElementById("set-sound") as HTMLInputElement | null;
const setAmbInput = document.getElementById("set-amb") as HTMLInputElement | null;
const setAmbVal = document.getElementById("set-amb-val") as HTMLOutputElement | null;
const setSfxInput = document.getElementById("set-sfx") as HTMLInputElement | null;
const setSfxVal = document.getElementById("set-sfx-val") as HTMLOutputElement | null;
const setModel = document.querySelector<HTMLSelectElement>("#set-model");
const setQualitySelect = document.getElementById("set-quality") as HTMLSelectElement | null;
const setShadowsInput = document.getElementById("set-shadows") as HTMLInputElement | null;
const setHorizonInput = document.getElementById("set-horizon") as HTMLInputElement | null;
const setAxesInput = document.getElementById("set-axes") as HTMLInputElement | null;
const setAiModelSelect = document.getElementById("set-ai-model") as HTMLSelectElement | null;
const modelBadge = document.getElementById("model-badge") as HTMLButtonElement | null;
const setUnitsSelect = document.getElementById("set-units") as HTMLSelectElement | null;
const settingsHomeBtn = document.getElementById("settings-home") as HTMLButtonElement | null;
const settingsResetBtn = document.getElementById("settings-reset") as HTMLButtonElement | null;
const helpModal = document.getElementById("help-modal") as HTMLElement | null;
const closeHelpBtn = document.getElementById("close-help") as HTMLButtonElement | null;
const helpList = document.getElementById("help-list") as HTMLElement | null;
const slashMenu = document.getElementById("slash-menu") as HTMLElement | null;

let settings: AxiomSettings = loadSettings();
if(sound.muted)settings.soundEnabled=false;
let slashIndex = 0;
let availableModels: AgyModelInfo[] = [
  { id: settings.aiModel, label: settings.aiModel },
];

function syncModelBadge(): void {
  if (!modelBadge) return;
  if (!study?.live) {
    modelBadge.hidden = true;
    return;
  }
  modelBadge.textContent = formatModelBadge(settings.aiModel, availableModels);
  modelBadge.title = `Active AI model: ${settings.aiModel} · Click or type /model to switch`;
  modelBadge.hidden = false;
}

function populateAiModelOptions(): void {
  if (!setAiModelSelect) return;
  const list = availableModels.some(m => m.id === settings.aiModel)
    ? availableModels
    : [{ id: settings.aiModel, label: settings.aiModel }, ...availableModels];
  setAiModelSelect.replaceChildren(...list.map(m => {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.label === m.id ? m.id : `${m.label} (${m.id})`;
    return opt;
  }));
  setAiModelSelect.value = settings.aiModel;
  syncModelBadge();
}

async function refreshAvailableModels(): Promise<void> {
  if (!window.axiomLearner?.listModels) return;
  try {
    const res = await window.axiomLearner.listModels();
    if (Array.isArray(res.models) && res.models.length) {
      availableModels = res.models;
      populateAiModelOptions();
    }
  } catch { /* keep fallback list */ }
}

function syncSettingsUi(): void {
  if (setSoundInput) setSoundInput.checked = settings.soundEnabled;
  if (setAmbInput) setAmbInput.value = String(Math.round(settings.ambientVolume * 100));
  if (setAmbVal) setAmbVal.textContent = `${Math.round(settings.ambientVolume * 100)}%`;
  if (setSfxInput) setSfxInput.value = String(Math.round(settings.sfxVolume * 100));
  if (setSfxVal) setSfxVal.textContent = `${Math.round(settings.sfxVolume * 100)}%`;
  if (setModel) setModel.value = settings.model;
  if (setQualitySelect) setQualitySelect.value = settings.quality;
  if (setShadowsInput) setShadowsInput.checked = settings.shadows;
  if (setHorizonInput) setHorizonInput.checked = settings.livingHorizon;
  if (setAxesInput) setAxesInput.checked = settings.showAxes;
  if (setAiModelSelect) setAiModelSelect.value = settings.aiModel;
  if (setUnitsSelect) setUnitsSelect.value = settings.unitSystem;
  syncModelBadge();
  if (themeGrid) {
    for (const btn of themeGrid.querySelectorAll<HTMLButtonElement>(".theme-swatch")) {
      btn.setAttribute("aria-pressed", String(btn.dataset.themeId === settings.theme));
    }
  }
  if (outputStyleGrid) {
    for (const btn of outputStyleGrid.querySelectorAll<HTMLButtonElement>(".output-style-card")) {
      btn.setAttribute("aria-pressed", String(btn.dataset.styleId === settings.outputStyle));
    }
  }
}

function applySettings(next: AxiomSettings, persist = true): void {
  settings = next;
  if (persist) saveSettings(settings);
  const theme = AXIOM_THEMES[settings.theme];
  applyCssTheme(theme);
  outputDisplay.setStyle(settings.outputStyle);
  horizon?.setTheme(theme);
  horizon?.setQuality(settings.quality);
  horizon?.setLiving(settings.livingHorizon);
  axisGizmo.setEnabled(settings.showAxes);
  world?.setTheme(theme);
  world?.setModel(settings.model);
  study?.setGraphics(settings.quality, settings.shadows,theme);
  sound.setMuted(!settings.soundEnabled);
  sound.setVolumes(settings.ambientVolume, settings.sfxVolume);
  syncSoundButton();
  syncSettingsUi();
  void window.axiomLearner?.setPreferences?.({
    reasoningEffort: settings.reasoningEffort,
    unitSystem: settings.unitSystem,
    aiModel: settings.aiModel,
  }).catch(() => {});
}

function setSettingsOpen(open: boolean): void {
  if (!settingsModal) return;
  settingsModal.hidden = !open;
  openSettingsBtn?.setAttribute("aria-expanded", String(open));
  if (open) {
    if (helpModal) helpModal.hidden = true;
    syncSettingsUi();
    sound.settingsOpen();
  } else {
    sound.settingsClose();
  }
}

function setHelpOpen(open: boolean): void {
  if (!helpModal) return;
  helpModal.hidden = !open;
  if (open) {
    if (settingsModal) settingsModal.hidden = true;
    sound.settingsOpen();
  } else {
    sound.settingsClose();
  }
}

if (themeGrid) {
  for (const t of THEME_LIST) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme-swatch";
    btn.dataset.themeId = t.id;
    btn.style.setProperty("--sample",t.teal);
    btn.style.setProperty("--sample-bg",t.bgMid);
    const dots = document.createElement("span");
    dots.className = "theme-dots";
    const accent = document.createElement("i");
    accent.style.background = t.amber;
    dots.append(accent);
    const title = document.createElement("strong");
    title.textContent = t.name;
    const sub = document.createElement("small");
    sub.textContent = t.tagline;
    btn.append(dots, title, sub);
    btn.addEventListener("click", () => {
      applySettings({ ...settings, theme: t.id });
      sound.themeShift();
    });
    themeGrid.append(btn);
  }
}

if (outputStyleGrid) {
  for (const s of OUTPUT_STYLE_LIST) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "output-style-card";
    btn.dataset.styleId = s.id;
    const preview = document.createElement("span");
    preview.className = `style-preview style-preview-${s.id}`;
    preview.setAttribute("aria-hidden", "true");
    const title = document.createElement("strong");
    title.textContent = s.name;
    const sub = document.createElement("small");
    sub.textContent = s.tagline;
    btn.append(preview, title, sub);
    btn.addEventListener("click", () => {
      applySettings({ ...settings, outputStyle: s.id });
      sound.themeShift();
    });
    outputStyleGrid.append(btn);
  }
}

if (helpList) {
  for (const c of SLASH_COMMANDS) {
    const li = document.createElement("li");
    const code = document.createElement("code");
    code.textContent = c.usage;
    const desc = document.createElement("span");
    desc.textContent = c.description;
    li.append(code, desc);
    helpList.append(li);
  }
}

openSettingsBtn?.addEventListener("click", () => setSettingsOpen(Boolean(settingsModal?.hidden)));
closeSettingsBtn?.addEventListener("click", () => setSettingsOpen(false));
settingsModal?.addEventListener("click", (e) => { if (e.target === settingsModal) setSettingsOpen(false); });
closeHelpBtn?.addEventListener("click", () => setHelpOpen(false));
helpModal?.addEventListener("click", (e) => { if (e.target === helpModal) setHelpOpen(false); });
setSoundInput?.addEventListener("change", () => applySettings({ ...settings, soundEnabled: setSoundInput.checked }));
setAmbInput?.addEventListener("input", () => applySettings({ ...settings, ambientVolume: Number(setAmbInput.value) / 100 }));
setSfxInput?.addEventListener("input", () => {
  applySettings({ ...settings, sfxVolume: Number(setSfxInput.value) / 100 });
  sound.adjust(Number(setSfxInput.value) / 100);
});
setModel?.addEventListener("change", () => applySettings({ ...settings, model: setModel.value === "ayala" ? "ayala" : "axiom" }));
setQualitySelect?.addEventListener("change", () => applySettings({ ...settings, quality: setQualitySelect.value as AxiomSettings["quality"] }));
setShadowsInput?.addEventListener("change", () => applySettings({ ...settings, shadows: setShadowsInput.checked }));
setHorizonInput?.addEventListener("change", () => applySettings({ ...settings, livingHorizon: setHorizonInput.checked }));
setAxesInput?.addEventListener("change", () => applySettings({ ...settings, showAxes: setAxesInput.checked }));
setAiModelSelect?.addEventListener("change", () => {
  const nextId = setAiModelSelect.value;
  applySettings({ ...settings, aiModel: nextId });
  sound.themeShift();
  notice = `AI model: ${formatModelBadge(nextId, availableModels)}`;
  showStatus();
});
modelBadge?.addEventListener("click", () => {
  setConsole(true);
  question.value = "/model ";
  slashIndex = 0;
  renderSlashMenu();
  question.focus();
});
setUnitsSelect?.addEventListener("change", () => applySettings({ ...settings, unitSystem: setUnitsSelect.value as AxiomSettings["unitSystem"] }));
settingsHomeBtn?.addEventListener("click", () => {
  setSettingsOpen(false);
  void executeSlashCommand({ kind: "home" });
});
settingsResetBtn?.addEventListener("click", () => {
  applySettings({ ...DEFAULT_SETTINGS });
  sound.themeShift();
});

// Globe hover & pulse sound FX when idle at the AXIOM globe
canvas.addEventListener("pointerenter", () => {
  if (!study?.active) sound.globeHover();
});
canvas.addEventListener("pointerdown", () => {
  if (!study?.active) sound.globePulse();
});

function renderSlashMenu(): void {
  if (!slashMenu) return;
  const matches = suggestSlashCommands(question.value, availableModels);
  if (!matches.length) {
    slashMenu.hidden = true;
    slashMenu.replaceChildren();
    slashIndex = 0;
    return;
  }
  slashIndex = Math.max(0, Math.min(slashIndex, matches.length - 1));
  slashMenu.replaceChildren(...matches.map((cmd, idx) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "slash-item";
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(idx === slashIndex));
    const name = document.createElement("strong");
    name.textContent = cmd.usage;
    const desc = document.createElement("span");
    desc.textContent = cmd.description;
    item.append(name, desc);
    item.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const needsArg = cmd.usage.includes("<");
      question.value = needsArg ? cmd.name + " " : cmd.name;
      renderSlashMenu();
      if (!needsArg) void send();
      else question.focus();
    });
    return item;
  }));
  slashMenu.hidden = false;
}

question.addEventListener("input", () => {
  slashIndex = 0;
  renderSlashMenu();
});
question.addEventListener("keydown", (event) => {
  if (!slashMenu || slashMenu.hidden) return;
  const matches = suggestSlashCommands(question.value, availableModels);
  if (!matches.length) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    slashIndex = (slashIndex + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length;
    renderSlashMenu();
  } else if (event.key === "Tab") {
    event.preventDefault();
    const chosen = matches[slashIndex];
    if (chosen) {
      question.value = chosen.usage.includes("<") ? chosen.name + " " : chosen.name;
      renderSlashMenu();
    }
  }
});

async function executeSlashCommand(cmd: NonNullable<ReturnType<typeof parseSlashCommand>>): Promise<void> {
  localError = "";
  notice = "";
  switch (cmd.kind) {
    case "home": {
      setSourceComparison(undefined);
      if (window.axiomLearner?.home) {
        await window.axiomLearner.home();
        horizon?.reset();
        sound.globeReturn();
        notice = "Returned to AXIOM globe";
      } else {
        notice = "Home is available in AXIOM Live.";
      }
      showStatus();
      return;
    }
    case "model": {
      await refreshAvailableModels();
      if (!cmd.query) {
        notice = `Current model: ${formatModelBadge(settings.aiModel, availableModels)} (${settings.aiModel}) — type /model <name> or pick in Settings`;
        showStatus();
        setSettingsOpen(true);
        return;
      }
      const resolved = resolveAiModel(cmd.query, availableModels);
      if (!resolved) {
        localError = `Unknown model "${cmd.query}". Try /model hydrogen, /model neon, /model sonnet, or /model opus.`;
        sound.error();
        showStatus();
        return;
      }
      applySettings({ ...settings, aiModel: resolved.id });
      populateAiModelOptions();
      sound.themeShift();
      notice = `Switched AI model → ${resolved.label}`;
      showStatus();
      return;
    }
    case "settings":
      setSettingsOpen(true);
      return;
    case "help":
      setHelpOpen(true);
      return;
    case "sound":
      applySettings({ ...settings, soundEnabled: !settings.soundEnabled });
      notice = settings.soundEnabled ? "Sound enabled" : "Sound muted";
      showStatus();
      return;
    case "theme": {
      if (!cmd.themeId) {
        notice = `Themes: ${THEME_LIST.map(t => t.id).join(", ")}`;
        showStatus();
        setSettingsOpen(true);
        return;
      }
      applySettings({ ...settings, theme: cmd.themeId });
      sound.themeShift();
      notice = `Theme: ${AXIOM_THEMES[cmd.themeId].name}`;
      showStatus();
      return;
    }
    case "style": {
      if (!cmd.styleId) {
        notice = `Output styles: ${OUTPUT_STYLE_LIST.map(s => s.id).join(", ")}`;
        showStatus();
        setSettingsOpen(true);
        return;
      }
      applySettings({ ...settings, outputStyle: cmd.styleId });
      sound.themeShift();
      const info = OUTPUT_STYLE_LIST.find(s => s.id === cmd.styleId)!;
      notice = `Output style: ${info.name}`;
      showStatus();
      return;
    }
    case "replay":
      if (study?.replay()) {
        sound.replay();
        notice = "Replaying animation";
      } else {
        notice = "No animation clip in the current scene.";
      }
      showStatus();
      return;
    case "undo":
      if (study) {
        sound.commandOk();
        await study.ask("undo");
      }
      return;
    case "reset":
      if (study?.resetCamera()) {
        sound.commandOk();
        notice = "Camera view reset";
      } else {
        horizon?.reset();
        sound.globePulse();
      }
      showStatus();
      return;
    case "snapshot":
      if (!cmd.name) {
        notice = "Usage: /snapshot <name>";
        showStatus();
        return;
      }
      if (window.axiomLearner?.saveSnapshot) {
        const res = await window.axiomLearner.saveSnapshot(cmd.name);
        if (res.ok) {
          sound.commandOk();
          notice = `Saved snapshot "${res.name}"`;
        } else {
          localError = res.message ?? "Could not save snapshot.";
        }
        showStatus();
      }
      return;
    case "restore":
      if (!cmd.name) {
        notice = "Usage: /restore <name>";
        showStatus();
        return;
      }
      if (study) {
        sound.commandOk();
        await study.ask(`restore ${cmd.name}`);
      }
      return;
    case "source":
      if (toggleSource && !toggleSource.hidden) {
        toggleSource.click();
        sound.commandOk();
      } else {
        notice = "No source figure attached yet.";
        showStatus();
      }
      return;
    case "fullscreen":
      await window.axiomLearner?.toggleFullscreen?.();
      sound.commandOk();
      return;
    case "unknown":
      localError = `Unknown command "${cmd.raw}". Type /help for available commands.`;
      sound.error();
      showStatus();
      return;
  }
}

function playOpening(){
  openAxiom(app,world,horizon,sound,()=>{
    if(study)renderStudy();
    else world?.setScene(activeView?.scene??null);
  });
}
element("replay-opening").addEventListener("click",()=>{
  if(app.dataset.intro)return;
  setSettingsOpen(false);
  setConsole(false,false);
  playOpening();
});

applySettings(settings, false);
playOpening();

if (study) {
  app.dataset.status = "idle";
  providerLabel.textContent = "Local coach";
  question.placeholder = "What would you like to see?";
  populateAiModelOptions();
  void refreshAvailableModels();
  void study.start().catch((error: unknown) => reject(error, "AXIOM could not restore the study scene."));
  window.addEventListener("pagehide", () => { study.dispose(); world?.dispose(); }, { once: true });
} else if (bridge) {
  const unsubscribe = bridge.subscribe((state) => { render(state); });
  bridge.load().then((state) => {
    if (!activeView) render(state);
    if (state.lastInput && requestHistory.length === 0) requestHistory = [state.lastInput];
  }).catch((error: unknown) => { reject(error, "AXIOM could not restore the session."); });
  window.addEventListener("pagehide", () => { unsubscribe(); world?.dispose(); }, { once: true });
} else {
  app.dataset.status = "idle";
  window.addEventListener("pagehide", () => { world?.dispose(); }, { once: true });
}

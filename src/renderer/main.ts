import { Horizon } from "./horizon";
import type { SceneView, SessionView } from "../shared/contracts";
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
const toggle = element<HTMLButtonElement>("toggle-console");
const consoleShell = element("console");
const consoleForm = element<HTMLFormElement>("console-form");
const question = element<HTMLInputElement>("question");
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

const study = learnerBridge ? new LearnerStudy(learnerBridge, {
  stage: element("study-stage"),
  canvas: element<HTMLCanvasElement>("study-world"),
  labels: element("study-labels"),
  fallback: element("study-fallback"),
  notes: element("study-notes"),
  reply: element("study-reply"),
}, renderStudy, () => world, view => horizon?.follow(view)) : undefined;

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
  const studyStatus = study?.pending ? "Waiting for the coach…" : notice;
  stageStatus.textContent = currentError || (study ? studyStatus
    : status === "thinking" ? "Preparing explanation…"
    : status === "speaking" ? "Updating lesson…" : status === "stopped" ? "Interrupted" : "");
  stop.hidden = !busy();
}

function renderStudy(): void {
  if (!study) return;
  app.dataset.mode = study.active ? "study" : "idle";
  app.dataset.status = study.pending ? "thinking" : "idle";
  world?.setActivity(study.pending);
  world?.setSuspended(study.active);
  if (!study.active) horizon?.reset();
  orbitHint.textContent = study.motionHint || "Drag to orbit";
  orbitHint.hidden = !study.canOrbit && !study.motionHint;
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
  world?.setScene(scene);
  world?.setActivity(busy());
  updateFallback(scene);
  showStatus();
  if (state.status === "idle" && state.headline !== previous?.headline) {
    announcement.textContent = state.headline;
  }
}

function setConsole(open: boolean, returnFocus = true): void {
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
  showStatus();
}

async function interrupt(): Promise<void> {
  if ((!bridge && !study) || !busy()) return;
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
  setConsole(false);
  try {
    if (study) await study.ask(input);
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
  void flushDistance();
});
toggle.addEventListener("click", () => { setConsole(!consoleOpen); });
element("dismiss-console").addEventListener("click", () => { setConsole(false); });
consoleForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void send();
});
stop.addEventListener("click", () => { void interrupt(); });
question.addEventListener("keydown", (event) => {
  if ((event.key !== "ArrowUp" && event.key !== "ArrowDown") || requestHistory.length === 0) return;
  if (historyIndex === requestHistory.length) historyDraft = question.value;
  event.preventDefault();
  historyIndex = Math.max(0, Math.min(requestHistory.length, historyIndex + (event.key === "ArrowUp" ? -1 : 1)));
  question.value = requestHistory[historyIndex] ?? historyDraft;
});
window.addEventListener("keydown", (event) => {
  if (event.repeat || event.isComposing) return;
  if (!consoleOpen && !event.ctrlKey && !event.altKey && !event.metaKey && study?.control(event.code)) {
    event.preventDefault();
    return;
  }
  if ((event.code === "Backquote" && !event.ctrlKey && !event.metaKey && !event.altKey)
    || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) {
    event.preventDefault();
    setConsole(!consoleOpen);
  } else if (event.key === "Escape") {
    if (consoleOpen) setConsole(false);
    else if (study?.animating) study.finish();
    else if (busy()) void interrupt();
  }
});

if (study) {
  app.dataset.status = "idle";
  providerLabel.textContent = "Local coach";
  question.placeholder = "What would you like to see?";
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

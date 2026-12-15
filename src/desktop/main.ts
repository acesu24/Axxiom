import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { app, BrowserWindow, ipcMain, net, protocol, session } from "electron";
import { resolve, relative, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {LiveCoach} from "../runtime/live-coach.js";
import {generateVisual,listAgyModels,WarmVisualSession} from "../runtime/live-cli.js";
import {LiveMcpSession} from "../runtime/live-mcp-session.js";
import {AI_MODEL_ID_PATTERN,DEFAULT_AI_MODEL,type AgyModelInfo} from "../shared/learner-coach.js";
import { AgyRuntime } from "../runtime/agy.js";
import { CheckpointStore } from "../runtime/checkpoint.js";
import { LessonDirector } from "../runtime/director.js";
import { LearnerCoach } from "../runtime/learner-coach.js";
import { MockRuntime } from "../runtime/mock.js";
import { StudioSession } from "../runtime/studio-session.js";
import { listenStudioOperator } from "./studio-operator.js";

const studioMode = process.argv.includes("--axiom-studio");
const operatorEnabled = process.argv.includes("--axiom-operator");
const mock = process.argv.includes("--axiom-mock");
const legacyMode = process.argv.includes("--axiom-legacy");
// Packaged official builds launch directly into the full Live 3D AXIOM Spatial Harness by default.
const liveMode = (process.argv.includes("--axiom-live") || (app.isPackaged && !mock && !legacyMode)) && !operatorEnabled && !studioMode;
const learnerMode = liveMode || (operatorEnabled && !studioMode);
const appUrl = studioMode ? "axiom://app/studio.html" : "axiom://app/";
protocol.registerSchemesAsPrivileged([{ scheme: "axiom", privileges: { standard: true, secure: true } }]);

const dataOverride = process.env.AXIOM_DATA_DIR;
if (dataOverride && isAbsolute(dataOverride)) app.setPath("userData", dataOverride);
const rendererRoot = fileURLToPath(new URL("../../../renderer/", import.meta.url));
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
let window: BrowserWindow | undefined;
let closeWorkspace: (() => Promise<void>) | undefined;
let invalidatePreview: (()=>void) | undefined;
let closing = false;
let drained = false;

async function start() {
  await app.whenReady();
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  protocol.handle("axiom", async (request) => {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.hostname !== "app" || url.search || url.hash) {
      return new Response(null, { status: 404 });
    }
    const asset = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const entry = studioMode ? "studio.html" : "index.html";
    if (asset !== entry && !/^assets\/[\w.-]+$/.test(asset)) {
      return new Response(null, { status: 404 });
    }
    const path = resolve(rendererRoot, asset);
    if (relative(rendererRoot, path).startsWith("..")) return new Response(null, { status: 404 });
    const file = await net.fetch(pathToFileURL(path).href);
    const headers = new Headers(file.headers);
    headers.set("Content-Security-Policy", csp);
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(file.body, { headers, status: file.status });
  });

  const profile = app.getPath("userData");
  const actions = studioMode || learnerMode ? await studioActions(profile) : await lessonActions(profile);
  for (const [channel, handler] of Object.entries(actions)) {
    ipcMain.handle(channel, (event, argument: unknown) => {
      if (!window || event.sender !== window.webContents ||
          event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== appUrl) {
        throw new Error("AXIOM denied a request from an unrecognized window.");
      }
      return handler(argument);
    });
  }

  const iconPath = fileURLToPath(new URL("../../../../build-resources/icon.png", import.meta.url));
  window = new BrowserWindow({
    width: 1440, height: 900, fullscreen: !studioMode && !process.argv.includes("--axiom-windowed"),
    backgroundColor: studioMode ? "#05070a" : "#000000", autoHideMenuBar: true, show: false,
    title: studioMode ? "AXIOM Scene Studio" : "AXIOM",
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: fileURLToPath(new URL(learnerMode ? "./learner-preload.cjs"
        : studioMode ? "./studio-preload.cjs" : "./preload.cjs", import.meta.url)),
      sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged,
    },
  });
  window.on("resize",()=>invalidatePreview?.());
  // Chromium may keep reporting "visible" while the native window is hidden.
  if(!studioMode){
    const win=window;
    const notify=(visible:boolean)=>{
      if(!win.webContents.isDestroyed())win.webContents.send("axiom:visibility",visible);
    };
    win.on("hide",()=>notify(false));
    win.on("minimize",()=>notify(false));
    win.on("show",()=>notify(!win.isMinimized()));
    win.on("restore",()=>notify(win.isVisible()));
  }
  window.webContents.on("did-start-loading",()=>invalidatePreview?.());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.webContents.on("will-attach-webview", event => event.preventDefault());
  window.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      event.preventDefault();
      window?.setFullScreen(!window.isFullScreen());
    }
  });
  window.once("ready-to-show", () => window?.show());
  await window.loadURL(appUrl);
}

async function studioActions(profile: string) {
  // A learner commit and its motion instructions must arrive in the same turn.
  let staged: import("../shared/studio.js").StudioScene | undefined;
  const studio = new StudioSession(join(profile, liveMode?"live-scene.json":"studio-scene.json"), scene => {
    if (learnerMode) { staged = scene; return; }
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send("studio:committed", scene);
    }
  });
  await studio.restore();
  const learner = learnerMode ? new LearnerCoach(studio, state => {
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send("learner:state", state);
      if (staged && staged.revision === state.reply?.revision) {
        window.webContents.send("studio:committed", staged);
        staged = undefined;
      }
    }
  }, draft=>{
    if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return false;
    window.webContents.send("learner:preview",draft);
    return true;
  }) : undefined;
  if(learner)invalidatePreview=()=>learner.expirePreview();
  const exe=process.env.AXIOM_AGY_PATH ?? join(app.getPath("home"),"AppData","Local","agy","bin","agy.exe");
  const useLiveMcp = process.argv.includes("--axiom-live-mcp");
  const coldOnly = process.argv.includes("--axiom-cold");
  const modelArg = process.argv.find(a => a.startsWith("--axiom-model="))?.slice("--axiom-model=".length);
  const lockedCliModel = Boolean(modelArg && AI_MODEL_ID_PATTERN.test(modelArg));
  const recycleArg = Number(process.argv.find(a => a.startsWith("--axiom-mcp-recycle="))?.slice("--axiom-mcp-recycle=".length));
  const earlyComplete = process.argv.includes("--axiom-mcp-early-complete");
  let activeModel = lockedCliModel ? modelArg! : DEFAULT_AI_MODEL;
  let liveOperator: Awaited<ReturnType<typeof listenStudioOperator>> | undefined;
  let liveMcp: LiveMcpSession | undefined;
  let warmSession: WarmVisualSession | undefined;
  if (liveMode && learner) {
    if (useLiveMcp) {
      try {
        const token = randomBytes(24).toString("base64url");
        // Built-in Native MCP uses the slim 4-tool profile; external --axiom-operator keeps all 17 tools.
        liveOperator = await listenStudioOperator(studio, token, 0, learner, { slim: true });
        liveMcp = new LiveMcpSession(exe, liveOperator.url, token, {
          initialModel: activeModel,
          ...(Number.isFinite(recycleArg) && recycleArg >= 2_000 ? { recycleThresholdTokens: recycleArg } : {}),
          earlyComplete,
          tracker: liveOperator.tracker,
        });
        liveMcp.warmup();
      } catch {
        await liveOperator?.close().catch(() => {});
        liveOperator = undefined;
        liveMcp = undefined;
      }
    } else if (!coldOnly) {
      try {
        warmSession = new WarmVisualSession(exe, activeModel);
        warmSession.warmup();
      } catch {
        warmSession = undefined;
      }
    }
  }
  let modelsPromise: Promise<AgyModelInfo[]> | undefined;
  const getAvailableModels = () => {
    if (!modelsPromise) {
      modelsPromise = listAgyModels(exe).catch(() => [{ id: DEFAULT_AI_MODEL, label: "Gemini 4 Neon (Low)" }]);
    }
    return modelsPromise;
  };
  if (liveMode) void getAvailableModels();
  const live=liveMode && learner?new LiveCoach(learner,studio,
    !existsSync(exe)
      ? async () => { throw new Error("AGY CLI not found. AXIOM uses AGY CLI as its primary AI driver/orchestrator. Install and sign in to AGY CLI (or set AXIOM_AGY_PATH), or launch offline with --axiom-studio or --axiom-mock."); }
      : warmSession?(prompt,signal,attachments,onProgress)=>warmSession.generate(prompt,signal,attachments,onProgress)
        :(prompt,signal,attachments,onProgress)=>generateVisual(exe,prompt,signal,attachments,onProgress,activeModel),
    existsSync(exe) && liveMcp?(prompt,signal,onProgress,tid)=>liveMcp.runTurn(prompt,signal,onProgress,tid):undefined,
    warmSession?{
      hasCore:()=>warmSession.hasCorePrompt(),
      markCore:()=>warmSession.markCorePromptSent(),
      recycleIfBloated:()=>warmSession.recycleIfBloated(),
      activeModel:()=>activeModel,
    }:liveMcp?{
      hasCore:()=>false,
      markCore:()=>{},
      recycleIfBloated:()=>{},
      recycleMcp:()=>liveMcp.recycle(),
      activeModel:()=>activeModel,
      mcpTracker:liveOperator?.tracker,
    }:{
      hasCore:()=>false,
      markCore:()=>{},
      recycleIfBloated:()=>{},
      activeModel:()=>activeModel,
    }):undefined;
  const operator = operatorEnabled
    ? await listenStudioOperator(studio, process.env.AXIOM_OPERATOR_TOKEN ?? "", Number(process.env.AXIOM_OPERATOR_PORT ?? 47831),
      learner)
    : undefined;
  if (operator) console.log("AXIOM Studio operator " + operator.url);
  closeWorkspace = async () => {
    try {
      live?.stop();
      await warmSession?.close();
      await liveMcp?.close();
      await liveOperator?.close();
      await operator?.close();
    } finally {
      await learner?.close();
      await studio.close();
    }
  };
  if (learner) return {
    "learner:load": () => ({ scene: studio.snapshot(), state: learner.snapshot(), live:liveMode, activeModel, diagnostics:live?.diagnostics(), telemetry:live?.telemetry() }),
    "learner:adjust": (change:unknown) => {
      if(closing)throw new Error("AXIOM is closing.");
      return learner.adjust(change);
    },
    "learner:ask": (question: unknown) => {
      if (closing) throw new Error("AXIOM is closing.");
      return live?live.ask(question):learner.ask(question);
    },
    "learner:cancel": () => {live?.stop();return learner.cancel()},
    "learner:home": async () => {
      live?.stop();
      const receipt = await learner.home();
      if (receipt.ok && window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
        window.webContents.send("studio:committed", receipt.scene);
      }
      return receipt;
    },
    "learner:snapshot": (rawName: unknown) => {
      const name = typeof rawName === "string" ? rawName.trim() : "";
      if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(name)) {
        return { ok: false, message: "Snapshot name must be 1–40 letters, digits, _ or -." };
      }
      try {
        const saved = studio.saveSnapshot(name);
        return { ok: true, name: saved.name };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : "Could not save snapshot." };
      }
    },
    "learner:fullscreen": () => {
      if (!window || window.isDestroyed()) return false;
      const next = !window.isFullScreen();
      window.setFullScreen(next);
      return next;
    },
    "learner:models": async () => ({
      models: await getAvailableModels(),
      activeModel,
    }),
    "learner:preferences": (raw: unknown) => {
      if (!raw || typeof raw !== "object") return { activeModel };
      const prefs = raw as { reasoningEffort?: "low" | "medium" | "high"; unitSystem?: "SI" | "Imperial"; aiModel?: string };
      live?.setPreferences({ unitSystem: prefs.unitSystem });
      if (!lockedCliModel && typeof prefs.aiModel === "string" && AI_MODEL_ID_PATTERN.test(prefs.aiModel)) {
        activeModel = prefs.aiModel;
        warmSession?.setModel(activeModel);
        liveMcp?.setModel(activeModel);
      }
      return { activeModel };
    },
    "learner:preview-result": (result:unknown) => learner.reportPreview(result),
    "studio:report-view": (report: unknown) => studio.reportView(report),
  };
  return {
    "studio:load": () => studio.snapshot(),
    "studio:report-view": (report: unknown) => studio.reportView(report),
    "studio:apply": (request: unknown) => {
      if (closing) throw new Error("AXIOM is closing.");
      return studio.apply(request, false);
    },
    "studio:history": (request: unknown) => {
      if (closing) throw new Error("AXIOM is closing.");
      return studio.history(request, false);
    },
  };
}

async function lessonActions(profile: string) {
  const executable = process.env.AXIOM_AGY_PATH ?? join(app.getPath("home"), "AppData", "Local", "agy", "bin", "agy.exe");
  const runtime = mock ? new MockRuntime() : new AgyRuntime(profile, executable);
  const store = new CheckpointStore(join(profile, runtime.provider + "-session.json"));
  const lesson = new LessonDirector(runtime, store, state => {
    if (window && !window.isDestroyed()) window.webContents.send("axiom:state", state);
  });
  closeWorkspace = () => lesson.close();
  let recoverable = true;
  await lesson.restore().catch(() => { recoverable = false; });
  return {
    "axiom:load": () => lesson.snapshot(),
    "axiom:send": (text: unknown) => { if (recoverable && !closing) lesson.send(text); },
    "axiom:cancel": () => lesson.cancel(),
    "axiom:distance": (distanceM: unknown) => recoverable && !closing ? lesson.setDistance(distanceM) : undefined,
  };
}

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => window?.focus());
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", event => {
    if (!closeWorkspace || drained) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    void closeWorkspace().catch(console.error).finally(() => {
      drained = true;
      app.quit();
    });
  });
  void start().catch(error => {
    console.error(error);
    app.quit();
  });
} else {
  app.quit();
}

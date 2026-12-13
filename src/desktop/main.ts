import { app, BrowserWindow, ipcMain, net, protocol, session } from "electron";
import { resolve, relative, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AgyRuntime } from "../runtime/agy.js";
import { CheckpointStore } from "../runtime/checkpoint.js";
import { LessonDirector } from "../runtime/director.js";
import { LearnerCoach } from "../runtime/learner-coach.js";
import { MockRuntime } from "../runtime/mock.js";
import { StudioSession } from "../runtime/studio-session.js";
import { listenStudioOperator } from "./studio-operator.js";

const studioMode = process.argv.includes("--axiom-studio");
const operatorEnabled = process.argv.includes("--axiom-operator");
const learnerMode = operatorEnabled && !studioMode;
const appUrl = studioMode ? "axiom://app/studio.html" : "axiom://app/";
protocol.registerSchemesAsPrivileged([{ scheme: "axiom", privileges: { standard: true, secure: true } }]);

const mock = process.argv.includes("--axiom-mock");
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

  window = new BrowserWindow({
    width: 1440, height: 900, fullscreen: !studioMode && !process.argv.includes("--axiom-windowed"),
    backgroundColor: "#05070a", autoHideMenuBar: true, show: false,
    title: studioMode ? "AXIOM Scene Studio" : "AXIOM",
    webPreferences: {
      preload: fileURLToPath(new URL(learnerMode ? "./learner-preload.cjs"
        : studioMode ? "./studio-preload.cjs" : "./preload.cjs", import.meta.url)),
      sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged,
    },
  });
  window.on("resize",()=>invalidatePreview?.());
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
  const studio = new StudioSession(join(profile, "studio-scene.json"), scene => {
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
  const operator = operatorEnabled
    ? await listenStudioOperator(studio, process.env.AXIOM_OPERATOR_TOKEN ?? "", Number(process.env.AXIOM_OPERATOR_PORT ?? 47831),
      learner)
    : undefined;
  if (operator) console.log("AXIOM Studio operator " + operator.url);
  closeWorkspace = async () => {
    try {
      await operator?.close();
    } finally {
      await learner?.close();
      await studio.close();
    }
  };
  if (learner) return {
    "learner:load": () => ({ scene: studio.snapshot(), state: learner.snapshot() }),
    "learner:adjust": (change:unknown) => {
      if(closing)throw new Error("AXIOM is closing.");
      return learner.adjust(change);
    },
    "learner:ask": (question: unknown) => {
      if (closing) throw new Error("AXIOM is closing.");
      return learner.ask(question);
    },
    "learner:cancel": () => learner.cancel(),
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

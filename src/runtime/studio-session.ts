import {explorationControls} from "../shared/studio.js";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { blankStudio, validateStudioScene } from "../shared/studio-engine.js";
import {verifyProposal} from "./scene-verification.js";
import { studioHistorySchema, studioRequestSchema, type StudioReceipt, type StudioScene } from "../shared/studio.js";
import { describeStudio, describeStudioChange, studioViewReportSchema, type StudioChange, type StudioViewReport } from "../shared/studio-observation.js";

const historyLimit = 32;
const snapshotLimit = 8;
const fileLimit = 2 * 1024 * 1024;
const memoryFileLimit = 4 * 1024 * 1024;
const snapshotNamePattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/;

export interface StudioSnapshotInfo {
  name: string;
  revision: number;
  objectCount: number;
  note?: string;
  lessonGoal?: string;
}

export class StudioSession {
  private scene = blankStudio();
  private undoStack: StudioScene[] = [];
  private redoStack: StudioScene[] = [];
  private snapshots: { info: StudioSnapshotInfo; scene: StudioScene }[] = [];
  private autoSnapshotCount = 0;
  private savedPedagogy: unknown;
  private pending: Promise<unknown> = Promise.resolve();
  private memoryPending: Promise<unknown> = Promise.resolve();
  private unavailable = "";
  private change: StudioChange | null = null;
  private view: StudioViewReport | null = null;

  constructor(private readonly file: string, private readonly notify: (scene: StudioScene) => void = () => {}) {}

  async restore() {
    try {
      const data = await readFile(this.file, "utf8");
      if (Buffer.byteLength(data) > fileLimit) throw new Error("The scene file exceeds the size limit.");
      this.scene = validateStudioScene(JSON.parse(data));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      this.unavailable = "AXIOM could not restore the saved scene. Its file is still available for recovery.";
      return;
    }
    await this.restoreMemory();
  }

  private async restoreMemory() {
    try {
      const data = await readFile(this.file + ".memory.json", "utf8");
      if (Buffer.byteLength(data) > memoryFileLimit) return;
      const parsed = JSON.parse(data) as { snapshots?: unknown[]; autoSnapshotCount?: unknown; pedagogy?: unknown };
      if (!parsed || typeof parsed !== "object") return;
      if (parsed.pedagogy && typeof parsed.pedagogy === "object") {
        this.savedPedagogy = parsed.pedagogy;
      }
      if (!Array.isArray(parsed.snapshots)) return;
      const loaded: { info: StudioSnapshotInfo; scene: StudioScene }[] = [];
      for (const raw of parsed.snapshots.slice(-snapshotLimit)) {
        if (!raw || typeof raw !== "object") continue;
        const item = raw as { name?: unknown; note?: unknown; scene?: unknown };
        if (typeof item.name !== "string" || !snapshotNamePattern.test(item.name)) continue;
        try {
          const validScene = validateStudioScene(item.scene);
          const note = typeof item.note === "string" ? item.note.slice(0, 160) : undefined;
          loaded.push({
            info: {
              name: item.name,
              revision: validScene.revision,
              objectCount: validScene.objects.length,
              ...(note ? { note } : {}),
              ...(validScene.lesson?.goal ? { lessonGoal: validScene.lesson.goal } : {}),
            },
            scene: validScene,
          });
        } catch {
          /* Skip invalid snapshot entries without blocking scene recovery. */
        }
      }
      this.snapshots = loaded;
      if (typeof parsed.autoSnapshotCount === "number" && Number.isInteger(parsed.autoSnapshotCount) && parsed.autoSnapshotCount >= 0) {
        this.autoSnapshotCount = parsed.autoSnapshotCount;
      }
    } catch {
      /* Missing or unreadable companion memory file is non-fatal. */
    }
  }

  private async saveMemory() {
    try {
      const payload = JSON.stringify({
        schemaVersion: 1,
        autoSnapshotCount: this.autoSnapshotCount,
        ...(this.savedPedagogy ? { pedagogy: this.savedPedagogy } : {}),
        snapshots: this.snapshots.map(entry => ({
          name: entry.info.name,
          ...(entry.info.note ? { note: entry.info.note } : {}),
          scene: entry.scene,
        })),
      });
      if (Buffer.byteLength(payload) > memoryFileLimit) return;
      await mkdir(dirname(this.file), { recursive: true });
      const target = this.file + ".memory.json";
      await writeFile(target + ".tmp", payload, { encoding: "utf8", mode: 0o600 });
      await rename(target + ".tmp", target);
    } catch {
      /* Snapshot persistence failure never blocks live scene commits. */
    }
  }

  snapshot() {
    if (this.unavailable) throw new Error(this.unavailable);
    return this.scene;
  }

  observe() {
    return describeStudio(this.snapshot(), this.change, this.view);
  }

  reportView(raw: unknown) {
    const view=StudioSession.validatedView(this.scene,raw);
    if(view)this.view=view;
  }

  pedagogyState(): unknown {
    return this.savedPedagogy;
  }

  setPedagogyState(state: unknown) {
    this.savedPedagogy = state;
    this.memoryPending = this.memoryPending.then(() => this.saveMemory());
  }

  static validatedView(scene:StudioScene,raw: unknown) {
    const parsed = studioViewReportSchema.safeParse(raw);
    if (!parsed.success || parsed.data.revision !== scene.revision) return;
    const view = parsed.data;
    const ids = new Set(scene.objects.map(object => object.id));
    if (view.selectedId !== null && !ids.has(view.selectedId)) return;
    if (view.mode !== "edit") {
      if (!scene.timeline?.length) return;
      for (const cue of scene.timeline) for (const object of cue.state.objects) ids.add(object.id);
    }
    if (view.views.some(surface => surface.objects.some(object => !ids.has(object.id)))) return;
    for (const surface of view.views) {
      if(surface.handles && (new Set(surface.handles.map(h=>h.name)).size!==surface.handles.length ||
        surface.handles.some(h=>!explorationControls(scene).some(c=>c.name===h.name && c.handle?.id===h.id))))return;
      if(surface.handle && surface.handle!==scene.explore?.handle?.id)return;
      if(surface.detail && (surface.detail.id!==scene.detail?.id ||
        (surface.detail.mode==="split" && !scene.detail.reference)))return;
      if(surface.step!==undefined && !scene.model?.steps?.[surface.step])return;
      const check = surface.inspection;
      if (check && (view.mode!=="edit" || JSON.stringify(check.targets)!==JSON.stringify(scene.inspection?.targets)
        || check.samples.length!==check.targets.length
        || check.samples.some((sample,i)=>sample.id!==check.targets[i] || sample.clear>sample.tested))) return;
      if (check?.raster) {
        const {coverage,width,height}=check.raster;
        const areas=check.raster.silhouettes??[];
        if(new Set(areas.map(a=>a.id)).size!==areas.length || areas.some(a=>
          !check.targets.includes(a.id) || a.total>width*height || a.shown>a.total ||
          coverage.some(c=>c.id===a.id && c.pixels!==a.shown)))return;
        if (coverage.some(c=>!check.targets.includes(c.id)) || new Set(coverage.map(c=>c.id)).size!==coverage.length
          || coverage.reduce((sum,c)=>sum+c.pixels,0)>width*height) return;
      }
      if (check?.zoom && !scene.inspection?.diagram) return;
      if (check?.pins) {
        const requested = scene.inspection?.pins;
        if (!requested || requested.length!==check.pins.length || check.pins.some((pin,i)=>
          requested[i].id!==pin.id || (pin.blocker && !ids.has(pin.blocker)) ||
          (pin.state==="moved" && !requested[i].surface) ||
          (pin.state==="moved")!==!!pin.point ||
          (pin.state==="blocked" || pin.state==="moved")!==!!pin.blocker)) return;
      }
      if (surface.warnings?.some(i=>i.intentional)) return;
      const findings = [...surface.warnings??[],...check?.before??[],...check?.remaining??[]];
      if (findings.some(i=>i.intentional && (i.issue!=="partial" || !i.blocker ||
          !check?.targets.includes(i.id) ||
          !(scene.inspection?.overlayArrows?.includes(i.blocker) || scene.inspection?.overlayArrows?.includes(i.id))))) return;
      if(findings.some(issue=>!ids.has(issue.id) || (issue.blocker && !ids.has(issue.blocker)))) return;
    }
    return view;
  }

  apply(raw: unknown, publish = true) {
    return this.schedule(async () => {
      if (this.unavailable) return this.fail(this.unavailable);
      const parsed = studioRequestSchema.safeParse(raw);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return this.fail(`Invalid scene command at ${issue.path.join(".") || "request"}: ${issue.message}`);
      }
      if (parsed.data.baseRevision !== this.scene.revision) return this.stale();

      const {scene:next,report}=verifyProposal(this.scene,parsed.data);
      if(!next)return this.fail(report.message);

      if (!await this.save(next)) return this.fail("AXIOM could not save the scene change.");
      if (parsed.data.commands.some(c => c.op === "clear") && this.scene.objects.length > 0) {
        this.recordSnapshot(`before-clear-${++this.autoSnapshotCount}`, this.scene, "Automatic checkpoint before topic reset");
      }
      this.push(this.undoStack, this.scene);
      this.redoStack = [];
      this.commit(next, "apply", publish);
      return { ok: true, scene: next };
    });
  }

  saveSnapshot(name: string, note?: string): StudioSnapshotInfo {
    if (this.unavailable) throw new Error(this.unavailable);
    const trimmed = name.trim();
    if (!snapshotNamePattern.test(trimmed)) {
      throw new Error("Snapshot name must be 1–40 alphanumeric, hyphen, or underscore characters.");
    }
    return this.recordSnapshot(trimmed, this.scene, note?.trim().slice(0, 160));
  }

  listSnapshots(): StudioSnapshotInfo[] {
    return this.snapshots.map(entry => entry.info);
  }

  getSnapshot(name: string): StudioScene | undefined {
    const entry = this.snapshots.find(item => item.info.name === name);
    return entry ? structuredClone(entry.scene) : undefined;
  }

  restoreSnapshot(name: string, baseRevision: number, publish = true) {
    return this.schedule(async () => {
      if (this.unavailable) return this.fail(this.unavailable);
      if (baseRevision !== this.scene.revision) return this.stale();
      const entry = this.snapshots.find(item => item.info.name === name);
      if (!entry) return this.fail(`Snapshot '${name}' does not exist.`);
      const next: StudioScene = { ...structuredClone(entry.scene), revision: this.scene.revision + 1 };
      if (!await this.save(next)) return this.fail("AXIOM could not save the restored snapshot.");
      this.push(this.undoStack, this.scene);
      this.redoStack = [];
      this.commit(next, "apply", publish);
      return { ok: true, scene: next };
    });
  }

  private recordSnapshot(name: string, scene: StudioScene, note?: string): StudioSnapshotInfo {
    const info: StudioSnapshotInfo = {
      name,
      revision: scene.revision,
      objectCount: scene.objects.length,
      ...(note ? { note } : {}),
      ...(scene.lesson?.goal ? { lessonGoal: scene.lesson.goal } : {}),
    };
    this.snapshots = this.snapshots.filter(item => item.info.name !== name);
    this.snapshots.push({ info, scene: structuredClone(scene) });
    if (this.snapshots.length > snapshotLimit) this.snapshots.shift();
    this.memoryPending = this.memoryPending.then(() => this.saveMemory()).catch(() => undefined);
    return info;
  }

  history(raw: unknown, publish = true) {
    return this.schedule(async () => {
      if (this.unavailable) return this.fail(this.unavailable);
      const parsed = studioHistorySchema.safeParse(raw);
      if (!parsed.success) return this.fail("Expected a scene revision and undo or redo.");
      if (parsed.data.baseRevision !== this.scene.revision) return this.stale();
      const [source, destination] = parsed.data.direction === "undo"
        ? [this.undoStack, this.redoStack] : [this.redoStack, this.undoStack];
      const item = source.at(-1);
      if (!item) return this.fail(`No scene edit to ${parsed.data.direction}.`);

      const next = { ...item, revision: this.scene.revision + 1 };
      if (!await this.save(next)) return this.fail("AXIOM could not save the scene change.");
      source.pop();
      this.push(destination, this.scene);
      this.commit(next, parsed.data.direction, publish);
      return { ok: true, scene: next };
    });
  }

  async close() {
    await this.pending;
    await this.memoryPending;
  }

  private commit(next: StudioScene, action: StudioChange["action"], publish: boolean) {
    this.change = describeStudioChange(this.scene, next, action);
    this.scene = next;
    this.view = null;
    if (publish) this.notify(next);
  }

  private push(stack: StudioScene[], scene: StudioScene) {
    stack.push(scene);
    if (stack.length > historyLimit) stack.shift();
  }

  private schedule(call: () => Promise<StudioReceipt>): Promise<StudioReceipt> {
    const next = this.pending.then(call);
    this.pending = next.catch(() => undefined);
    return next;
  }

  private stale() {
    return this.fail("The scene changed. Inspect the latest revision before editing again.");
  }

  private fail(message: string): StudioReceipt {
    return { ok: false, message: message.slice(0, 500), scene: this.scene };
  }

  private async save(scene: StudioScene) {
    try {
      const data = JSON.stringify(scene);
      if (Buffer.byteLength(data) > fileLimit) return false;
      await mkdir(dirname(this.file), { recursive: true });
      await writeFile(this.file + ".tmp", data, { encoding: "utf8", mode: 0o600 });
      await rename(this.file + ".tmp", this.file);
      return true;
    } catch {
      return false;
    }
  }
}

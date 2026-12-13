import {explorationControls} from "../shared/studio.js";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { blankStudio, validateStudioScene } from "../shared/studio-engine.js";
import {verifyProposal} from "./scene-verification.js";
import { studioHistorySchema, studioRequestSchema, type StudioReceipt, type StudioScene } from "../shared/studio.js";
import { describeStudio, describeStudioChange, studioViewReportSchema, type StudioChange, type StudioViewReport } from "../shared/studio-observation.js";

const historyLimit = 32;
const fileLimit = 2 * 1024 * 1024;

export class StudioSession {
  private scene = blankStudio();
  private undoStack: StudioScene[] = [];
  private redoStack: StudioScene[] = [];
  private pending: Promise<unknown> = Promise.resolve();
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
          !check?.targets.includes(i.id) || !scene.inspection?.overlayArrows?.includes(i.blocker)))) return;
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
      this.push(this.undoStack, this.scene);
      this.redoStack = [];
      this.commit(next, "apply", publish);
      return { ok: true, scene: next };
    });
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

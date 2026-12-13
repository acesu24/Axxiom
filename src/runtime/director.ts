import { distanceSchema, lessonBeatSchema, studentInputSchema, type SessionView } from "../shared/contracts.js";
import type { AgentRuntime, RecentTurn } from "./agent-runtime.js";
import type { CheckpointStore } from "./checkpoint.js";
import { connectLessonTools } from "./tools.js";

export class LessonDirector {
  private view: SessionView;
  private recent: RecentTurn[] = [];
  private active?: AbortController;
  private distanceRequest = 0;
  private closing = false;
  private readonly tools = connectLessonTools();
  private pending = new Set<Promise<void>>();

  constructor(
    private readonly runtime: AgentRuntime,
    private readonly store: CheckpointStore,
    private readonly publish: (view: SessionView) => void,
  ) {
    this.view = {
      provider: runtime.provider, status: "idle", scene: null, headline: "", text: "", prompt: "",
      misconception: "", lastInput: "", error: "", turn: 0, usage: null,
    };
  }

  async restore() {
    try {
      const saved = await this.store.read();
      if (saved?.view.provider === this.runtime.provider) {
        this.view = { ...saved.view, status: "idle", error: "" };
        this.recent = saved.recent;
      }
    } catch {
      this.update({ status: "error", error: "The local session could not be restored. Its file is still available for recovery." });
      throw new Error("Session checkpoint is unreadable.");
    }
  }

  snapshot() {
    return this.view;
  }

  send(raw: unknown) {
    if (this.closing) return;
    const message = studentInputSchema.parse(raw);
    this.distanceRequest++;
    this.active?.abort();
    const controller = new AbortController();
    this.active = controller;
    this.update({ status: "thinking", lastInput: message, error: "", usage: null, turn: this.view.turn + 1 });

    void this.track(this.runTurn(message, controller));
  }

  cancel() {
    if (!this.active) return;
    this.active.abort();
    this.active = undefined;
    this.update({ status: "stopped", usage: null });
  }

  setDistance(raw: unknown) {
    const distanceM = distanceSchema.parse(raw);
    if (this.closing || !this.view.scene) return Promise.resolve();
    return this.track(this.moveDistance(distanceM, this.view.scene));
  }

  private async moveDistance(distanceM: number, base: NonNullable<SessionView["scene"]>) {
    const ticket = ++this.distanceRequest;
    this.cancel();
    const { revision, result: _result, ...spec } = base;
    const scene = await (await this.tools).compose({ ...spec, section: { ...spec.section, distanceM } }, revision + 1);
    if (ticket !== this.distanceRequest || this.view.scene !== base || this.active) return;
    this.update({ scene, status: "idle", error: "" });
    await this.save();
  }

  async close() {
    this.closing = true;
    this.cancel();
    await Promise.allSettled(this.pending);
    await (await this.tools).close();
    await this.store.flush();
  }

  private async runTurn(message: string, controller: AbortController) {
    const { signal } = controller;
    try {
      const answer = await this.runtime.generate({
        message, scene: this.view.scene, recent: this.recent, signal,
        onProgress: () => {
          if (this.active === controller && this.view.status === "thinking") this.update({ status: "speaking" });
        },
      });
      signal.throwIfAborted();
      const { scene: spec, ...copy } = lessonBeatSchema.parse(answer.beat);
      const scene = spec
        ? await (await this.tools).compose(spec, (this.view.scene?.revision ?? 0) + 1, signal)
        : this.view.scene;
      if (this.active !== controller) return;

      this.active = undefined;
      this.recent = [...this.recent, { student: message, tutor: copy.text }].slice(-6);
      this.update({ ...copy, scene, status: "idle", usage: answer.usage ?? null });
      await this.save();
    } catch (error) {
      if (this.active !== controller) return;
      const detail = error instanceof Error ? error.message.slice(0, 500) : "The lesson could not continue.";
      this.update({ status: "error", error: detail });
    } finally {
      if (this.active === controller) this.active = undefined;
    }
  }

  private update(next: Partial<SessionView>) {
    this.view = { ...this.view, ...next };
    this.publish(this.view);
  }

  private async save() {
    const view = this.view;
    try {
      await this.store.write({ version: 1, view, recent: this.recent });
    } catch {
      if (this.view === view) {
        this.update({ status: "error", error: "The lesson is still visible. The local checkpoint could not be saved." });
      }
    }
  }

  private track(job: Promise<void>) {
    this.pending.add(job);
    const dispose = () => { this.pending.delete(job); };
    void job.then(dispose, dispose);
    return job;
  }
}

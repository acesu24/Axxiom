import type { StudioCommand, StudioScene } from "../shared/studio";
import { sampleStudioTimeline, studioCueTimes, studioTimelineDuration } from "../shared/studio-timeline";

type Cue = NonNullable<StudioScene["timeline"]>[number];

export type StudioTimelineView =
  | { mode: "edit" }
  | { mode: "preview"; scene: StudioScene; timeMs: number }
  | { mode: "compare"; first: StudioScene; last: StudioScene; firstLabel: string; lastLabel: string };

function control<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error("Missing timeline control " + id);
  return element as T;
}

function seconds(timeMs: number) {
  return (timeMs / 1000).toFixed(2);
}

export class StudioTimelineControls {
  private readonly form = control<HTMLFormElement>("studio-cue-form");
  private readonly name = control<HTMLInputElement>("studio-cue-name");
  private readonly travel = control<HTMLInputElement>("studio-cue-duration");
  private readonly capture = control<HTMLButtonElement>("studio-cue-capture");
  private readonly list = control<HTMLUListElement>("studio-cue-list");
  private readonly play = control<HTMLButtonElement>("studio-timeline-play");
  private readonly replay = control<HTMLButtonElement>("studio-timeline-replay");
  private readonly speed = control<HTMLSelectElement>("studio-timeline-speed");
  private readonly scrub = control<HTMLInputElement>("studio-timeline-scrub");
  private readonly compare = control<HTMLButtonElement>("studio-timeline-compare");
  private readonly edit = control<HTMLButtonElement>("studio-timeline-edit");
  private readonly status = control("studio-timeline-state");
  private readonly time = control("studio-timeline-time");
  private scene?: StudioScene;
  private mode: StudioTimelineView["mode"] = "edit";
  private position = 0;
  private duration = 0;
  private arrivals: number[] = [];
  private speedMultiplier = 1;
  private cueListKey = "";
  private activeCue = "";
  private raf = 0;
  private lastFrame = 0;
  private playing = false;
  private capturePending = false;

  constructor(
    private readonly commit: (commands: StudioCommand[], message: string) => Promise<boolean>,
    private readonly draw: (view: StudioTimelineView) => void,
  ) {
    this.form.addEventListener("submit", event => {
      event.preventDefault();
      void this.captureCurrent();
    });
    this.play.addEventListener("click", () => {
      if (this.playing) {
        this.pause();
        this.refreshControls();
      } else {
        const at = this.mode === "edit" || this.position >= this.duration ? 0 : this.position;
        this.start(at);
      }
    });
    this.replay.addEventListener("click", () => { this.start(0); });
    this.speed.addEventListener("change", () => {
      if (this.playing) {
        const now = performance.now();
        this.position = Math.min(this.duration, this.position + Math.max(0, now - this.lastFrame) * this.speedMultiplier);
        this.lastFrame = now;
      }
      this.speedMultiplier = Number(this.speed.value);
    });
    this.scrub.addEventListener("input", () => { this.seek(this.scrub.valueAsNumber); });
    this.compare.addEventListener("click", () => { this.toggleComparison(); });
    this.edit.addEventListener("click", () => { this.returnToEdit(); });
    this.refreshControls();
    this.refreshTime();
  }

  get editing() {
    return this.mode === "edit";
  }

  setScene(scene: StudioScene) {
    if (this.scene === scene) return;
    this.scene = scene;
    this.arrivals = studioCueTimes(scene);
    this.duration = studioTimelineDuration(scene);
    this.position = Math.min(this.position, this.duration);
    const cues = scene.timeline ?? [];
    this.refreshCueList(cues);
    if ((this.mode === "compare" && cues.length < 2) || (this.mode === "preview" && cues.length === 0)) {
      this.returnToEdit();
      return;
    }
    this.refreshControls();
    this.refreshTime();
    if (this.mode !== "edit") this.render();
  }

  returnToEdit() {
    if (this.editing) return;
    const restoreFocus = document.activeElement === this.edit;
    this.pause();
    this.mode = "edit";
    this.position = 0;
    this.refreshControls();
    this.refreshTime();
    this.render();
    if (restoreFocus) this.name.focus({ preventScroll: true });
  }

  dispose() {
    this.pause();
  }

  private async captureCurrent() {
    if (!this.scene || !this.editing || this.capturePending) return;
    const cues = this.scene.timeline ?? [];
    const ids = new Set(cues.map(cue => cue.id));
    let number = 1;
    while (ids.has("cue-" + number)) number++;
    const enteredName = this.name.value;
    const id = "cue-" + number;
    const label = enteredName.trim() || "Cue " + number;
    this.capturePending = true;
    this.refreshControls();
    try {
      const ok = await this.commit([{ op: "cue_capture", id, label, durationMs: this.travel.valueAsNumber }], label + " captured.");
      if (ok && this.name.value === enteredName) this.name.value = "";
    } finally {
      this.capturePending = false;
      this.refreshControls();
    }
  }

  private refreshCueList(cues: Cue[]) {
    const key = JSON.stringify(cues.map(({ id, label, durationMs }) => [id, label, durationMs]));
    if (this.cueListKey === key) return;
    this.cueListKey = key;
    this.activeCue = "";

    const active = this.list.contains(document.activeElement)
      ? (document.activeElement as HTMLButtonElement).dataset
      : undefined;
    this.list.replaceChildren(...cues.map((cue, index) => {
      const entry = document.createElement("li");
      entry.dataset.cueId = cue.id;
      const jump = document.createElement("button");
      jump.type = "button";
      jump.dataset.cueJump = cue.id;
      jump.title = cue.label;
      jump.addEventListener("click", () => { this.seek(this.arrivals[index]); });

      const label = document.createElement("span");
      label.className = "studio-cue-label";
      label.textContent = cue.label;
      const time = document.createElement("span");
      time.className = "studio-cue-time";
      time.textContent = seconds(this.arrivals[index]) + " s";
      jump.append(label, time);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.dataset.cueRemove = cue.id;
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove cue " + cue.label);
      remove.addEventListener("click", () => {
        if (this.editing) void this.commit([{ op: "cue_remove", id: cue.id }], cue.label + " removed.");
      });
      entry.append(jump, remove);
      return entry;
    }));
    if (active) {
      const restored = Array.from(this.list.querySelectorAll<HTMLButtonElement>("button")).find(button => {
        const { cueJump, cueRemove } = button.dataset;
        return cueJump === active.cueJump && cueRemove === active.cueRemove;
      });
      (restored ?? this.capture).focus({ preventScroll: true });
    }
  }

  private refreshControls() {
    const canPlay = this.duration > 0;
    this.form.inert = !this.editing;
    this.name.disabled = !this.scene;
    this.travel.disabled = !this.scene;
    this.capture.disabled = !this.scene || this.capturePending || !this.editing;
    this.play.disabled = !canPlay;
    this.replay.disabled = !canPlay;
    this.speed.disabled = !canPlay;
    this.scrub.disabled = !canPlay;
    this.scrub.max = String(this.duration);
    this.compare.disabled = !canPlay;
    this.compare.setAttribute("aria-pressed", String(this.mode === "compare"));
    this.play.textContent = this.playing ? "Pause" : "Play";
    this.edit.hidden = this.editing;
    this.status.hidden = this.editing;
    this.status.textContent = this.mode === "compare" ? "Comparing first and last cues" : this.playing ? "Playing" : "Preview";
    for (const remove of this.list.querySelectorAll<HTMLButtonElement>("[data-cue-remove]")) {
      remove.disabled = !this.editing;
    }
  }

  private refreshTime() {
    this.scrub.value = String(Math.round(this.position));
    this.scrub.setAttribute("aria-valuetext", seconds(this.position) + " seconds");
    this.time.textContent = seconds(this.position) + " / " + seconds(this.duration) + " s";
    this.time.dataset.timeMs = String(Math.round(this.position));
    const arrival = this.editing || this.mode === "compare" ? -1 : this.arrivals.indexOf(this.position);
    const cueId = this.scene?.timeline?.[arrival]?.id ?? "";
    if (cueId === this.activeCue) return;
    this.activeCue = cueId;
    for (const jump of this.list.querySelectorAll<HTMLButtonElement>("[data-cue-jump]")) {
      jump.setAttribute("aria-current", String(jump.dataset.cueJump === cueId));
    }
  }

  private seek(at: number) {
    if (!this.scene?.timeline?.length) return;
    this.pause();
    this.mode = "preview";
    this.position = Math.max(0, Math.min(at, this.duration));
    this.refreshControls();
    this.refreshTime();
    this.render();
  }

  private start(at: number) {
    if (!this.scene || this.duration <= 0) return;
    this.pause();
    this.mode = "preview";
    this.position = at;
    this.playing = true;
    this.lastFrame = performance.now();
    this.refreshControls();
    this.refreshTime();
    this.render();
    this.raf = requestAnimationFrame(this.tick);
  }

  private pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private readonly tick = (now: number) => {
    if (!this.playing) return;
    this.position = Math.min(this.duration, this.position + Math.max(0, now - this.lastFrame) * this.speedMultiplier);
    this.lastFrame = now;
    this.refreshTime();
    this.render();
    if (this.position >= this.duration) {
      this.pause();
      this.refreshControls();
    } else {
      this.raf = requestAnimationFrame(this.tick);
    }
  };

  private toggleComparison() {
    if (this.mode === "compare") {
      this.returnToEdit();
      return;
    }
    if (!this.scene || this.duration <= 0) return;
    this.pause();
    this.mode = "compare";
    this.refreshControls();
    this.refreshTime();
    this.render();
  }

  private render() {
    const scene = this.scene;
    if (this.mode === "edit") {
      this.draw({ mode: "edit" });
    } else if (scene && this.mode === "preview") {
      this.draw({ mode: "preview", timeMs: this.position, scene: sampleStudioTimeline(scene, this.position) });
    } else if (scene?.timeline?.length) {
      this.draw({
        mode: "compare",
        first: sampleStudioTimeline(scene, 0),
        last: sampleStudioTimeline(scene, this.duration),
        firstLabel: scene.timeline[0].label,
        lastLabel: scene.timeline[scene.timeline.length - 1].label,
      });
    }
  }
}

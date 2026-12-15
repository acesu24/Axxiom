import {engineeringText} from "./engineering-text";
import type { OutputDisplay } from "./output-display";
import { sampleStudioTimeline, studioTimelineDuration } from "../shared/studio-timeline";
import type { SpatialRenderer } from "./spatial";
import type { Cloud } from "./constellation";
import type { FigureAttachment, LearnerBridge, LearnerState } from "../shared/learner-coach";
import { createStudioGraph } from "../shared/studio-graph";
import type { StudioScene, StudioCamera } from "../shared/studio";
import { Exploration,controlLayout } from "./exploration";
import { StudioWorld } from "./studio-world";

interface StudyElements {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  labels: HTMLElement;
  fallback: HTMLElement;
  notes: HTMLElement;
  reply: HTMLElement;
  outputDisplay?: OutputDisplay;
}

export class LearnerStudy {
  private readonly exploration:Exploration;
  private scene?: StudioScene;
  private state?: LearnerState;
  private world?: StudioWorld;
  private stopPreview?:()=>void;
  private selectedId: string | null = null;
  private reportTimer = 0;
  private unavailable = false;
  private closed = false;
  private readonly unsubscribe: Array<() => void>;

  private playback?: StudioScene;
  private lastClip?: StudioScene;
  private elapsed = 0;
  private paused = false;
  private source?: Cloud;
  private flight?: ReturnType<SpatialRenderer["swarm"]>;
  private frame = 0;
  private readonly motion = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(
    private readonly bridge: LearnerBridge,
    private readonly elements: StudyElements,
    private readonly changed: () => void,
    private readonly getGlobe: () => SpatialRenderer | undefined,
    private readonly follow: (view: StudioCamera) => void,
  ) {
    this.exploration=new Exploration(elements.stage,bridge,scene=>{
      this.updateReply();
      this.world?.render(scene,this.selectedId,{interactive:!this.exploration.editing,inspect:true,holdCamera:this.exploration.editing});
    },scene=>this.acceptScene(scene,true));
    window.addEventListener("resize", this.finish);
    this.motion.addEventListener("change", this.finish);
    this.unsubscribe = [
      bridge.subscribeScene(scene => this.acceptScene(scene)),
      bridge.subscribeState(state => this.acceptState(state)),
      bridge.subscribePreview(({id,scene})=>this.preview(id,scene)),
    ];
  }

  live=false;
  get failure(){return this.state?.failure}
  async start() {
    const { scene, state, live } = await this.bridge.load();
    this.live=!!live;
    this.acceptScene(scene);
    this.acceptState(state);
  }

  get active() { return Boolean(this.scene?.objects.length); }
  get pending() { return Boolean(this.state?.pending); }
  get progress(){
    if(!this.live)return "Waiting for the coach…";
    if(this.state?.pending?.stage)return `AGY · ${this.state.pending.stage}…`;
    switch(this.state?.pending?.attempt){
      case 2:return "AGY is revising the drawing…";
      case 3:return "AGY is trying a simpler view…";
      default:return "AGY is preparing the scene…";
    }
  }
  get animating() { return !!this.source || !!this.playback; }
  get canOrbit() { return this.active && !this.animating && !this.unavailable; }
  get ready() { return this.scene !== undefined && this.state !== undefined; }

  async ask(text: string, attachment?: FigureAttachment) {
    await this.exploration.settle();
    this.finish();
    // Publish the latest selection and camera before exposing the question to the coach.
    await this.reportView();
    this.acceptState(await this.bridge.ask(attachment ? { question: text, attachment } : text));
  }

  async cancel() {
    this.acceptState(await this.bridge.cancel());
  }

  dispose() {
    this.closed = true;
    this.exploration.dispose();
    window.removeEventListener("resize", this.finish);
    this.motion.removeEventListener("change", this.finish);
    this.clearSwarm();
    window.clearTimeout(this.reportTimer);
    this.unsubscribe.forEach(stop => stop());
    this.stopPreview?.();
    this.world?.dispose();
  }

  private preview(id:string,scene:StudioScene){
    this.stopPreview?.();
    const stage=document.createElement("div");
    stage.className="study-stage";
    controlLayout(stage,scene);
    stage.inert=true;
    stage.style.visibility="hidden";
    stage.style.opacity="0";
    stage.style.pointerEvents="none";
    const canvas=document.createElement("canvas");
    canvas.style.cssText="display:block;width:100%;height:100%";
    const labels=document.createElement("div");
    labels.className="study-labels";
    stage.append(canvas,labels);
    this.elements.stage.after(stage);
    let world:StudioWorld|undefined;
    let finished=false;
    const capturePreviewPng=()=>{
      try {
        if(!canvas.width || !canvas.height)return;
        const maxWidth=512;
        const scale=Math.min(1,maxWidth/canvas.width);
        const w=Math.max(1,Math.round(canvas.width*scale));
        const h=Math.max(1,Math.round(canvas.height*scale));
        const copy=document.createElement("canvas");
        copy.width=w;
        copy.height=h;
        const ctx=copy.getContext("2d");
        if(!ctx)return;
        ctx.drawImage(canvas,0,0,w,h);
        const url=copy.toDataURL("image/png");
        if(url.length<=350000)return url;
      } catch { /* Canvas readback is optional; structured observation remains primary. */ }
    };
    const finish=(ok=false,screenshot?:string)=>{
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      this.stopPreview=undefined;
      let view;
      let midframe:{hidden:string[];outside:string[]}|undefined;
      try {
        if(ok){
          view=world?.observe();
          if(view && world && scene.timeline && scene.timeline.length>=2 && scene.inspection?.targets.length){
            const total=studioTimelineDuration(scene);
            const lastDur=scene.timeline.at(-1)?.durationMs??0;
            if(total>0 && lastDur>0){
              const midStage=sampleStudioTimeline(scene,Math.max(0,total-lastDur/2));
              world.render({...scene,...midStage},null,{immediate:true,interactive:false,inspect:false});
              const midView=world.observe();
              if(midView){
                const targets=new Set(scene.inspection.targets);
                const hidden=midView.objects.filter(o=>targets.has(o.id)&&o.state==="hidden").map(o=>o.id);
                const outside=midView.objects.filter(o=>targets.has(o.id)&&o.state==="outside").map(o=>o.id);
                if(hidden.length || outside.length)midframe={hidden,outside};
              }
            }
          }
        }
      }
      catch { /* A failed readback cannot authorize presentation. */ }
      finally {
        stage.remove();
        world?.dispose(true);
      }
      if(!this.closed)void this.bridge.reportPreview({id,view:view?{
        revision:scene.revision,mode:"edit",selectedId:null,views:[view],
      }:null,...(screenshot?{screenshot}:{}),...(midframe?{midframe}:{})}).catch(()=>{ /* The desktop may be closing. */ });
    };
    const timer=window.setTimeout(finish,8500);
    this.stopPreview=finish;
    try {
      world=new StudioWorld(canvas,labels,{
        select:()=>{},orbit:()=>{},unavailable:()=>finish(),
        onDraw:()=>{const png=capturePreviewPng();queueMicrotask(()=>finish(true,png));},
      },"learner");
      world.render(scene,null,{immediate:true,interactive:false,inspect:true});
    } catch { finish() }
  }

  private acceptState(state: LearnerState) {
    if (this.closed || (this.state && state.sequence <= this.state.sequence)) return;
    this.stopPreview?.();
    this.state = state;
    this.updateReply();
    if(!this.animating)this.exploration.place(this.world);
    this.changed();
  }

  private acceptScene(scene: StudioScene, learnerEdit=false) {
    if (this.closed || (this.scene && scene.revision <= this.scene.revision)) return;
    const prior = this.scene;
    const interrupted = this.animating;
    this.clearSwarm();
    const globe = this.getGlobe();
    if (prior && !interrupted && globe && !this.unavailable && !this.motion.matches) {
      const ids = (model: StudioScene) => {
        const graph = createStudioGraph(model);
        return model.objects.filter(o => !["note", "group"].includes(o.geometry.kind)
          && graph.visible(o.id) && graph.opacity(o.id) > 0).map(o => o.id);
      };
      const prev = new Set(ids(prior));
      const next = ids(scene);
      if (next.length && !next.some(id => prev.has(id))) {
        this.source = this.active ? this.world?.sampleParticles(globe.particleCount) : globe.globeCloud();
        if (this.source) this.elements.stage.dataset.swarm = "waiting";
      }
    }
    this.lastClip = undefined;
    // Only play cues captured by this exact response, in command order.
    const reply = this.state?.reply;
    if (prior && scene.objects.length && !this.unavailable && !this.motion.matches &&
        reply?.revision === scene.revision && reply.cues) {
      const timeline = reply.cues.flatMap(id => scene.timeline?.filter(cue => cue.id === id) ?? []);
      if (timeline.length >= 2) this.lastClip = this.playback = { ...scene, timeline };
    }
    this.scene = scene;
    const { stage } = this.elements;
    this.exploration.update(scene,this.animating || this.pending || this.unavailable);
    stage.hidden = !this.active;
    stage.dataset.revision = String(scene.revision);
    if (this.selectedId && !scene.objects.some(object => object.id === this.selectedId)) this.selectedId = null;

    if (this.active && !this.unavailable) {
      this.world ??= this.createWorld();
      const initial = this.playback ? this.sampleClip(this.playback,0) : scene;
      this.world.render(initial, this.selectedId, { immediate: this.animating, interactive: !this.animating, inspect: !this.playback, holdCamera:learnerEdit });
      if (this.playback && !this.source) this.play();
    } else if (!this.active) {
      window.clearTimeout(this.reportTimer);
      this.reportTimer = 0;
      this.world?.dispose();
      this.world = undefined;
    }
    if (this.unavailable) this.updateFallback();
    this.updateReply();
    this.changed();
  }

  private clearSwarm() {
    if (!this.animating) return;
    this.playback = undefined;
    this.elapsed = 0;
    this.paused = false;
    delete this.elements.stage.dataset.playing;
    cancelAnimationFrame(this.frame);
    this.flight?.dispose();
    this.flight = undefined;
    this.source = undefined;
    const { stage } = this.elements;
    delete stage.dataset.swarm;
    stage.style.removeProperty("--solid");
    stage.style.removeProperty("--ink");
  }

  private graphicsQuality: "performance" | "balanced" | "high" = "balanced";
  private graphicsShadows = true;
  private graphicsTheme?:import("./themes").AxiomTheme;

  setGraphics(quality: "performance" | "balanced" | "high", shadows: boolean, theme:import("./themes").AxiomTheme) {
    this.graphicsTheme=theme;
    this.graphicsQuality = quality;
    this.graphicsShadows = shadows;
    this.world?.setGraphics(quality, shadows,theme);
  }

  resetCamera() {
    if (!this.scene || !this.world) return false;
    this.world.render(this.scene, this.selectedId, { interactive: true, inspect: true });
    return true;
  }

  get hasMotion() {
    return Boolean(this.lastClip && !this.source && !this.unavailable && !this.pending);
  }

  replay() {
    return this.control("KeyR");
  }

  snapAxis(direction: readonly [number, number, number]): boolean {
    if (!this.world || !this.active) return false;
    this.world.snapToAxis(direction);
    return true;
  }

  jumpToCue(cueId: string) {
    if (!this.scene?.timeline?.length || !this.world) return;
    const cue = this.scene.timeline.find(c => c.id === cueId);
    if (!cue) return;
    cancelAnimationFrame(this.frame);
    this.playback = undefined;
    delete this.elements.stage.dataset.playing;
    this.world.transitionCue(this.scene,cue.id,this.selectedId);
    this.changed();
  }

  get motionHint() {
    if (!this.lastClip || this.source || this.unavailable || this.pending || this.motion.matches) return "";
    if (!this.playback) return "Drag to orbit · R replay";
    return this.paused ? "K resume · ← → step · Esc finish" : "K pause · Esc finish";
  }

  control(key: string) {
    if(this.exploration.editing)return false;
    if(!this.animating && !this.pending && (key==="ArrowLeft" || key==="ArrowRight") &&
      this.world?.stepEquation(key==="ArrowRight"?1:-1))return true;
    if (!this.motionHint || !this.lastClip) return false;
    if (key === "KeyR") {
      cancelAnimationFrame(this.frame);
      this.elapsed = 0;
      this.playback = this.lastClip;
      this.updateReply();
      this.play();
      this.changed();
      return true;
    }
    if (!this.playback || !["KeyK", "ArrowLeft", "ArrowRight"].includes(key)) return false;
    cancelAnimationFrame(this.frame);
    if (key === "KeyK" && this.paused) this.play();
    else {
      this.paused = true;
      this.elements.stage.dataset.playing = "paused";
      const duration = studioTimelineDuration(this.playback);
      const step = key === "KeyK" ? 0 : key === "ArrowRight" ? .1 : -.1;
      this.elapsed = Math.max(0, Math.min(duration,this.elapsed + duration*step));
      this.showFrame();
    }
    this.changed();
    return true;
  }

  private showFrame() {
    if (!this.playback) return;
    this.world?.render(this.sampleClip(this.playback,this.elapsed),this.selectedId,{immediate:true,interactive:false,timeMs:this.elapsed});
  }

  private sampleClip(clip:StudioScene,time:number){
    // A comparison may reference a saved cue outside the selected playback range.
    return {...sampleStudioTimeline(clip,time),timeline:this.scene?.timeline};
  }

  private play() {
    const clip = this.playback;
    if (!clip) return;
    const duration = studioTimelineDuration(clip);
    this.paused = false;
    const offset = this.elapsed;
    let epoch: number | undefined;
    this.elements.stage.dataset.playing = "true";
    const tick = (now: number) => {
      epoch ??= now;
      this.elapsed = offset + now-epoch;
      if (this.elapsed >= duration) return this.finish();
      this.showFrame();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  readonly finish = () => {
    this.exploration.cancel();
    if (!this.animating) return;
    this.clearSwarm();
    if (this.scene) this.world?.render(this.scene, this.selectedId);
    this.changed();
  };

  private launch() {
    if (!this.source || this.flight) return;
    const globe = this.getGlobe();
    if (!globe) return this.finish();
    const destination = this.world?.sampleParticles(globe.particleCount);
    if (!destination) return this.finish();
    const { stage } = this.elements;
    const reply = this.state?.reply;
    const path = reply && reply.revision === this.scene?.revision ? reply.flight : undefined;
    this.flight = globe.swarm(this.source, destination, path);
    const ease = (t: number) => {
      const u = Math.max(0, Math.min(1,t));
      return u*u*(3-2*u);
    };
    let last: number | undefined;
    let progress = 0;
    const draw = (now: number) => {
      // Preserve the formation stages after a long compositor stall. Normal
      // frames still advance by their elapsed fraction of the authored time.
      const elapsed = Math.max(0,now-(last ?? now));
      last = now;
      progress += Math.min(.2,elapsed/(path?.durationMs ?? 2750));
      const t = progress;
      if (t >= 1 && this.playback) {
        const clip = this.playback;
        this.clearSwarm();
        this.playback = clip;
        this.play();
        this.changed();
        return;
      }
      if (t >= 1 || !this.getGlobe()) return this.finish();
      const phase = t < .3 ? "release" : t < .72 ? "weave" : "resolve";
      if (stage.dataset.swarm !== phase) stage.dataset.swarm = phase;
      stage.style.setProperty("--solid", String(ease((t-.73)/.24)));
      stage.style.setProperty("--ink", String(ease((t-.87)/.13)));
      this.flight?.draw(t);
      this.frame = requestAnimationFrame(draw);
    };
    this.frame = requestAnimationFrame(draw);
  }

  private createWorld() {
    const { canvas, labels } = this.elements;
    const world = new StudioWorld(canvas, labels, {
      select: id => {
        this.selectedId = id;
        if (this.scene) this.world?.render(this.scene, id);
      },
      orbit: () => this.queueReport(),
      unavailable: () => {
        if (this.closed) return;
        this.unavailable = true;
        this.clearSwarm();
        canvas.hidden = true;
        labels.hidden = true;
        this.updateFallback();
        this.updateReply();
        this.changed();
      },
      onDraw: view => {
        this.follow(view);
        if (this.source) return this.launch();
        if (this.playback) return;
        this.updateReply();
        this.exploration.place(this.world);
        this.queueReport();
      },
    }, "learner");
    world.setCueHandler(cueId => this.jumpToCue(cueId));
    world.setGraphics(this.graphicsQuality, this.graphicsShadows,this.graphicsTheme);
    return world;
  }

  private updateFallback() {
    this.elements.fallback.hidden = !this.active;
    if (!this.scene) return;
    const graph = createStudioGraph(this.scene);
    const notes = this.scene.objects.flatMap(object => {
      if (!graph.visible(object.id) || object.geometry.kind !== "note") return [];
      const li = document.createElement("li");
      li.textContent = object.geometry.text;
      return [li];
    });
    this.elements.notes.replaceChildren(...notes);
  }

  private updateReply() {
    const { reply, outputDisplay } = this.elements;
    const latest = this.state?.reply;
    if(this.scene)this.exploration.update(this.scene,this.animating || this.pending || this.unavailable);
    if (this.exploration.editing || this.animating || !latest || this.scene?.revision !== latest.revision) {
      if (outputDisplay) outputDisplay.hideForScene();
      else reply.hidden = true;
      return;
    }
    if (this.active && !this.unavailable && this.world?.drawnRevision() !== latest.revision) return;
    if (outputDisplay) {
      outputDisplay.setContent(latest.text, latest.revision, this.scene?.lesson?.goal);
      return;
    }
    engineeringText(reply,latest.text);
    reply.dataset.revision = String(latest.revision);
    reply.hidden = false;
  }

  private queueReport() {
    if (this.closed || this.reportTimer) return;
    this.reportTimer = window.setTimeout(() => {
      this.reportTimer = 0;
      void this.reportView().catch(() => {});
    }, 70);
  }

  private async reportView() {
    const revision = this.scene?.revision;
    if (this.closed || this.exploration.editing || this.animating || revision === undefined || this.world?.drawnRevision() !== revision) return;
    const view = this.world.observe();
    if (!view) return;
    await this.bridge.reportView({ revision, mode: "edit", selectedId: this.selectedId, views: [view] });
  }
}

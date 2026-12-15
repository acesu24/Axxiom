import { randomUUID } from "node:crypto";
import { adjustmentRequest, coachResponseSchema, learnerAskSchema, type FigureAttachment, type LearnerState } from "../shared/learner-coach.js";
import type { StudioReceipt } from "../shared/studio.js";
import type {TurnSummary} from "../shared/learner-coach.js";
import {evaluateModel} from "../shared/parameters.js";
import type { StudioSession } from "./studio-session.js";
import {CoachPreview,type DrawPreview} from "./coach-preview.js";

function differences(before:StudioReceipt["scene"],after:StudioReceipt["scene"]){
  const prior=new Map((before.model?evaluateModel(before.model).quantities:[]).map(q=>[q.name,q]));
  return (after.model?evaluateModel(after.model).quantities:[]).flatMap(({name,unit,value})=>{
    const old=prior.get(name);
    return old && old.unit===unit && old.value!==value?[{name,unit,from:old.value,to:value}]:[];
  }).slice(0,12);
}

export class LearnerCoach {
  private adjustments:Pick<TurnSummary,"revision"|"changes">[]=[];
  private state: LearnerState = { sequence: 0, pending: null, reply: null };
  private queue: Promise<unknown> = Promise.resolve();
  private drafts=new CoachPreview();
  private recent:TurnSummary[]=[];
  private attachment?:{ turnId: string; file: FigureAttachment };

  constructor(
    private readonly studio: StudioSession,
    private readonly notify: (state: LearnerState) => void = () => {},
    private readonly draw?:DrawPreview,
  ) {}

  snapshot() {
    return this.state;
  }

  read(){
    const scene=this.studio.snapshot();
    const view=this.studio.observe().view;
    const step=view?.views[0]?.step;
    const adjustment=this.adjustments.at(-1);
    const snapshots=this.studio.listSnapshots();
    return {...this.state,context:{
      ...(adjustment?.revision===scene.revision && {adjustment,adjustments:this.adjustments}),
      revision:scene.revision,lesson:scene.lesson??null,
      ...(step!==undefined && {equation:scene.model?.steps?.[step]?.quantity}),
      ...(snapshots.length && {snapshots}),
      selectedId:view?.selectedId??null,recent:this.recent,
    }};
  }

  ask(raw: unknown): Promise<LearnerState> {
    const parsed = learnerAskSchema.safeParse(raw);
    if (!parsed.success) return Promise.reject(new Error("Enter a question of 1–2,000 characters (optional PNG/JPEG/WebP/PDF figure ≤ 10 MB)."));
    const question = typeof parsed.data === "string" ? parsed.data : parsed.data.question;
    const file = typeof parsed.data === "string" ? undefined : parsed.data.attachment;
    return this.schedule(() => {
      const id = randomUUID();
      this.attachment = file ? { turnId: id, file } : undefined;
      return this.update({
        pending: {
          id,
          question,
          ...(file ? { attachment: { name: file.name, mimeType: file.mimeType } } : {}),
        },
      });
    });
  }

  pendingAttachment(): FigureAttachment | undefined {
    if (!this.attachment || this.attachment.turnId !== this.state.pending?.id) return;
    return this.attachment.file;
  }

  adjust(raw:unknown):Promise<StudioReceipt>{
    return this.schedule(async()=>{
      const scene=this.studio.snapshot();
      if(this.state.pending)return {ok:false as const,message:"Wait for the coach to finish.",scene};
      let request;
      try{request=adjustmentRequest(scene,raw)}
      catch{return {ok:false as const,message:"This control is no longer active.",scene}}
      // The initiating learner receives the persisted scene directly through IPC.
      const receipt=await this.studio.apply(request,false);
      if(receipt.ok){
        this.adjustments=[...this.adjustments,{revision:receipt.scene.revision,
          changes:differences(scene,receipt.scene)}].slice(-6);
        this.update({reply:null});
      }
      return receipt;
    });
  }

  setStage(id:string,stage:string){
    const pending=this.state.pending;
    if(pending?.id!==id || pending.stage===stage)return false;
    this.state={...this.state,pending:{...pending,stage:stage.slice(0,80)}};
    this.notify(this.state);
    return true;
  }

  retry(id:string,attempt:2|3){
    return this.schedule(()=>{
      const pending=this.state.pending;
      if(pending?.id!==id)return false;
      this.update({pending:{...pending,attempt}});
      return true;
    });
  }

  fail(id:string,failure:string){
    return this.schedule(()=>this.state.pending?.id===id?this.update({pending:null,failure}):this.state);
  }

  cancel(): Promise<LearnerState> {
    return this.schedule(() => this.state.pending ? this.update({ pending: null }) : this.state);
  }

  home(): Promise<StudioReceipt> {
    return this.schedule(async () => {
      const scene = this.studio.snapshot();
      if (!scene.objects.length) {
        this.update({ pending: null, reply: null, failure: undefined });
        return { ok: true as const, message: "Already at the AXIOM globe.", scene };
      }
      const receipt = await this.studio.apply({ baseRevision: scene.revision, commands: [{ op: "clear" }] }, true);
      if (receipt.ok) {
        this.adjustments = [];
        this.drafts.clear();
        this.update({ pending: null, reply: null, failure: undefined });
      }
      return receipt;
    });
  }

  async preview(raw:unknown){
    const {result}=await this.schedule(()=>({result:this.drafts.begin(raw,this.state.pending?.id,this.studio.snapshot(),this.draw)}));
    return result;
  }

  reportPreview(raw:unknown){this.drafts.report(raw)}
  expirePreview(){this.drafts.clear()}
  previewScreenshot(){return this.drafts.screenshot()}

  undo(turnId:string):Promise<StudioReceipt>{
    return this.schedule(async()=>{
      const scene=this.studio.snapshot();
      if(this.state.pending?.id!==turnId)
        return {ok:false as const,message:"This question is no longer pending.",scene};
      const receipt=await this.studio.history({baseRevision:scene.revision,direction:"undo"});
      if(receipt.ok){
        this.adjustments=[];
        this.update({pending:null,reply:{turnId,text:"Restored the previous scene state.",revision:receipt.scene.revision}});
      }
      return receipt;
    });
  }

  restoreSnapshot(turnId:string,name:string):Promise<StudioReceipt>{
    return this.schedule(async()=>{
      const scene=this.studio.snapshot();
      if(this.state.pending?.id!==turnId)
        return {ok:false as const,message:"This question is no longer pending.",scene};
      const receipt=await this.studio.restoreSnapshot(name,scene.revision);
      if(receipt.ok){
        this.adjustments=[];
        this.update({pending:null,reply:{turnId,text:"Restored snapshot "+name+".",revision:receipt.scene.revision}});
      }
      return receipt;
    });
  }

  present(id:string):Promise<StudioReceipt>{
    return this.schedule(()=>{
      const response=this.drafts.take(id);
      if(!response)return {ok:false as const,message:"Preview expired. Preview the current question again.",scene:this.studio.snapshot()};
      return this.commit(response);
    });
  }

  respond(raw: unknown): Promise<StudioReceipt> {
    return this.schedule(()=>this.commit(raw));
  }

  private async commit(raw:unknown):Promise<StudioReceipt>{
    const response = coachResponseSchema.safeParse(raw);
    const scene = this.studio.snapshot();
    if (!response.success) return { ok: false, message: "The coach response is invalid.", scene };
    const { turnId, baseRevision, commands, text } = response.data;
    if (this.state.pending?.id !== turnId) {
      return { ok: false, message: "This question is no longer pending. Read the current question before responding.", scene };
    }
    if (scene.revision !== baseRevision) {
      return { ok: false, message: "The scene changed. Inspect the latest revision before responding.", scene };
    }

    // Use capture order within this turn. Never replay unrelated saved cues.
    const cues = new Set<string>();
    for (const op of commands) {
      if (op.op === "clear") cues.clear();
      if (op.op === "cue_remove" || op.op === "cue_capture") cues.delete(op.id);
      if (op.op === "cue_capture") cues.add(op.id);
    }
    const receipt = commands.length ? await this.studio.apply({ baseRevision, commands }) : { ok: true, scene } as const;
    if (receipt.ok) {
      this.adjustments=[];
      const reset=commands.some(c=>c.op==="clear");
      if(reset)this.recent=[];
      const changes=reset?[]:differences(scene,receipt.scene);
      this.recent=[...this.recent,{revision:receipt.scene.revision,question:this.state.pending.question,
        answer:text,changes}].slice(-6);
      this.update({ pending: null, reply: { turnId, text, revision: receipt.scene.revision,
        ...(response.data.flight ? { flight: response.data.flight } : {}),
        ...(cues.size >= 2 ? { cues: [...cues] } : {}),
      } });
    }
    return receipt;
  }

  async close(): Promise<void> {
    await this.queue;
    this.drafts.clear();
  }

  private update(change: Partial<Pick<LearnerState, "pending" | "reply" | "failure">>): LearnerState {
    this.drafts.clear();
    if ("pending" in change && !change.pending) this.attachment = undefined;
    const {failure: previousFailure,...state}=this.state;
    this.state = { ...state, ...change, sequence: state.sequence + 1 };
    this.notify(this.state);
    return this.state;
  }

  private schedule<T>(action: () => T | Promise<T>): Promise<T> {
    const next = this.queue.then(action);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

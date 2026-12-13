import {randomUUID} from "node:crypto";
import {attemptSchema,draftSchema,nextAction,nextSchema,recover} from "./preview-recovery.js";
import {z} from "zod";
import {coachResponseSchema} from "../shared/learner-coach.js";
import {studioViewReportSchema} from "../shared/studio-observation.js";
import {studioRequestSchema,type StudioScene} from "../shared/studio.js";
import {StudioSession} from "./studio-session.js";
import {verifyProposal,verificationSchema} from "./scene-verification.js";
import {createStudioGraph} from "../shared/studio-graph.js";

type Response=z.output<typeof coachResponseSchema>;
const resultSchema=z.strictObject({
  status:z.enum(["ready","review","invalid","expired","unavailable"]),
  message:z.string(),previewId:z.uuid().optional(),
  verification:verificationSchema.optional(),view:studioViewReportSchema.optional(),
});
type Preview=z.output<typeof resultSchema>;
export const previewSchema=resultSchema.extend({
  attempts:z.array(attemptSchema).max(3),next:nextSchema,
});
export type DrawPreview=(draft:{id:string;scene:StudioScene})=>boolean;

// One transient candidate per learner. Never hold the question queue while
// waiting for GPU readback. A newer draft or question expires the old one.
export class CoachPreview {
  private pending?:{id:string;scene:StudioScene;response:Response;
    verification:z.output<typeof verificationSchema>;finish:(result:Preview)=>void};
  private ready?:{id:string;response:Response};
  private generation=0;

  clear(){
    this.generation++;
    this.ready=undefined;
    this.pending?.finish({status:"expired",message:"The question or draft changed."});
  }

  take(id:string){
    if(this.ready?.id!==id)return;
    const response=this.ready.response;
    this.ready=undefined;
    return response;
  }

  async begin(raw:unknown,turn:string|undefined,current:StudioScene,draw?:DrawPreview):Promise<z.output<typeof previewSchema>>{
    const attempts:z.output<typeof attemptSchema>[]=[];
    const done=(result:Preview,orbit?:boolean)=>({...result,attempts,next:nextAction(result.status,
      result.view?.views[0],result.verification?.ok===false,orbit)});
    const parsed=draftSchema.safeParse(raw);
    if(!parsed.success || !parsed.data.commands.length)return done({status:"invalid",message:"Provide a visual reply."});
    const {recovery,...response}=parsed.data;
    if(response.turnId!==turn || response.baseRevision!==current.revision)
      return done({status:"expired",message:"Read the pending turn and scene revision again."});
    this.clear();
    const generation=this.generation;
    const command=response.commands.at(-1);
    if(command?.op!=="inspect")return done(await this.attempt(response,current,draw));
    let strategy:z.output<typeof attemptSchema>["strategy"]="original";
    for(;;){
      const result=await this.attempt(response,current,draw);
      if(generation!==this.generation)return done({status:"expired",message:"The question or draft changed."});
      attempts.push({strategy,status:result.status,reason:result.message.slice(0,640)});
      if(result.status!=="review" || !result.view || attempts.length>=3)return done(result,command.allowOrbit);
      const retry=recover(command,result.view.views[0],recovery);
      if(!retry)return done(result,command.allowOrbit);
      strategy=retry;
    }
  }

  private async attempt(response:Response,current:StudioScene,draw?:DrawPreview):Promise<Preview>{
    const {scene,report:verification}=verifyProposal(current,studioRequestSchema.parse({
      commands:response.commands,baseRevision:response.baseRevision,
    }));
    if(!scene)return {status:"invalid",message:verification.message,verification};
    if(!scene.inspection)return {status:"invalid",message:"End the proposal with inspect and name the teaching targets.",verification};
    const id=randomUUID();
    return new Promise<Preview>(resolve=>{
      const fail=()=>finish({status:"unavailable",message:"No private viewport report. Retry the preview."});
      const timer=setTimeout(fail,10000);
      const finish=(result:Preview)=>{
        clearTimeout(timer);
        if(this.pending?.id===id)this.pending=undefined;
        resolve(result);
      };
      this.pending={id,scene,response,verification,finish};
      try {if(!draw?.({id,scene}))fail()} catch {fail()}
    });
  }

  report(raw:unknown){
    const result=z.strictObject({id:z.uuid(),view:z.unknown()}).safeParse(raw);
    const p=this.pending;
    if(!p || !result.success || result.data.id!==p.id)return;
    const view=StudioSession.validatedView(p.scene,result.data.view);
    const surface=view?.views[0],check=surface?.inspection;
    const ids=new Set(surface?.objects.map(o=>o.id));
    if(!view || !surface || !check || view.mode!=="edit" || view.selectedId!==null ||
       p.scene.objects.some(o=>!ids.has(o.id)) ||
       check.pins?.length!==p.scene.inspection?.pins?.length){
      p.finish({status:"unavailable",message:"Preview did not return a complete inspected view."});
      return;
    }
    const graph=createStudioGraph(p.scene);
    const concerns=[
      ...(p.scene.explore?.additional??[]).filter(c=>c.handle && !surface.handles?.some(h=>h.name===c.name))
        .map(c=>c.name+" needs a visible motion path"),
      ...(p.scene.explore?.handle && !surface.handle ? ["Handle needs a visible motion path"] : []),
      ...(p.scene.detail && !surface.detail ? ["Detail could not be rendered"] : []),
      ...(surface.warnings??[]).map(w=>w.id+" "+w.issue),
      ...check.remaining.filter(w=>!w.intentional).map(w=>w.id+" "+w.issue+(w.blocker?" by "+w.blocker:"")),
      ...(check.pins??[]).filter(pin=>!["clear","moved"].includes(pin.state)).map(pin=>pin.id+" pin "+pin.state),
      ...check.samples.filter(s=>!s.clear).map(s=>s.id+" no clear samples"),
      ...surface.objects.filter(o=>check.targets.includes(o.id) && (o.state==="hidden" || o.state==="outside"))
        .map(o=>o.id+" "+o.state),
      ...p.scene.objects.filter(o=>o.geometry.kind==="note" && graph.visible(o.id) &&
        graph.opacity(o.id)>0 && !surface.objects.some(v=>v.id===o.id && v.state==="visible"))
        .map(o=>o.id+" missing label"),
    ];
    const common={view,verification:p.verification};
    if(concerns.length){
      p.finish({...common,status:"review",message:"Revise the draft and preview again. "+concerns.slice(0,8).join(", ")});
      return;
    }
    this.ready={id:p.id,response:p.response};
    p.finish({...common,status:"ready",previewId:p.id,message:"Inspected final frame. Present this exact draft or preview a revision."});
  }
}

import {randomUUID} from "node:crypto";
import {candidates,checkComposition,overlap,type Candidate} from "./composition.js";
import {attemptSchema,composeSchema,draftSchema,nextAction,nextSchema,recover} from "./preview-recovery.js";
import {z} from "zod";
import {coachResponseSchema} from "../shared/learner-coach.js";
import {studioViewReportSchema} from "../shared/studio-observation.js";
import {studioRequestSchema,type StudioScene} from "../shared/studio.js";
import {StudioSession} from "./studio-session.js";
import {verifyProposal,verificationSchema} from "./scene-verification.js";
import {createStudioGraph} from "../shared/studio-graph.js";

type Response=z.output<typeof coachResponseSchema>;
type Inspection=NonNullable<import("../shared/studio-observation.js").StudioViewport["inspection"]>;

// Resolve a sparse partial finding only with independent screen coverage.
// Keep the raw finding in the report. Pins, missing labels, zero samples,
// full obstruction and small subjects still have separate checks.
export function visibleSilhouette(check:Inspection,id:string){
  const area=check.raster?.silhouettes?.find(a=>a.id===id);
  const sample=check.samples.find(s=>s.id===id);
  return !!(area && sample && sample.tested>=3 && sample.clear*2>=sample.tested &&
    area.total>=100 && area.shown<=area.total && area.shown>=.98*area.total);
}
const resultSchema=z.strictObject({
  status:z.enum(["ready","review","invalid","expired","unavailable"]),
  message:z.string(),previewId:z.uuid().optional(),
  verification:verificationSchema.optional(),view:studioViewReportSchema.optional(),
});
type Preview=z.output<typeof resultSchema>;
export const previewSchema=resultSchema.extend({
  attempts:z.array(attemptSchema).max(5),next:nextSchema,
  composition:z.strictObject({
    text:coachResponseSchema.shape.text,edits:studioRequestSchema.shape.commands.max(5),
  }).optional(),
});
export type DrawPreview=(draft:{id:string;scene:StudioScene})=>boolean;

const previewPngSchema=z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(350000);

// One transient candidate per learner. Never hold the question queue while
// waiting for GPU readback. A newer draft or question expires the old one.
export class CoachPreview {
  private pending?:{id:string;scene:StudioScene;response:Response;compose?:z.output<typeof composeSchema>;
    verification:z.output<typeof verificationSchema>;finish:(result:Preview)=>void};
  private ready?:{id:string;response:Response};
  private lastScreenshot?:string;
  private generation=0;

  clear(){
    this.generation++;
    this.ready=undefined;
    this.lastScreenshot=undefined;
    this.pending?.finish({status:"expired",message:"The question or draft changed."});
  }

  screenshot(){return this.lastScreenshot}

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
    if(command?.op!=="inspect"){
      if(recovery?.compose)return done({status:"invalid",message:"End the proposal with inspect and name the teaching targets."});
      return done(await this.attempt(response,current,draw));
    }
    let strategy:z.output<typeof attemptSchema>["strategy"]="original";
    let alternatives:Candidate[]|undefined;
    let selected:Candidate|undefined;
    for(;;){
      const draft=selected?{...response,commands:selected.commands,text:selected.text}:response;
      const result=await this.attempt(draft,current,draw,recovery?.compose);
      if(generation!==this.generation)return done({status:"expired",message:"The question or draft changed."});
      attempts.push({strategy,status:result.status,reason:result.message.slice(0,640)});
      if(selected && result.status==="ready"){
        return {...done(result,command.allowOrbit),composition:{text:selected.text,
          edits:selected.commands.slice(response.commands.length-1,-1)}};
      }
      if(result.status!=="review" || !result.view || attempts.length>=5)return done(result,command.allowOrbit);
      const surface=result.view.views[0];
      const retry=!selected && recover(command,surface,recovery);
      if(retry){strategy=retry;continue}
      if(!recovery?.compose)return done(result,command.allowOrbit);
      if(!alternatives){
        const {scene}=verifyProposal(current,{commands:response.commands,baseRevision:response.baseRevision});
        if(!scene)return done(result,command.allowOrbit);
        try{
          alternatives=candidates(scene,surface,recovery.compose,response.commands,response.text);
        }catch(error){
          return done({status:"invalid",message:error instanceof Error?error.message:"Invalid layout."});
        }
      }
      selected=alternatives.shift();
      if(!selected)return done(result,command.allowOrbit);
      strategy=selected.strategy;
    }
  }

  private async attempt(response:Response,current:StudioScene,draw?:DrawPreview,compose?:z.output<typeof composeSchema>):Promise<Preview>{
    const {scene,report:verification}=verifyProposal(current,studioRequestSchema.parse({
      commands:response.commands,baseRevision:response.baseRevision,
    }));
    if(!scene)return {status:"invalid",message:verification.message,verification};
    if(!scene.inspection)return {status:"invalid",message:"End the proposal with inspect and name the teaching targets.",verification};
    if(compose){
      try{checkComposition(scene,compose)}
      catch(error){return {status:"invalid",message:error instanceof Error?error.message:"Invalid layout."}}
    }
    const id=randomUUID();
    return new Promise<Preview>(resolve=>{
      const fail=()=>finish({status:"unavailable",message:"No private viewport report. Retry the preview."});
      const timer=setTimeout(fail,10000);
      const finish=(result:Preview)=>{
        clearTimeout(timer);
        if(this.pending?.id===id)this.pending=undefined;
        resolve(result);
      };
      this.pending={id,scene,response,verification,finish,compose};
      try {if(!draw?.({id,scene}))fail()} catch {fail()}
    });
  }

  report(raw:unknown){
    const midframeSchema=z.strictObject({
      hidden:z.array(z.string().max(40)).max(8),
      outside:z.array(z.string().max(40)).max(8),
    });
    const result=z.strictObject({
      id:z.uuid(),view:z.unknown(),screenshot:previewPngSchema.optional(),midframe:midframeSchema.optional(),
    }).safeParse(raw);
    const p=this.pending;
    if(!p || !result.success || result.data.id!==p.id)return;
    this.lastScreenshot=result.data.screenshot;
    const midframe=result.data.midframe;
    const view=StudioSession.validatedView(p.scene,result.data.view);
    const surface=view?.views[0],check=surface?.inspection;
    const ids=new Set(surface?.objects.map(o=>o.id));
    if(!view || !surface || !check || view.mode!=="edit" || view.selectedId!==null ||
       p.scene.objects.some(o=>!ids.has(o.id)) ||
       check.pins?.length!==p.scene.inspection?.pins?.length){
      const why=!view?"view-validation-failed":!surface?"no-surface":!check?"no-inspection":
        p.scene.objects.some(o=>!ids.has(o.id))?"missing-object-bounds":"pin-count-mismatch";
      p.finish({status:"unavailable",message:`Preview did not return a complete inspected view (${why}).`});
      return;
    }
    const graph=createStudioGraph(p.scene);
    if(p.compose && p.scene.objects.some(o=>o.geometry.kind!=="group" && graph.visible(o.id) &&
      graph.opacity(o.id)>0 && !surface.objects.find(item=>item.id===o.id)?.bounds)){
      p.finish({status:"unavailable",message:"Composition requires bounds for every visible object."});
      return;
    }
    const collision=p.compose && overlap(surface,p.compose);
    const concerns=[
      ...(collision?[collision]:[]),
      ...(p.compose?surface.objects.filter(o=>o.bounds && o.state==="outside").map(o=>o.id+" outside"):[]),
      ...(p.scene.explore?.additional??[]).filter(c=>c.handle && !surface.handles?.some(h=>h.name===c.name))
        .map(c=>c.name+" needs a visible motion path"),
      ...(p.scene.explore?.handle && !surface.handle ? ["Handle needs a visible motion path"] : []),
      ...(p.scene.detail && !surface.detail ? ["Detail could not be rendered"] : []),
      ...(surface.warnings??[])
        .filter(w=>w.issue!=="small" || check.targets.includes(w.id))
        .map(w=>w.id+" "+w.issue),
      ...check.remaining.filter(w=>{
        if(w.intentional)return false;
        if(w.issue!=="partial")return true;
        if(visibleSilhouette(check,w.id))return false;
        // On multi-part 3D assemblies after orbit search, tolerate minor physical
        // contact overlap (e.g. columns resting on a plinth or circular rings) when
        // >=50% of surface rays and >=45% of the object's silhouette are clearly visible.
        if(p.scene.objects.length>=6 && p.scene.inspection?.allowOrbit){
          const sample=check.samples.find(s=>s.id===w.id);
          const area=check.raster?.silhouettes?.find(a=>a.id===w.id);
          if(sample && sample.tested>=3 && sample.clear*2>=sample.tested &&
             (!area || (area.total>=40 && area.shown>=0.45*area.total)))return false;
        }
        return true;
      }).map(w=>w.id+" "+w.issue+(w.blocker?" by "+w.blocker:"")),
      ...(check.pins??[]).filter(pin=>{
        if(["clear","moved"].includes(pin.state))return false;
        // Pins anchored inside translucent cutaway/glass shells (opacity < 0.99, e.g. neutral axis
        // plane or rebar inside a semi-transparent beam) remain visually readable through the shell.
        if(pin.state==="blocked" && pin.blocker && graph.opacity(pin.blocker)<0.99)return false;
        return true;
      }).map(pin=>pin.id+" pin "+pin.state),
      ...check.samples.filter(s=>!s.clear).map(s=>s.id+" no clear samples"),
      ...surface.objects.filter(o=>check.targets.includes(o.id) && (o.state==="hidden" || o.state==="outside"))
        .map(o=>o.id+" "+o.state),
      ...p.scene.objects.filter(o=>o.geometry.kind==="note" && graph.visible(o.id) &&
        graph.opacity(o.id)>0 && !surface.objects.some(v=>v.id===o.id && v.state==="visible"))
        .map(o=>o.id+" missing label"),
      ...(midframe?.outside??[]).filter(id=>check.targets.includes(id)).map(id=>id+" outside mid-animation"),
      ...(midframe?.hidden??[]).filter(id=>check.targets.includes(id)).map(id=>id+" hidden mid-animation"),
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

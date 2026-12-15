import {z} from "zod";
import {applyStudioCommands} from "../shared/studio-engine.js";
import {CheckFailure} from "../shared/engineering-checks.js";
import {verifyLesson} from "../shared/teaching-context.js";
import {compatibleModels} from "../shared/parameters.js";
import {sampleStudioTimeline} from "../shared/studio-timeline.js";
import {detectCollisions} from "./scene-measure.js";
import {studioRequestSchema,type StudioScene,type StudioCue} from "../shared/studio.js";

export const verificationSchema=z.strictObject({
  ok:z.boolean(),revision:z.number().int(),samples:z.number().int(),checks:z.array(z.string()),
  message:z.string(),check:z.string().optional(),cue:z.string().optional(),fraction:z.number().optional(),
});

export function verifyProposal(current:StudioScene,request:z.output<typeof studioRequestSchema>){
  const report:z.infer<typeof verificationSchema>={ok:false,revision:current.revision,samples:0,checks:[],message:""};
  let cue:string|undefined,fraction:number|undefined;
  try{
    if(request.baseRevision!==current.revision)throw new Error("Stale scene revision. Inspect again.");
    const scene=applyStudioCommands(structuredClone(current),request);
    report.checks=scene.model?.checks?.map(c=>c.name)??[];
    const captures=new Set<string>();
    let edited=false;
    for(const command of request.commands){
      if(command.op==="clear")captures.clear();
      if(command.op==="cue_remove"||command.op==="cue_capture"){
        edited=true;
        captures.delete(command.id);
        if(command.op==="cue_capture")captures.add(command.id);
      }
    }
    // The learner plays newly captured cues in response order. Studio uses saved order.
    const tested=new Set<string>();
    function verifyPair(a:StudioCue,b:StudioCue){
      const key=JSON.stringify([a.id,b.id]);
      if(tested.has(key))return;
      tested.add(key);
      cue=b.id;
      fraction=undefined;
      if(b.inputTracks && (!a.state.model||!b.state.model||!compatibleModels(a.state.model,b.state.model)))
        throw new Error("Input tracks need matching models in playback order.");
      if(scene.lesson){
        verifyLesson(scene.lesson,a.state,scene);
        verifyLesson(scene.lesson,b.state,scene);
      }
      const times=new Set([0,.1,.2,.3,.4,.5,.6,.7,.8,.9,1]);
      for(const track of b.inputTracks??[])for(const k of track.keys)times.add(k.at);
      const boundaries=[...times].sort((x,y)=>x-y);
      for(let i=1;i<boundaries.length;i++)times.add((boundaries[i]+boundaries[i-1])/2);
      const clip={...scene,timeline:[a,b]};
      // Pairs already touching (within 2 cm) at start or end cue are intentional joints/supports.
      const initialCollisions=new Set(
        detectCollisions({...scene,...a.state},-0.02).map(c=>c.a<c.b?`${c.a}|${c.b}`:`${c.b}|${c.a}`)
      );
      const endCollisions=new Set(
        detectCollisions({...scene,...b.state},-0.02).map(c=>c.a<c.b?`${c.a}|${c.b}`:`${c.b}|${c.a}`)
      );
      for(const t of [...times].sort((x,y)=>x-y)){
        if(t===0||t===1)continue;
        fraction=t;
        const sample=sampleStudioTimeline(clip,t*b.durationMs,true);
        for(const obj of sample.objects){
          if([...obj.position,...obj.rotation].some(v=>!Number.isFinite(v)))
            throw new Error("Non-finite transform during animation on "+obj.id);
        }
        const midCollisions=detectCollisions({...scene,...sample},0.08);
        for(const hit of midCollisions){
          const pairKey=hit.a<hit.b?`${hit.a}|${hit.b}`:`${hit.b}|${hit.a}`;
          if(!initialCollisions.has(pairKey) && !endCollisions.has(pairKey)){
            throw new Error(`Animated collision between ${hit.a} and ${hit.b} (${hit.penetrationM} m overlap)`);
          }
        }
        if(scene.lesson)verifyLesson(scene.lesson,sample,scene);
        report.samples++;
      }
    }
    if(edited && scene.timeline){
      const timeline=scene.timeline;
      const playback=[...captures].map(id=>timeline.find(c=>c.id===id)!);
      for(let i=1;i<timeline.length;i++){
        const a=timeline[i-1],b=timeline[i];
        // Unchanged saved intervals were already checked when captured.
        if(!captures.has(a.id) && !captures.has(b.id) &&
          current.timeline?.some((c,j)=>c.id===b.id && current.timeline?.[j-1]?.id===a.id))continue;
        verifyPair(a,b);
      }
      for(let i=1;i<playback.length;i++)verifyPair(playback[i-1],playback[i]);
    }
    report.ok=true;
    report.message="Proposal valid. Only declared checks and sampled motion were tested.";
    return {report,scene};
  }catch(error){
    if(error instanceof CheckFailure)report.check=error.check;
    if(cue)report.cue=cue;
    if(fraction!==undefined)report.fraction=fraction;
    const message=error instanceof Error?error.message:"Invalid proposal";
    report.message=((cue?"Cue "+cue+(fraction!==undefined?" at "+fraction:"")+": ":"")+message).slice(0,480);
    return {report};
  }
}

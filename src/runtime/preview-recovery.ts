import {z} from "zod";
import {studioIdSchema} from "../shared/studio.js";
import {coachResponseSchema} from "../shared/learner-coach.js";
import type {StudioViewport} from "../shared/studio-observation.js";

export const composeSchema=z.strictObject({
  plots:z.array(studioIdSchema).max(4).refine(ids=>new Set(ids).size===ids.length),
  caption:coachResponseSchema.shape.text.optional(),
});
export const draftSchema=coachResponseSchema.extend({
  recovery:z.strictObject({compose:composeSchema.optional(),fit:z.boolean().optional(),orbit:z.boolean().optional()}).optional(),
});
export const attemptSchema=z.strictObject({
  strategy:z.enum(["original","fit","orbit","stack","beside","frame"]),
  status:z.enum(["ready","review","invalid","expired","unavailable"]),
  reason:z.string().max(640),
});
export const nextSchema=z.strictObject({
  tool:z.enum(["coach_read","scene_inspect","scene_verify","coach_preview","coach_present"]),
  action:z.string(),
});
type Draft=z.output<typeof draftSchema>;
type Inspection=Extract<Draft["commands"][number],{op:"inspect"}>;
type Strategy=z.output<typeof attemptSchema>["strategy"];

// Each enabled strategy may change only the last inspection command, once.
// A false inspection flag locks that choice even if a retry was authorized.
export function recover(inspection:Inspection,view:StudioViewport,policy:Draft["recovery"]):Strategy|undefined{
  if(!view.inspection || !policy)return;
  const concerns=view.inspection.remaining.filter(i=>!i.intentional);
  if(concerns.some(i=>i.issue==="hidden"))return;
  const pinBlocked=Boolean(view.inspection.pins?.some(p=>p.state==="blocked"));
  const pinOutside=Boolean(view.inspection.pins?.some(p=>p.state==="outside"));
  const zeroClear=view.inspection.samples.some(s=>!s.clear);
  const warnFraming=Boolean(view.warnings?.some(w=>["clipped","outside","label-clipped","label-overlap"].includes(w.issue)));
  const outsideObj=view.objects.some(o=>o.state==="outside");
  const blocked=concerns.some(i=>i.issue==="blocked"||i.issue==="partial") || pinBlocked || zeroClear;
  const framing=concerns.filter(i=>["small","clipped","outside"].includes(i.issue));
  if(policy.fit && inspection.diagram===undefined &&
    (framing.length || concerns.some(i=>i.issue==="partial") || pinOutside || warnFraming || outsideObj)){
    inspection.diagram=true;
    return "fit";
  }
  if(blocked && policy.orbit && inspection.allowOrbit===undefined){
    inspection.allowOrbit=true;
    return "orbit";
  }
}

export function nextAction(status:z.output<typeof attemptSchema>["status"],view?:StudioViewport,
  verificationFailed=false,orbit?:boolean):z.output<typeof nextSchema>{
  if(status==="ready")return {tool:"coach_present",action:"Present this reviewed draft once using previewId."};
  if(status==="expired")return {tool:"coach_read",action:"Refresh the pending question and inspect its current revision."};
  if(status==="unavailable")return {tool:"scene_inspect",action:"Check the current revision and restore the learner viewport before retrying."};
  if(verificationFailed)return {tool:"scene_verify",action:"Correct the reported command or constraint and dry-run the complete batch before previewing."};
  const retry=(action:string)=>({tool:"coach_preview" as const,action});
  if(!view?.inspection)return retry("Include the response text, visual commands and a final inspect naming the teaching targets.");
  const check=view.inspection;
  const findings=[...check.remaining.filter(i=>!i.intentional),...view.warnings??[]];
  const hidden=findings.find(i=>i.issue==="hidden");
  if(hidden)return retry("Check visibility, isolation and parent groups for "+hidden.id+".");
  const obstruction=findings.find(i=>i.issue==="blocked"||i.issue==="partial");
  if(obstruction){
    const cause=obstruction.blocker?" behind "+obstruction.blocker:"";
    const guide=orbit===false?"Keep the requested direction.":orbit?
      "Orbit could not clear the obstruction.":"Allow orbit only if direction is flexible.";
    return retry("Expose "+obstruction.id+cause+". "+guide+" Consider a section or separate detail view.");
  }
  const pin=check.pins?.find(p=>p.state!=="moved"&&p.state!=="clear");
  if(pin)return retry("Inspect the anchor for "+pin.id+". Preserve exact points. Permit surface relocation only for a whole-object label.");
  const label=findings.find(i=>i.issue.startsWith("label-"));
  if(label)return retry("Shorten or reposition "+label.id+" and recheck its label bounds.");
  const framing=findings.find(i=>["small","clipped","outside"].includes(i.issue));
  if(framing)return retry("Include "+framing.id+" among the inspection targets and adjust the framing or provide a detail view.");
  return retry("Check visible notes and sampled target surfaces. Revise the complete draft before retrying.");
}

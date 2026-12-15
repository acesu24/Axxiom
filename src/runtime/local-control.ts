import {adjustmentRequest} from "../shared/learner-coach.js";
import {explorationControls,studioRequestSchema,type StudioScene,type Vec3} from "../shared/studio.js";
import {evaluateModel} from "../shared/parameters.js";
import {verifyProposal} from "./scene-verification.js";

function resolveControl(scene:StudioScene,subject:string){
  const controls=explorationControls(scene).filter(c=>[c.name,c.label,c.label.replace(/\s*\([^()]*\)$/,"")]
    .some(alias=>alias.toLowerCase()===subject.toLowerCase()));
  if(controls.length!==1)return;
  const control=controls[0];
  const input=scene.model?.inputs.find(i=>i.name===control.name);
  if(!input || input.min===undefined || input.max===undefined)return;
  return {control,input};
}

function applyControlValue(scene:StudioScene,name:string,step:number,min:number,max:number,unit:string,value:number){
  if(!Number.isFinite(value))return;
  const index=(value-min)/step;
  if(value<min-1e-9 || value>max+1e-9 || Math.abs(index-Math.round(index))>1e-6)
    return {error:"Choose "+name+" from "+min+" to "+max+" "+unit+" in steps of "+step+"."};
  const snapped=Number((min+Math.round(index)*step).toPrecision(12));
  const clamped=Math.min(max,Math.max(min,snapped));
  const request=adjustmentRequest(scene,{baseRevision:scene.revision,name,value:clamped});
  const verified=verifyProposal(scene,request);
  if(!verified.scene?.model)return {error:verified.report.message.slice(0,240)};
  const before=evaluateModel(scene.model!);
  const changes=evaluateModel(verified.scene.model).quantities.filter(q=>q.name!==name && q.value!==before.get(q.name));
  const results=changes.slice(-3).map(q=>(q.name+" = "+Number(q.value.toPrecision(5))+" "+q.unit).trim());
  return {request,text:[(name+" = "+clamped+" "+unit).trim(),...results].join(" · ").slice(0,320)};
}

function localCamera(scene:StudioScene,text:string){
  if(!scene.objects.length || !scene.inspection)return;
  const {eye,target}=scene.camera;
  const dx=eye[0]-target[0],dy=eye[1]-target[1],dz=eye[2]-target[2];
  const dist=Math.max(0.5,Math.hypot(dx,dy,dz));
  let nextEye:Vec3|undefined;
  let caption="";
  if(/^(?:please\s+)?(?:zoom\s+in|move\s+closer|closer)\.?$/i.test(text)){
    const scale=Math.max(0.4,dist*0.65)/dist;
    nextEye=[target[0]+dx*scale,target[1]+dy*scale,target[2]+dz*scale];
    caption="Moved the camera closer to the diagram.";
  }else if(/^(?:please\s+)?(?:zoom\s+out|move\s+back|step\s+back|further)\.?$/i.test(text)){
    const scale=Math.min(400,dist*1.5)/dist;
    nextEye=[target[0]+dx*scale,target[1]+dy*scale,target[2]+dz*scale];
    caption="Stepped the camera back to show more of the scene.";
  }else{
    const preset=/^(?:please\s+)?(?:show\s+|switch\s+to\s+)?(front|top|plan|side|right|isometric|iso|3d)\s+view\.?$/i.exec(text);
    if(!preset)return;
    const key=preset[1].toLowerCase();
    const dir:Vec3=key==="front"?[0,0,1]
      :(key==="top"||key==="plan")?[0,1,0.001]
      :(key==="side"||key==="right")?[1,0,0]
      :[0.95,0.66,1];
    const norm=Math.hypot(...dir);
    nextEye=[target[0]+dir[0]/norm*dist,target[1]+dir[1]/norm*dist,target[2]+dir[2]/norm*dist];
    caption="Switched to the "+(key==="plan"?"top":key==="iso"||key==="3d"?"isometric":key)+" view.";
  }
  const request=studioRequestSchema.parse({
    baseRevision:scene.revision,
    commands:[
      {op:"camera",camera:{eye:nextEye,target}},
      {op:"inspect",...scene.inspection},
    ],
  });
  const verified=verifyProposal(scene,request);
  if(!verified.scene)return {error:verified.report.message.slice(0,240)};
  return {request,text:caption};
}

// Only route a complete, unambiguous assignment or camera view locally. Do not
// interpret a question that also asks for explanation, new units or another edit.
export function localControl(scene:StudioScene,question:string){
  const trimmed=question.trim();
  const camera=localCamera(scene,trimmed);
  if(camera)return camera;
  if(!scene.model || !scene.inspection || !scene.explore)return;

  const setMatch=/^(?:please\s+)?(?:set|change|adjust)\s+(.+?)\s+to\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*([^\s.]*)\.?$/i.exec(trimmed);
  if(setMatch){
    const [,subject,raw,unit]=setMatch;
    const resolved=resolveControl(scene,subject);
    if(!resolved || (unit && resolved.input.unit!==unit))return;
    return applyControlValue(scene,resolved.input.name,resolved.control.step,resolved.input.min!,resolved.input.max!,resolved.input.unit,Number(raw));
  }

  const limitMatch=/^(?:please\s+)?(?:set|change|adjust)\s+(.+?)\s+to\s+(?:its\s+|the\s+)?(min|minimum|max|maximum)\.?$/i.exec(trimmed);
  if(limitMatch){
    const [,subject,bound]=limitMatch;
    const resolved=resolveControl(scene,subject);
    if(!resolved)return;
    const value=/^min/i.test(bound)?resolved.input.min!:resolved.input.max!;
    return applyControlValue(scene,resolved.input.name,resolved.control.step,resolved.input.min!,resolved.input.max!,resolved.input.unit,value);
  }

  const deltaMatch=/^(?:please\s+)?(increase|raise|decrease|lower|reduce)\s+(.+?)\s+by\s+(\d+(?:\.\d+)?|\.\d+)\s*([^\s.]*)\.?$/i.exec(trimmed);
  if(deltaMatch){
    const [,verb,subject,raw,unit]=deltaMatch;
    const resolved=resolveControl(scene,subject);
    if(!resolved || (unit && resolved.input.unit!==unit))return;
    const sign=/^(?:increase|raise)$/i.test(verb)?1:-1;
    const value=resolved.input.value+sign*Number(raw);
    return applyControlValue(scene,resolved.input.name,resolved.control.step,resolved.input.min!,resolved.input.max!,resolved.input.unit,value);
  }

  const scaleMatch=/^(?:please\s+)?(double|halve)\s+(.+?)\.?$/i.exec(trimmed);
  if(scaleMatch){
    const [,verb,subject]=scaleMatch;
    const resolved=resolveControl(scene,subject);
    if(!resolved)return;
    const value=verb.toLowerCase()==="double"?resolved.input.value*2:resolved.input.value/2;
    return applyControlValue(scene,resolved.input.name,resolved.control.step,resolved.input.min!,resolved.input.max!,resolved.input.unit,value);
  }
}

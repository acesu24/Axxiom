import {resolveModel} from "./parameters.js";
import {createStudioGraph,hasAnchoredPosition} from "./studio-graph.js";
import type {StudioControl,StudioHandle,StudioScene,StudioStage,Vec3} from "./studio.js";

export function handlePoint(stage:StudioStage,handle:StudioHandle):Vec3{
  const object=stage.objects.find(o=>o.id===handle.id);
  const graph=createStudioGraph(stage);
  if(!object || !graph.visible(handle.id) || graph.opacity(handle.id)<=0)
    throw new Error("A drag handle requires a visible target.");
  if("anchor" in handle){
    if(object.geometry.kind!=="note" || !object.geometry.anchor)
      throw new Error("Select an anchored note for this handle.");
    return graph.anchorPoint(object.geometry.anchor);
  }
  if("end" in handle){
    if(object.geometry.kind!=="dimension")throw new Error("Choose a dimension endpoint for this handle.");
    return graph.anchorPoint(object.geometry[handle.end]);
  }
  if(hasAnchoredPosition(object))throw new Error("Choose an object with its own transform for a local handle.");
  return graph.point(handle.id,handle.point);
}

export type Sample={value:number,point:Vec3};
export type ScreenPoint={x:number,y:number};
export type Projected=ScreenPoint & {value:number};

// Sample the model, including parent rotations. These samples guide pointer
// motion only. The actual snapped edit still passes full scene validation.
export function handlePath(scene:StudioScene,spec:StudioControl|undefined=scene.explore):Sample[]{
  const model=scene.model;
  const input=model?.inputs.find(i=>i.name===spec?.name);
  if(!model || !spec?.handle || input?.min===undefined || input.max===undefined)return [];
  const {min,max,value}=input;
  const count=Math.round((max-min)/spec.step);
  const indices=new Set([Math.round((value-min)/spec.step)]);
  for(let i=0;i<=24;i++)indices.add(Math.round(count*i/24));
  return Array.from(indices).sort((a,b)=>a-b).map(i=>{
    const v=i===count?max:i===0?min:Number((min+i*spec.step).toPrecision(15));
    const inputs=model.inputs.map(q=>q===input?{...q,value:v}:q);
    const stage=resolveModel({...scene,model:{...model,inputs}},true);
    return {value:v,point:handlePoint(stage,spec.handle!)};
  });
}

export function nearestValue(path:Projected[],cursor:ScreenPoint,previous:number){
  let best=Infinity,value=previous;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y;
    const length=dx*dx+dy*dy;
    if(length<1e-8)continue;
    const t=Math.max(0,Math.min(1,((cursor.x-a.x)*dx+(cursor.y-a.y)*dy)/length));
    const distance=Math.hypot(cursor.x-a.x-t*dx,cursor.y-a.y-t*dy);
    const candidate=a.value+t*(b.value-a.value);
    if(distance<best-1e-6 || (Math.abs(distance-best)<1e-6 && Math.abs(candidate-previous)<Math.abs(value-previous))){
      best=distance;
      value=candidate;
    }
  }
  return value;
}

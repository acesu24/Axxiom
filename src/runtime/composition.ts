import {Box3,Matrix4,PerspectiveCamera,Vector3} from "three";
import {z} from "zod";
import {evaluateModel} from "../shared/parameters.js";
import {studioRequestSchema,type StudioScene,type Vec3} from "../shared/studio.js";
import type {StudioViewport} from "../shared/studio-observation.js";
import type {composeSchema} from "./preview-recovery.js";

type Policy=z.output<typeof composeSchema>;
type Commands=z.output<typeof studioRequestSchema>["commands"];
type Strategy="stack"|"beside"|"frame";
export type Candidate={strategy:Strategy,commands:Commands,text:string,distance:number};
const center=(box:Box3)=>box.getCenter(new Vector3());
const size=(box:Box3)=>box.getSize(new Vector3());
const worldBox=([min,max]:[Vec3,Vec3])=>new Box3(new Vector3(...min),new Vector3(...max));

// Only explicitly designated presentation plots are movable. A referenced
// position can encode a measurement even if it looks like empty chart space.
export function checkComposition(scene:StudioScene,policy:Policy){
  for(const id of policy.plots){
    const plot=scene.objects.find(o=>o.id===id);
    if(plot?.geometry.kind!=="plot" || plot.parentId || !scene.inspection?.targets.includes(id))
      throw new Error("Compose requires inspected, ungrouped plots. Check "+id+".");
    if(scene.model?.bindings.some(b=>b.id===id && b.path.startsWith("position")) ||
      scene.objects.some(({geometry:g})=>g.kind==="note"?g.anchor?.id===id:
        g.kind==="dimension" && [g.from,g.to].some(a=>a.kind==="object" && a.id===id)))
      throw new Error("Cannot relocate a position-bound or referenced plot: "+id);
  }
}

// AABB projections are conservative. Recheck a candidate in the actual
// renderer before authorizing presentation, regardless of its predicted fit.
export function overlap(view:StudioViewport,policy:Policy){
  if(!policy.plots.length)return;
  const camera=new PerspectiveCamera(42,view.width/view.height,.01,4200);
  camera.position.fromArray(view.camera.eye);
  camera.lookAt(...view.camera.target);
  camera.zoom=view.inspection?.zoom??1;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const panels=view.objects.flatMap(o=>{
    if(o.state==="hidden" || !o.bounds)return [];
    const box=worldBox(o.bounds).applyMatrix4(camera.matrixWorldInverse);
    if(box.max.z>=0)return [];
    return [{id:o.id,box:box.applyMatrix4(camera.projectionMatrix)}];
  });
  for(const id of policy.plots){
    const a=panels.find(p=>p.id===id);
    if(!a)continue;
    for(const {id:other,box} of panels){
      if(other===id)continue;
      const dx=Math.min(a.box.max.x,box.max.x)-Math.max(a.box.min.x,box.min.x);
      const dy=Math.min(a.box.max.y,box.max.y)-Math.max(a.box.min.y,box.min.y);
      if(dx*view.width>4 && dy*view.height>4)return id+" overlaps "+other;
    }
  }
}

function caption(scene:StudioScene,template:string,strategy:Strategy){
  const quantities=scene.model?evaluateModel(scene.model).quantities:[];
  const text=template.replace(/\{\{(\w+)\}\}/g,(_,key:string)=>{
    if(key==="layout" && strategy!=="frame")return strategy==="stack"?"below":"beside";
    const q=quantities.find(item=>item.name===key);
    if(!q)throw new Error("Unknown caption quantity "+key);
    return (Number(q.value.toPrecision(6))+" "+q.unit).trim();
  });
  if(text.length>320 || /\{\{|\}\}/.test(text))throw new Error("Check the repaired caption length and placeholders.");
  return text;
}

export function candidates(scene:StudioScene,view:StudioViewport,policy:Policy,commands:Commands,text:string):Candidate[]{
  checkComposition(scene,policy);
  const eye=new Vector3(...scene.camera.eye),target=new Vector3(...scene.camera.target);
  const basis=new Matrix4().lookAt(eye,target,new Vector3(0,1,0));
  const inverse=basis.clone().transpose();
  const fixed=new Box3(),panels=new Map<string,Box3>();
  for(const o of view.objects){
    if(o.state==="hidden" || !o.bounds)continue;
    const box=worldBox(o.bounds).applyMatrix4(inverse);
    if(policy.plots.includes(o.id))panels.set(o.id,box);
    else fixed.union(box);
  }
  if(panels.size!==policy.plots.length || (fixed.isEmpty() && !panels.size))return [];
  const strategies:Strategy[]=panels.size?["stack","beside"]:["frame"];
  const aspect=view.width/view.height;
  const tangent=Math.tan(42*Math.PI/360);
  const result:Candidate[]=[];
  for(const strategy of strategies){
    const edits:Commands=[];
    const all=fixed.clone();
    const origin=fixed.isEmpty()?target.clone().applyMatrix4(inverse):center(fixed);
    const width=Math.max(0,...Array.from(panels.values(),b=>size(b).x));
    const height=Array.from(panels.values()).reduce((h,b)=>h+size(b).y,0);
    const gap=Math.max(.02,height*.19,width*.08,size(fixed).y*.09);
    let top=strategy==="stack" && !fixed.isEmpty()?fixed.min.y-gap:
      origin.y+(height+gap*(panels.size-1))/2;
    let left=origin.x-(Array.from(panels.values()).reduce((w,b)=>w+size(b).x,0)+gap*(panels.size-1))/2;
    for(const id of policy.plots){
      const box=panels.get(id)!,extent=size(box);
      const pos=new Vector3(...scene.objects.find(o=>o.id===id)!.position);
      const next=origin.clone();
      if(strategy==="beside" && fixed.isEmpty()){
        next.x=left+extent.x/2;
        left+=extent.x+gap;
      }else{
        if(strategy==="beside")next.x=fixed.max.x+gap+width/2;
        next.y=top-extent.y/2;
        top-=extent.y+gap;
      }
      const delta=next.sub(center(box));
      all.union(box.clone().translate(delta));
      edits.push({op:"transform",id,position:pos.add(delta.applyMatrix4(basis)).toArray()});
    }
    const span=size(all);
    const distance=Math.max(.1,span.z/2+Math.max(span.y,span.x/aspect)/(2*tangent*.80));
    const focus=center(all).applyMatrix4(basis);
    const camera={eye:focus.clone().add(new Vector3(0,0,distance).applyMatrix4(basis)).toArray(),target:focus.toArray()};
    const batch=[...commands.slice(0,-1),...edits,{op:"camera",camera},commands.at(-1)];
    const parsed=studioRequestSchema.safeParse({baseRevision:0,commands:batch});
    if(!parsed.success)continue;
    result.push({strategy,distance,commands:parsed.data.commands,
      text:policy.caption?caption(scene,policy.caption,strategy):text});
  }
  return result.sort((a,b)=>a.distance-b.distance);
}

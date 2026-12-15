import {applyStudioCommands} from "../shared/studio-engine.js";
import {explorationControls,studioRequestSchema,type StudioScene,type StudioObject} from "../shared/studio.js";
import type {z} from "zod";

type Commands=z.output<typeof studioRequestSchema>["commands"];
const close=(a:number,b:number)=>Math.abs(a-b)<1e-6;
const aligned=(o:StudioObject)=>!o.parentId && !o.cut && !o.rotation.some(Boolean);
const number=(v:number)=>"("+v.toFixed(10)+")";

// A box face and an extruded fluid outline sharing a vertical seam describe
// one continuous surface. Scale the free part relative to the fixed lip.
// This is a diagram constraint, not a fluid solver. Never deform rigid bodies.
function joinSurfaces(scene:StudioScene){
  const model=scene.model!;
  const extra:typeof model.bindings=[];
  const fluids=scene.objects.filter(o=>o.finish==="water" && aligned(o) && o.visible);
  const bound=(id:string,path:string)=>model.bindings.find(b=>b.id===id && b.path===path)?.expression;
  for(const profile of fluids){
    const g=profile.geometry;
    if(g.kind!=="profile" || model.bindings.some(b=>b.id===profile.id))continue;
    const seams=[];
    for(const box of fluids){
      if(box.geometry.kind!=="box" || !close(box.position[2],profile.position[2]) ||
        !close(box.geometry.size[2],g.length))continue;
      const height=bound(box.id,"geometry.size.1");
      if(!height || model.bindings.some(b=>b.id===box.id && !["position.1","geometry.size.1"].includes(b.path)))continue;
      const [x,y]=box.position,[w,h]=box.geometry.size;
      const top=y+h/2-profile.position[1];
      const center=bound(box.id,"position.1")??number(y);
      const edge="("+center+")+("+height+")/2-"+number(profile.position[1]);
      for(let i=0;i<g.outline.length;i++){
        const a=g.outline[i],b=g.outline[(i+1)%g.outline.length];
        const side=Math.sign(a[0]+profile.position[0]-x);
        if(!close(a[0],b[0]) || !close(Math.max(a[1],b[1]),top) ||
          !close(a[0]+profile.position[0],x+side*w/2) ||
          g.outline.some(p=>(p[0]-a[0])*side < -1e-6))continue;
        const base=Math.min(a[1],b[1]);
        if(top-base>.005 && base>=top-h-1e-6)seams.push({top,edge,base,box});
      }
    }
    if(seams.length!==1)continue;
    const {top,edge,base,box}=seams[0];
    const stretch=(v:number)=>number(base)+"+("+edge+"-"+number(base)+")*"+number((v-base)/(top-base));
    g.outline.forEach(([,y],i)=>{
      if(y>base)extra.push({id:profile.id,path:"geometry.outline."+i+".1",expression:stretch(y)});
    });
    for(const note of scene.objects){
      const anchor=note.geometry.kind==="note" && note.geometry.anchor;
      const path="geometry.anchor.point.1";
      if(!anchor || bound(note.id,path) || extra.some(b=>b.id===note.id))continue;
      if(anchor.id===profile.id && anchor.point[1]>base)
        extra.push({id:note.id,path,expression:stretch(anchor.point[1])});
      if(anchor.id===box.id && box.geometry.kind==="box" && close(anchor.point[1],box.geometry.size[1]/2))
        extra.push({id:note.id,path,expression:"("+bound(box.id,"geometry.size.1")+")/2"});
    }
  }
  return extra;
}

// Exercise each independent control on its real step grid. Validate through
// the same scene engine used by learner adjustments before allowing publication.
export function prepareInteractive(current:StudioScene,commands:Commands){
  if(!current.explore && !commands.some(c=>c.op==="explore" && c.explore))return commands;
  const apply=(batch:Commands)=>applyStudioCommands(structuredClone(current),{baseRevision:current.revision,commands:batch});
  let scene=apply(commands);
  if(!scene.explore || !scene.model)return commands;
  const declaration=commands.findLast(c=>c.op==="model");
  if(declaration?.model && !commands.some(c=>c.op==="cue_capture")){
    const extra=joinSurfaces(scene);
    if(extra.length){
      const model={...declaration.model,bindings:[...declaration.model.bindings,...extra]};
      commands=studioRequestSchema.parse({baseRevision:current.revision,
        commands:commands.map(c=>c===declaration?{op:"model",model}:c)}).commands;
      scene=apply(commands);
    }
  }
  const bounded:{name:string;unit:string;min:number;max:number}[]=[];
  for(const control of explorationControls(scene)){
    const input=scene.model!.inputs.find(i=>i.name===control.name)!;
    const {min,max}=input;
    if(min===undefined || max===undefined)continue;
    bounded.push({name:input.name,unit:input.unit,min,max});
    const mid=min+Math.round((max-min)/control.step/2)*control.step;
    let responds=false;
    for(const value of new Set([min,Math.min(max,mid),max])){
      if(value===input.value)continue;
      try{
        const sample=applyStudioCommands(structuredClone(scene),{baseRevision:scene.revision,commands:[{op:"set",name:input.name,value}]});
        responds ||= sample.objects.some((object,i)=>object.visible && object.opacity>0 &&
          JSON.stringify(object)!==JSON.stringify(scene.objects[i]));
      }catch(error){
        throw new Error("Control "+input.name+" at "+value+" "+input.unit+" failed: "+
          (error instanceof Error?error.message:"invalid model"));
      }
    }
    if(!responds && !scene.model?.steps?.length && !scene.detail?.quantity)
      throw new Error("Control "+input.name+" has no visible effect at the sampled values. Bind the affected geometry or label.");
  }
  if(bounded.length>=2){
    const count=1<<bounded.length;
    for(let mask=0;mask<count;mask++){
      const corner=bounded.map((item,i)=>({
        name:item.name,unit:item.unit,value:(mask&(1<<i))?item.max:item.min,
      }));
      try{
        applyStudioCommands(structuredClone(scene),{
          baseRevision:scene.revision,
          commands:corner.map(({name,value})=>({op:"set" as const,name,value})),
        });
      }catch(error){
        const label=corner.map(c=>(c.name+"="+c.value+" "+c.unit).trim()).join(", ");
        throw new Error("Control combination failed at "+label+": "+
          (error instanceof Error?error.message:"invalid model"));
      }
    }
  }
  return commands;
}

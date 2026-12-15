import {z} from "zod";
import {draftSchema} from "./preview-recovery.js";
import type {previewSchema} from "./coach-preview.js";
import type {StudioScene} from "../shared/studio.js";

const proposal=draftSchema.omit({turnId:true,baseRevision:true});
const envelope=z.object({commands:z.array(z.unknown()).max(160)}).passthrough();

export const coachToolCallSchema=z.strictObject({
  tool:z.enum(["engine_reflect","section_analyze","beam_analyze","cele_analyze","scene_measure","scene_verify","scene_capabilities","scene_snapshot","scene_read_snapshot"]),
  args:z.record(z.string(),z.unknown()).optional(),
});

const programEnvelopeSchema = z.object({
  program: z.string().min(1).max(24000),
  text: z.string().optional(),
  recovery: draftSchema.shape.recovery,
  flight: proposal.shape.flight,
}).passthrough();

export function parseProgramResponse(response: string) {
  let raw: unknown;
  try {
    raw = JSON.parse(response.trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\x60{3}$/, ""));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || !("program" in raw)) return null;
  const parsed = programEnvelopeSchema.safeParse(raw);
  if (!parsed.success) return null;
  return {
    program: parsed.data.program,
    text: parsed.data.text,
    recovery: parsed.data.recovery,
    flight: parsed.data.flight,
    raw,
  };
}

export function parseToolRequest(response:string){
  let raw:unknown;
  try{raw=JSON.parse(response.trim().replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\x60{3}$/,""))}
  catch{return null}
  if(!raw || typeof raw!=="object" || !("tool" in raw))return null;
  const parsed=coachToolCallSchema.safeParse(raw);
  if(!parsed.success){
    const reason=parsed.error.issues.slice(0,3).map(i=>(i.path.join(".")||"tool")+" "+i.message).join(" · ");
    return {ok:false as const,reason};
  }
  return {ok:true as const,tool:parsed.data.tool,args:parsed.data.args??{}};
}

// Reduce prompt token overhead for large plot/mesh/polyline arrays while keeping
// every object ID, transform, model definition, lesson and control intact.
export function compactSceneForCoach(scene:Omit<StudioScene,"timeline">){
  return {
    ...scene,
    objects:scene.objects.map(object=>{
      const g=object.geometry;
      if(g.kind==="plot" && g.points.length>12){
        const ys=g.points.map(([,y])=>y);
        return {...object,geometry:{...g,points:undefined,
          pointsSummary:{count:g.points.length,first:g.points[0],last:g.points.at(-1),
            yMin:Math.min(...ys),yMax:Math.max(...ys)}}};
      }
      if(g.kind==="mesh" && (g.vertices.length>16 || g.faces.length>24)){
        return {...object,geometry:{kind:g.kind,vertexCount:g.vertices.length,faceCount:g.faces.length}};
      }
      if((g.kind==="polyline" || g.kind==="curve") && g.points.length>16){
        return {...object,geometry:{...g,points:undefined,
          pointsSummary:{count:g.points.length,first:g.points[0],last:g.points.at(-1)}}};
      }
      return object;
    }),
  };
}
const draw=z.strictObject({
  op:z.literal("draw"),id:z.string().min(1).max(40),at:z.array(z.number()).length(3).optional(),
  color:z.string().optional(),finish:z.string().optional(),opacity:z.number().optional(),
  geometry:z.record(z.string(),z.unknown()),tag:z.string().min(1).max(80).optional(),
  pin:z.array(z.number()).length(3).optional(),
});
const explode=z.strictObject({
  op:z.literal("explode"),
  ids:z.array(z.string().min(1).max(40)).min(2).max(16),
  factor:z.number().min(0.1).max(3).default(0.65),
  durationMs:z.number().int().min(400).max(6000).default(1600),
});

// Expand terse construction instructions locally. Keep the original command
// indexes in the repair prompt and pass all expanded output through Studio.
export function expandCommands(raw:unknown){
  const batch=envelope.safeParse(raw);
  if(!batch.success)return raw;
  const commands:unknown[]=[];
  const midpoints=new Set<string>();
  const autoSurfaceTags:string[]=[];
  const positions=new Map<string,[number,number,number]>();
  let cueCount=0;
  for(const command of batch.data.commands){
    const exp=explode.safeParse(command);
    if(exp.success){
      const {ids,factor,durationMs}=exp.data;
      const pts=ids.map(id=>positions.get(id)).filter((p):p is [number,number,number]=>Boolean(p));
      if(pts.length>=2){
        const cx=pts.reduce((s,p)=>s+p[0],0)/pts.length;
        const cy=pts.reduce((s,p)=>s+p[1],0)/pts.length;
        const cz=pts.reduce((s,p)=>s+p[2],0)/pts.length;
        commands.push({op:"cue_capture",id:"assembled",label:"Assembled",durationMs:400});
        for(const id of ids){
          const p=positions.get(id);
          if(!p)continue;
          const dx=p[0]-cx,dy=p[1]-cy,dz=p[2]-cz;
          const len=Math.hypot(dx,dy,dz);
          const next:[number,number,number]=len>1e-4
            ?[Number((p[0]+dx*factor).toFixed(4)),Number((p[1]+dy*factor).toFixed(4)),Number((p[2]+dz*factor).toFixed(4))]
            :[p[0],Number((p[1]+factor).toFixed(4)),p[2]];
          commands.push({op:"transform",id,position:next});
          positions.set(id,next);
        }
        commands.push({op:"cue_capture",id:"exploded",label:"Exploded view",durationMs});
        continue;
      }
    }
    const parsed=draw.safeParse(command);
    if(!parsed.success){
      if(command && typeof command==="object"){
        const rec=command as Record<string,unknown>;
        if(rec.op==="add"){
          const obj=rec.object as {id?:unknown;position?:unknown}|undefined;
          if(obj && typeof obj.id==="string"){
            const pos=Array.isArray(obj.position) && obj.position.length===3 && obj.position.every(n=>typeof n==="number")
              ?obj.position as [number,number,number]:[0,0,0] as [number,number,number];
            positions.set(obj.id,pos);
          }
        }else if(rec.op==="explore"){
          const raw=(rec.explore && typeof rec.explore==="object" && !Array.isArray(rec.explore))
            ?{...(rec.explore as Record<string,unknown>)}
            :(typeof rec.name==="string" ? Object.fromEntries(Object.entries(rec).filter(([k])=>k!=="op")) : undefined);
          if(raw){
            delete raw.min; delete raw.max; delete raw.unit; delete raw.value;
            commands.push({op:"explore",explore:raw});
            continue;
          }
        }else if(rec.op==="cue_capture"){
          const patched={...rec};
          if(typeof patched.id!=="string" || !patched.id.trim())patched.id="stage_"+(cueCount+1);
          if(patched.durationMs===undefined)patched.durationMs=1400;
          if(typeof patched.label!=="string" || !patched.label.trim())patched.label=patched.id;
          if(cueCount===0){
            delete patched.inputTracks;
            delete patched.tracks;
          }else if(Array.isArray(patched.inputTracks)){
            const cleaned=patched.inputTracks.flatMap(t=>{
              if(!t || typeof t!=="object")return [];
              const tr={...(t as Record<string,unknown>)};
              if(typeof tr.easing==="string")tr.easing=[0.42,0.58];
              if(Array.isArray(tr.keys)){
                const interior=tr.keys.filter(k=>k && typeof k==="object" && typeof (k as {at?:unknown}).at==="number"
                  && (k as {at:number}).at>0 && (k as {at:number}).at<1);
                if(!interior.length)return [];
                tr.keys=interior;
              }
              return [tr];
            });
            if(cleaned.length)patched.inputTracks=cleaned;
            else delete patched.inputTracks;
          }
          cueCount++;
          commands.push(patched);
          continue;
        }else if(rec.op==="cut" && rec.cut && typeof rec.cut==="object"){
          const cutObj={...(rec.cut as Record<string,unknown>)};
          if(cutObj.side!==undefined && cutObj.keep===undefined){cutObj.keep=cutObj.side;delete cutObj.side}
          commands.push({...rec,cut:cutObj});
          continue;
        }else if(rec.op==="model"){
          const rawModel=(rec.model && typeof rec.model==="object" && !Array.isArray(rec.model))
            ?{...(rec.model as Record<string,unknown>)}
            :(rec.inputs!==undefined || rec.formulas!==undefined || rec.bindings!==undefined || rec.beam!==undefined)
              ?Object.fromEntries(Object.entries(rec).filter(([k])=>k!=="op"))
              :undefined;
          if(rawModel){
            if(rawModel.inputs && typeof rawModel.inputs==="object" && !Array.isArray(rawModel.inputs)){
              rawModel.inputs=Object.entries(rawModel.inputs as Record<string,unknown>).map(([k,v])=>
                v && typeof v==="object" && !Array.isArray(v)
                  ?{name:k,...(v as Record<string,unknown>)}
                  :{name:k,value:v});
            }
            if(Array.isArray(rawModel.inputs)){
              rawModel.inputs=rawModel.inputs.map(inp=>{
                if(!inp || typeof inp!=="object")return inp;
                const item={...(inp as Record<string,unknown>)};
                if(item.unit===undefined)item.unit="";
                delete item.label;
                delete item.step;
                return item;
              });
            }
            if(Array.isArray(rawModel.formulas)){
              rawModel.formulas=rawModel.formulas.map(f=>{
                if(!f || typeof f!=="object")return f;
                const fr={...(f as Record<string,unknown>)};
                if(fr.expression===undefined && typeof fr.expr==="string"){fr.expression=fr.expr;delete fr.expr}
                if(fr.unit===undefined)fr.unit="";
                delete fr.label; delete fr.description;
                return fr;
              });
            }
            if(Array.isArray(rawModel.bindings)){
              rawModel.bindings=rawModel.bindings.flatMap(b=>{
                if(!b || typeof b!=="object")return [b];
                const br={...(b as Record<string,unknown>)};
                if(br.id===undefined && typeof br.target==="string"){br.id=br.target;delete br.target}
                if(br.expression===undefined && typeof br.expr==="string"){br.expression=br.expr;delete br.expr}
                if(typeof br.path==="string"){
                  let p=br.path.trim();
                  if(/^at(\.|$)/.test(p))p=p.replace(/^at/,"position");
                  else if(/^rot(\.|$)/.test(p))p=p.replace(/^rot/,"rotation");
                  else if(/^(size|vector|text|radius|length|outerRadius|innerRadius|bend|twist|points|stations|anchor)(\.|$)/.test(p))p="geometry."+p;
                  p=p.replace(/^(position|rotation|geometry\.size|geometry\.vector)\.(x|y|z)$/,(_,base,axis)=>
                    `${base}.${axis==="x"?0:axis==="y"?1:2}`);
                  br.path=p;
                }
                if(typeof br.path==="string" && typeof br.expression==="string"){
                  const vec=/^\[\s*([^,\]]+),\s*([^,\]]+),\s*([^,\]]+)\s*\]$/.exec(br.expression.trim());
                  if(vec){
                    return [0,1,2].map(i=>({...br,path:`${br.path}.${i}`,expression:vec[i+1].trim()}));
                  }
                }
                return [br];
              });
            }
            commands.push({op:"model",model:rawModel});
            continue;
          }
        }
      }
      commands.push(command);
      continue;
    }
    const {id,at,color,finish,opacity,geometry,tag,pin}=parsed.data;
    positions.set(id,(at as [number,number,number]|undefined)??[0,0,0]);
    commands.push({op:"add",object:{id,position:at,label:tag??id,color,finish,opacity,geometry}});
    if(!tag)continue;
    if(geometry.kind==="arrow" && !pin)midpoints.add(id);
    const kind=typeof geometry.kind==="string"?geometry.kind:"";
    const isOpaqueSolid=(opacity===undefined || opacity>=0.99)
      && !["arrow","note","dimension","group","polyline","curve","vectorField","plot"].includes(kind)
      && !(kind==="generated" && (geometry as {recipe?:{type?:unknown}}).recipe?.type==="particles");
    if(!pin && isOpaqueSolid)
      autoSurfaceTags.push(id+"_tag");
    const midpoint=geometry.kind==="arrow" && Array.isArray(geometry.vector) ?
      geometry.vector.map(v=>typeof v==="number"?v/2:null):[0,0,0];
    commands.push({op:"add",object:{id:id+"_tag",label:tag,color,geometry:{
      kind:"note",text:tag,anchor:{kind:"object",id,point:pin??midpoint},
    }}});
  }
  let hoistedRecovery:Record<string,unknown>|undefined;
  const arrowIds:string[]=[];
  const plotIds:string[]=[];
  const labelKinds=new Set(["note","dimension"]);
  const nonMeshIds=new Set<string>();
  const meshIds:string[]=[];
  for(const c of commands){
    if(c && typeof c==="object"){
      const op=(c as {op?:unknown}).op;
      if(op==="group" && typeof (c as {id?:unknown}).id==="string"){
        nonMeshIds.add((c as {id:string}).id);
      }else if(op==="add"){
        const obj=(c as {object?:{id?:unknown;geometry?:{kind?:unknown}}}).object;
        if(obj && typeof obj.id==="string"){
          const kind=typeof obj.geometry?.kind==="string"?obj.geometry.kind:"";
          if(kind==="arrow")arrowIds.push(obj.id);
          if(kind==="plot")plotIds.push(obj.id);
          if(labelKinds.has(kind) || kind==="group")nonMeshIds.add(obj.id);
          else if(kind){
            if(kind!=="arrow")meshIds.push(obj.id);
          }
        }
      }
    }
  }
  const arrowSet=new Set(arrowIds);
  if(commands.length){
    const last=commands.at(-1);
    if(last && typeof last==="object" && (last as {op?:unknown}).op==="inspect"){
      const inspect={...(last as Record<string,unknown>)};
      if("recovery" in inspect){
        if(inspect.recovery && typeof inspect.recovery==="object")
          hoistedRecovery=inspect.recovery as Record<string,unknown>;
        delete inspect.recovery;
      }
      if(Array.isArray(inspect.targets)){
        let filtered=inspect.targets.filter(t=>typeof t==="string" && !nonMeshIds.has(t));
        if(meshIds.length && filtered.some(t=>!arrowSet.has(t))){
          filtered=filtered.filter(t=>!arrowSet.has(t));
        }
        if(plotIds.length){
          for(const pid of plotIds){
            if(filtered.length>=8)break;
            if(!filtered.includes(pid))filtered.push(pid);
          }
        }
        if(filtered.length)inspect.targets=filtered;
        else if(meshIds.length)inspect.targets=meshIds.slice(0,4);
      }
      if(inspect.overlayArrows===true){
        if(arrowIds.length)inspect.overlayArrows=arrowIds.slice(0,8);
        else delete inspect.overlayArrows;
      }else if(inspect.overlayArrows===false){
        delete inspect.overlayArrows;
      }else if(inspect.overlayArrows===undefined && arrowIds.length){
        inspect.overlayArrows=arrowIds.slice(0,8);
      }
      if(autoSurfaceTags.length){
        const existing=Array.isArray(inspect.pins)?inspect.pins.slice():[];
        const seen=new Set(existing.map(p=>p && typeof p==="object"?(p as {id?:unknown}).id:undefined));
        const removed=new Set(commands
          .filter(c=>c && typeof c==="object" && (c as {op?:unknown}).op==="remove")
          .map(c=>(c as {id?:unknown}).id));
        for(const tagId of autoSurfaceTags){
          if(existing.length>=8)break;
          if(seen.has(tagId) || removed.has(tagId) || removed.has(tagId.slice(0,-4)))continue;
          existing.push({id:tagId,surface:true});
          seen.add(tagId);
        }
        if(existing.length)inspect.pins=existing;
      }
      commands[commands.length-1]=inspect;
    }
  }
  if(midpoints.size){
    const declaration=z.object({op:z.literal("model"),model:z.object({bindings:z.array(
      z.object({id:z.string(),path:z.string(),expression:z.string()}).passthrough())}).passthrough()}).passthrough();
    for(let i=0;i<commands.length;i++){
      const item=declaration.safeParse(commands[i]);
      if(!item.success)continue;
      const bindings=item.data.model.bindings;
      for(const b of bindings.slice()){
        if(!midpoints.has(b.id) || !/^geometry\.vector\.[012]$/.test(b.path))continue;
        const id=b.id+"_tag",path="geometry.anchor.point."+b.path.at(-1);
        if(!bindings.some(t=>t.id===id && t.path===path))
          bindings.push({id,path,expression:"("+b.expression+")/2"});
      }
      commands[i]=item.data;
    }
  }
  const mergedRecovery=hoistedRecovery
    ?{...hoistedRecovery,...(batch.data.recovery && typeof batch.data.recovery==="object"?batch.data.recovery as Record<string,unknown>:{})}
    :batch.data.recovery;
  let text=batch.data.text;
  if(typeof text==="string" && text.trim().length>320){
    const trimmed=text.trim().slice(0,319);
    const sentenceCut=Math.max(trimmed.lastIndexOf(". "),trimmed.lastIndexOf("! "),trimmed.lastIndexOf("? "));
    const wordCut=trimmed.lastIndexOf(" ");
    text=sentenceCut>200?trimmed.slice(0,sentenceCut+1):(wordCut>200?trimmed.slice(0,wordCut)+"…":trimmed+"…");
  }
  return {...batch.data,text,...(mergedRecovery!==undefined?{recovery:mergedRecovery}:{}),commands};
}
const patch=z.strictObject({
  edits:z.array(z.strictObject({
    index:z.number().int().nonnegative().max(159),
    replace:z.array(z.record(z.string(),z.unknown())).max(32),
  })).min(1).max(16),
  text:proposal.shape.text.optional(),
  recovery:proposal.shape.recovery,
});

// Command indexes always refer to the last private proposal, never public objects.
// Revalidate the entire result, including unchanged commands, before preview.
export function revise(response:string,previous?:unknown){
  let raw:unknown;
  try{raw=JSON.parse(response.trim().replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\x60{3}$/,""))}
  catch{return {ok:false as const,stage:"json",reason:"Return a single valid JSON object."}}
  if(raw && typeof raw==="object" && "edits" in raw){
    const changes=patch.safeParse(raw),base=envelope.safeParse(previous);
    if(!changes.success || !base.success)
      return {ok:false as const,stage:"patch",reason:"Invalid edit format. Return a complete replacement."};
    const {edits,...updates}=changes.data;
    const commands=base.data.commands.slice();
    const seen=new Set<number>();
    for(const {index,replace} of edits.sort((a,b)=>b.index-a.index)){
      if(index>=base.data.commands.length || seen.has(index))
        return {ok:false as const,stage:"patch",reason:"Invalid or duplicated command index "+index};
      seen.add(index);
      commands.splice(index,1,...replace);
    }
    raw={...base.data,...updates,commands};
  }
  const result=proposal.safeParse(expandCommands(raw));
  if(!result.success){
    const reason=result.error.issues.slice(0,4).map(i=>
      (i.path.join(".")||"draft")+" "+i.message).join(" · ").slice(0,600);
    return {ok:false as const,stage:"schema",reason,raw};
  }
  if(result.data.commands.length && result.data.commands.at(-1)?.op!=="inspect")
    return {ok:false as const,stage:"inspection",reason:"Finish with inspect naming the teaching targets.",raw};
  return {ok:true as const,proposal:result.data,raw};
}

export function visualEvidence(preview:z.output<typeof previewSchema>){
  const surface=preview.view?.views[0];
  if(!surface)return {verification:preview.verification};
  return {
    size:[surface.width,surface.height],camera:surface.camera,
    problems:surface.inspection?.remaining,warnings:surface.warnings,
    samples:surface.inspection?.samples,pins:surface.inspection?.pins,raster:surface.inspection?.raster,
    objects:surface.objects.filter(o=>o.state!=="hidden").slice(0,32).map(o=>({
      id:o.id,state:o.state,framing:o.framing,bounds:o.bounds,
    })),
    attempts:preview.attempts,
  };
}

export function revisionPrompt(previous:unknown,reason:string,evidence:unknown,last:boolean,compactWarm=false){
  if(compactWarm){
    const strategy=last
      ?"Rebuild with a simpler, cleaner spatial program (fewer objects, short labels, accurate values)."
      :"Fix only the specific issue reported below and return the corrected JSON {\"text\":\"...\",\"program\":\"...\"} (or commands).";
    return "Private preview rejected the draft. "+strategy+" Feedback: "+JSON.stringify({reason,evidence});
  }
  const draft=JSON.stringify(previous??null);
  const available=draft.length<32000 && envelope.safeParse(previous).success;
  const strategy=last?
    "Choose a simpler visual representation of the same concept. Rebuild the draft with fewer objects and short labels. Preserve correct dimensions, units and physical relationships.":
    "Fix the specific problem. Preserve working geometry. You may change the representation if necessary.";
  return "\nPrivate preview rejected the draft. Nothing was published. "+strategy+
    (available && !last?
      ' Return either a full proposal, a compact {"text":"...","program":"..."} script, or {"edits":[{"index":0,"replace":[...commands]}],"text":"optional revised caption"}. Each edit replaces one command at its original zero-based index. An empty replacement deletes it. The final batch must end with inspect.':
      " Return a complete visual proposal against the unchanged public scene.")+
    " Never evade checks by hiding a teaching target. Measured feedback and previous proposal follow. "+
    JSON.stringify({reason,evidence,previous:available?previous:undefined});
}

import {solveBeam,type BeamResult} from "./engineering-beam.js";
import {validateStudioDrawing} from "./studio-drawing.js";
import { compileExpression } from "./expression.js";
import { studioStageSchema, type StudioCue, type StudioModel, type StudioStage } from "./studio.js";

export function evaluateModel(model: StudioModel) {
  const values = new Map<string,number>();
  const formulas = new Map<string,string>();
  for (const item of [...model.inputs,...model.formulas]) {
    const { name } = item;
    if (name === "pi" || values.has(name) || formulas.has(name)) throw new Error("Reserved or repeated name: " + name);
    if ("value" in item) {
      if (item.value < (item.min ?? -Infinity) || item.value > (item.max ?? Infinity))
        throw new Error(name + " is outside its input limits.");
      values.set(name,item.value);
    } else formulas.set(name,item.expression);
  }
  const pending = new Set<string>();
  function get(name: string): number {
    const value = values.get(name);
    if (value !== undefined) return value;
    if (pending.has(name)) throw new Error("Circular dependency at " + name);
    const expression = formulas.get(name);
    if (!expression) throw new Error("Unknown parameter " + name);
    pending.add(name);
    const result = compileExpression(expression)(get);
    pending.delete(name);
    values.set(name,result);
    return result;
  }
  const declared=[...model.inputs,...model.formulas];
  const results:{name:string,unit:string,value:number}[]=[];
  let beam:BeamResult|undefined;
  if(model.beam){
    const read=(name:string,unit:string)=>{
      if(declared.find(q=>q.name===name)?.unit!==unit)throw new Error("Beam requires "+name+" in "+unit+".");
      return get(name);
    };
    beam=solveBeam({spanM:read(model.beam.span,"m"),loads:model.beam.loads.map(load=>load.kind==="point"?
      {kind:"point",xM:read(load.x,"m"),forceKN:read(load.force,"kN")}:
      {kind:"uniform",fromM:read(load.from,"m"),toM:read(load.to,"m"),loadKNPerM:read(load.intensity,"kN/m")})});
    results.push({name:"beamLeft",unit:"kN",value:beam.reactionsKN.left},
      {name:"beamRight",unit:"kN",value:beam.reactionsKN.right},
      {name:"beamPeak",unit:"kN·m",value:beam.maximumMoment.valueKNm},
      {name:"beamPeakX",unit:"m",value:beam.maximumMoment.xM});
    for(const q of results){
      if(values.has(q.name)||formulas.has(q.name))throw new Error("Reserved beam output "+q.name);
      values.set(q.name,q.value);
    }
  }
  const quantities = declared.map(({name,unit}) => ({name,unit,value:get(name)})).concat(results);
  return { quantities, get, beam };
}

// Work on private copies. Only existing numeric leaves and note text can be bound.
// No paths into prototypes, object IDs, topology or application state.
export function resolveModel(stage: StudioStage, preview = false): StudioStage {
  if (!stage.model) return stage;
  const { get,beam,quantities } = evaluateModel(stage.model);
  const targets = new Map(stage.objects.map(o => [o.id,o]));
  const changed = new Set<string>();
  const written = new Set<string>();
  for (const binding of stage.model.bindings) {
    const {id,path,expression,digits,prefix,suffix} = binding;
    const key = id + "." + path;
    const original = targets.get(id);
    if (!original || written.has(key) || path.startsWith("geometry.faces.")) throw new Error("Invalid or repeated binding " + key);
    written.add(key);
    const target = changed.has(id) ? original : structuredClone(original);
    changed.add(id);
    targets.set(id,target);
    let node: unknown = target;
    const parts = path.split(".");
    for (const part of parts.slice(0,-1)) {
      if (!node || typeof node !== "object" || !Object.hasOwn(node,part)) throw new Error("Missing field " + key);
      node = (node as Record<string,unknown>)[part];
    }
    const field = parts.at(-1)!;
    if (!node || typeof node !== "object" || !Object.hasOwn(node,field) || field === "length" && Array.isArray(node))
      throw new Error("Missing field " + key);
    const record = node as Record<string,unknown>;
    const value = compileExpression(expression)(get);
    if (path === "geometry.text" && target.geometry.kind === "note") {
      record[field] = (prefix ?? "") + value.toFixed(digits ?? 2) + (suffix ?? "");
    } else {
      if (typeof record[field] !== "number" || prefix !== undefined || suffix !== undefined || digits !== undefined)
        throw new Error("Expected numeric field or formatted note at " + key);
      record[field] = value;
    }
  }
  const generated=new Set<string>();
  function plotFor(id:string){
    const object=targets.get(id);
    if(!object || object.geometry.kind!=="plot" || generated.has(id))
      throw new Error("Each analytical diagram requires a distinct plot object: "+id);
    if(stage.model!.bindings.some(b=>b.id===id && b.path.startsWith("geometry.points.")))
      throw new Error("Cannot bind individual points on a generated plot.");
    generated.add(id);
    const plot={...object.geometry,diagram:true};
    targets.set(id,{...object,geometry:plot});
    changed.add(id);
    return plot;
  }
  function ordinate(y:number,axis:{min:number,max:number}){
    // Roundoff at an exact limit (e.g. 6.000000000000001 MPa) must not
    // invalidate an endpoint. Leave real excursions for the plot validator.
    const limit=y<axis.min?axis.min:axis.max;
    return Math.abs(y-limit)<=8*Number.EPSILON*Math.abs(limit)?limit:y;
  }
  if(beam && stage.model.beam){
    const spec=stage.model.beam;
    for(const [id,unit,points] of [[spec.shear,"kN",beam.shearKN],[spec.moment,"kN·m",beam.momentKNm]] as const){
      const plot=plotFor(id);
      if(plot.x.unit!=="m" || plot.y.unit!==unit || plot.x.min!==0 || plot.x.max!==get(spec.span))
        throw new Error(id+" must cover the beam span in m with ordinates in "+unit+".");
      plot.points=points.map(([x,y])=>[x,ordinate(y,plot.y)]);
      plot.allowJumps=id===spec.shear;
      validateStudioDrawing(plot);
    }
  }
  for(const {id,variable,expression,samples} of stage.model.traces??[]){
    if(variable==="pi" || quantities.some(q=>q.name===variable))
      throw new Error("A trace variable cannot shadow a model quantity or pi.");
    const plot=plotFor(id);
    const term=compileExpression(expression);
    const {min,max}=plot.x;
    plot.points=Array.from({length:samples},(_,i):[number,number]=>{
      const x=i===samples-1?max:min+(max-min)*(i/(samples-1));
      return [x,ordinate(term(key=>key===variable?x:get(key)),plot.y)];
    });
    validateStudioDrawing(plot);
  }
  const objects = Array.from(targets.values());
  // Fading unbound objects can temporarily have opacity below the authored minimum.
  if (preview) {
    for (const id of changed) {
      const item = targets.get(id)!;
      studioStageSchema.shape.objects.element.parse(written.has(id+".opacity") ? item : {...item,opacity:1});
    }
    return {...stage,objects};
  }
  return studioStageSchema.parse({objects,camera:stage.camera,model:stage.model,isolatedId:stage.isolatedId});
}

export function compatibleModels(a:StudioModel,b:StudioModel) {
  const signature = (m: StudioModel) => JSON.stringify({...m,inputs:m.inputs.map(({value,...rest}) => rest)});
  return signature(a)===signature(b);
}

type InputTrack = NonNullable<StudioCue["inputTracks"]>[number];
function sampleInput(start:number,end:number,t:number,track?:InputTrack) {
  if (!track) return start+(end-start)*t;
  let left=0, right=1;
  for (const key of track.keys) {
    if (t===key.at) return key.value;
    if (t<key.at) { right=key.at; end=key.value; break; }
    left=key.at;
    start=key.value;
  }
  if (t<=left || start===end) return start;
  if (t>=right) return end;
  let u=(t-left)/(right-left);
  if (track.easing) {
    const [a,b]=track.easing;
    u=3*(1-u)*(1-u)*u*a+3*(1-u)*u*u*b+u*u*u;
  }
  return Math.max(Math.min(start,end),Math.min(Math.max(start,end),start+(end-start)*u));
}

export function interpolateModel(from: StudioStage, to: StudioStage, sample: StudioStage, t: number,
  tracks?:StudioCue["inputTracks"]): StudioStage {
  if (!from.model && !to.model) return sample;
  if (!from.model || !to.model) return from;
  if (!compatibleModels(from.model,to.model)) return from;
  const inputs = from.model.inputs.map((p,i) => ({...p,
    value:sampleInput(p.value,to.model!.inputs[i].value,t,tracks?.find(track=>track.name===p.name))}));
  return resolveModel({...sample,model:{...from.model,inputs}},true);
}

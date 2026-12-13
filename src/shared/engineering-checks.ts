import {evaluateModel} from "./parameters.js";
import {resolveDimension} from "./studio-measurements.js";
import type {StudioGraph} from "./studio-graph.js";
import type {StudioModel,StudioStage} from "./studio.js";

// Coefficient to base units, then powers of length, time, force and angle.
// Keep angles distinct from untyped ratios. Never infer units from label text.
type Unit=[number,number,number,number,number];
const units=new Map<string,Unit>([
  ["",[1,0,0,0,0]],["1",[1,0,0,0,0]],["%",[.01,0,0,0,0]],
  ["m",[1,1,0,0,0]],["cm",[.01,1,0,0,0]],["mm",[.001,1,0,0,0]],
  ["m²",[1,2,0,0,0]],["mm²",[1e-6,2,0,0,0]],["m³",[1,3,0,0,0]],["L",[.001,3,0,0,0]],
  ["s",[1,0,1,0,0]],["min",[60,0,1,0,0]],["m/s",[1,1,-1,0,0]],["m/s²",[1,1,-2,0,0]],
  ["m³/s",[1,3,-1,0,0]],["L/s",[.001,3,-1,0,0]],
  ["kN/m",[1000,-1,0,1,0]],["kN/m³",[1000,-3,0,1,0]],["m⁴",[1,4,0,0,0]],
  ["N",[1,0,0,1,0]],["kN",[1000,0,0,1,0]],["N·m",[1,1,0,1,0]],["kN·m",[1000,1,0,1,0]],
  ["Pa",[1,-2,0,1,0]],["kPa",[1000,-2,0,1,0]],["MPa",[1e6,-2,0,1,0]],["GPa",[1e9,-2,0,1,0]],
  ["rad",[1,0,0,0,1]],["deg",[Math.PI/180,0,0,0,1]],["°",[Math.PI/180,0,0,0,1]],
]);
type Term=NonNullable<StudioModel["checks"]>[number]["right"];
export class CheckFailure extends Error {
  constructor(readonly check:string,reason:string){super("Check "+check+": "+reason)}
}

export function verifyEngineering(stage:StudioStage,graph:StudioGraph) {
  if(!stage.model?.checks)return;
  const quantities=new Map(evaluateModel(stage.model).quantities.map(q=>[q.name,q]));
  const seen=new Set<string>();
  for(const check of stage.model.checks){
    const fail=(message:string):never=>{throw new CheckFailure(check.name,message)};
    if(seen.has(check.name))fail("Duplicate check name");
    seen.add(check.name);
    function measure(term:Term):{value:number;unit:string;dims:Unit}{
      if("product" in term){
        const [a,b]=term.product.map(quantity=>measure({quantity}));
        const [u,l,t,f,r]=a.dims,[v,m,s,g,d]=b.dims;
        return {value:a.value*b.value,unit:a.unit+" × "+b.unit,dims:[u*v,l+m,t+s,f+g,r+d]};
      }
      if("lengthOf" in term){
        const shape=stage.objects.find(o=>o.id===term.lengthOf)?.geometry;
        let value=0;
        if(shape?.kind==="dimension")value=resolveDimension(stage,shape,graph).distanceM;
        else if(shape?.kind==="polyline"){
          for(let i=1;i<shape.points.length;i++){
            const a=shape.points[i],b=shape.points[i-1];
            value+=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
          }
        }else return fail("Expected a dimension or polyline for "+term.lengthOf);
        return measure({value,unit:"m"});
      }
      const q="quantity" in term?quantities.get(term.quantity)??fail("Unknown quantity "+term.quantity):term;
      const dims=units.get(q.unit)??fail("Unsupported unit "+q.unit);
      return {...q,dims};
    }
    const right=measure(check.right);
    let actual=0;
    for(const item of check.left){
      const left=measure(item);
      if(left.dims.some((power,i)=>i>0&&power!==right.dims[i]))
        fail("Incompatible units "+(left.unit||"ratio")+" and "+(right.unit||"ratio"));
      actual+=left.value*left.dims[0]/right.dims[0];
    }
    const delta=actual-right.value,tolerance=check.tolerance??1e-7;
    const relation=check.relation??"eq";
    if(!Number.isFinite(delta) || (relation==="eq"?Math.abs(delta):relation==="gte"?-delta:delta)>tolerance)
      fail("Measured "+actual+" "+right.unit+", expected "+relation+" "+right.value+" "+right.unit+" within "+tolerance);
  }
}

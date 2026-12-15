import {
  BoxGeometry, CylinderGeometry, Euler, ShapeUtils, SphereGeometry, Vector2, Quaternion,
} from "three";
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from "three-bvh-csg";
import { compileExpression } from "./expression.js";
import { validateProfile } from "./studio-profiles.js";
import type { StudioGeometry, Vec3 } from "./studio.js";

export type Generated = Extract<StudioGeometry,{kind:"generated"}>;
type BooleanRecipe = Extract<Generated["recipe"],{type:"boolean"}>;
type Result = { points: Vec3[]; faces: Vec3[]; values?:number[] };

function brush(operand: BooleanRecipe["left"]) {
  const s = operand.shape;
  const geometry = s.type === "box" ? new BoxGeometry(...s.size)
    : s.type === "sphere" ? new SphereGeometry(s.radius,24,16)
    : new CylinderGeometry(s.radius,s.radius,s.length,32).rotateX(Math.PI/2);
  if (operand.rotation) geometry.applyQuaternion(
    new Quaternion().setFromEuler(new Euler(...operand.rotation))
  );
  geometry.translate(...operand.center);
  return new Brush(geometry);
}

function csgOp(op: BooleanRecipe["operation"]) {
  return op === "union" ? ADDITION : op === "difference" ? SUBTRACTION : INTERSECTION;
}

function booleanSurface(r: BooleanRecipe): Result {
  const evaluator = new Evaluator();
  evaluator.attributes = ["position","normal"];
  evaluator.useGroups = false;
  let current = evaluator.evaluate(brush(r.left), brush(r.right), csgOp(r.operation));
  for (const step of r.steps ?? []) {
    current = evaluator.evaluate(current, brush(step.operand), csgOp(step.operation));
  }
  const geom = current.geometry;
  const pos = geom.getAttribute("position");
  const size = Math.min(geom.drawRange.count,geom.index?.count ?? pos.count);
  if (!size || size > 3*8192) throw new Error("Boolean result is empty or too large.");
  const points: Vec3[] = [], faces: Vec3[] = [];
  for (let i=0;i<size;i+=3) {
    const first = points.length;
    for (let k=i;k<i+3;k++) {
      const j = geom.index?.getX(k) ?? k;
      points.push([pos.getX(j),pos.getY(j),pos.getZ(j)]);
    }
    faces.push([first,first+1,first+2]);
  }
  return {points,faces};
}

function deform([x,y,z]: Vec3, twist: number, bend: number): Vec3 {
  const angle = twist*z, c = Math.cos(angle), s = Math.sin(angle);
  const a = x*c-y*s, b = x*s+y*c;
  if (Math.abs(bend)<1e-10) return [a,b,z];
  // Map the neutral Z line to an arc. Half angles avoid cancellation near zero.
  const t = z*bend;
  return [a*Math.cos(t)+2*Math.sin(t/2)**2/bend,b,(1/bend-a)*Math.sin(t)];
}

type Sections = Extract<Generated["recipe"],{type:"loft"}>["sections"];

// Match corners by index when the coach supplies correspondence. For unequal
// rings, split edges at the union of normalized perimeter distances. This
// preserves each original corner, including re-entrant corners.
function alignSections(rows:Sections): Sections {
  const loops = rows.map(row => {
    validateProfile(row.outline);
    const vertices = row.outline.map(p=>new Vector2(...p));
    if (ShapeUtils.isClockWise(vertices)) vertices.push(...vertices.splice(1).reverse());
    return vertices;
  });
  const matched = loops.every(loop => loop.length === loops[0].length);
  const distances = loops.map(loop=>{
    const d = [0];
    loop.forEach((v,i)=>d.push(d[i]+v.distanceTo(loop[(i+1)%loop.length])));
    return d.map(x=>x/d.at(-1)!);
  });
  const union = distances.flat().sort((a,b)=>a-b)
    .filter((t,i,all)=>t<1 && (!i || t-all[i-1]>1e-10));
  if (!matched && union.length>256) throw new Error("Simplify the loft outlines.");
  return loops.map((loop,i)=>{
    const d = distances[i];
    const vertices = matched ? loop : union.map(t=>{
      const k = d.findIndex(x=>x>t)-1;
      return loop[k].clone().lerp(loop[(k+1)%loop.length],(t-d[k])/(d[k+1]-d[k]));
    });
    return {z:rows[i].z,outline:vertices.map(v=>v.toArray())};
  });
}

function build(g: Generated): Result {
  const r = g.recipe;
  if (r.type === "boolean") return booleanSurface(r);
  const points: Vec3[] = [], faces: Vec3[] = [];
  function quad(a:number,b:number,c:number,d:number) {
    faces.push([a,b,c],[a,c,d]);
  }
  if (r.type === "surface" || r.type === "particles") {
    const xyz = r.xyz.map(compileExpression);
    const sample = (u:number,v:number,i:number) => {
      const lookup = (name:string) => {
        if (name==="u") return u;
        if (name==="v") return v;
        if (name==="i") return i;
        const index = ["a","b","c","d"].indexOf(name);
        if (index < 0 || g.args?.[index] === undefined) throw new Error("Missing surface input " + name);
        return g.args[index];
      };
      points.push([xyz[0](lookup),xyz[1](lookup),xyz[2](lookup)]);
    };
    if (r.type === "particles") {
      if (r.drift && r.drift.to-r.drift.from<.005) throw new Error("Particle travel needs an increasing range of at least 5 mm.");
      for(let i=0;i<r.count;i++) sample(i/Math.max(1,r.count-1),(i*.61803398875)%1,i);
    } else {
      const stride = r.columns+1;
      for(let j=0;j<=r.rows;j++) for(let k=0;k<=r.columns;k++) {
        const i = points.length;
        sample(k/r.columns,j/r.rows,i);
        if(j && k) quad(i-stride-1,i-stride,i,i-1);
      }
    }
  } else if (r.type === "loft") {
    const sections = alignSections(r.sections);
    const n = sections[0].outline.length;
    if (n*r.subdivisions*(r.sections.length-1)>4000) throw new Error("Reduce loft subdivisions.");
    for(const [index,row] of sections.entries()) {
      const contour = row.outline.map(p => new Vector2(...p));
      const prev = sections[index-1];
      if (prev && row.z<=prev.z) throw new Error("Loft sections need increasing Z.");
      for(let step=prev ? 1 : r.subdivisions;step<=r.subdivisions;step++) {
        const t = step/r.subdivisions;
        const base = points.length;
        for(const [k,[x,y]] of row.outline.entries()) {
          const [px,py] = prev?.outline[k] ?? [x,y];
          points.push([px+t*(x-px),py+t*(y-py),prev ? prev.z+t*(row.z-prev.z) : row.z]);
          if(prev) {
            const a = base+k, b = base+(k+1)%n;
            quad(a-n,b-n,b,a);
          }
        }
      }
      if (!index || index === r.sections.length-1) {
        const base = points.length-n;
        for (const [a,b,c] of ShapeUtils.triangulateShape(contour,[]))
          faces.push(index ? [base+a,base+b,base+c] : [base+c,base+b,base+a]);
      }
    }
  } else {
    // Local Y is the axis. A closed radius/height region may meet the axis.
    const n = r.segments;
    if (r.solid) validateProfile(r.profile);
    for (const [radius,y] of r.profile) {
      if(radius<0) throw new Error("Revolution radius cannot be negative.");
      for(let i=0;i<n;i++) {
        const angle = 2*Math.PI*i/n;
        points.push([radius*Math.cos(angle),y,radius*Math.sin(angle)]);
      }
    }
    const reverse = r.solid && ShapeUtils.isClockWise(r.profile.map(p => new Vector2(...p)));
    for(let j=0;j<r.profile.length-(r.solid?0:1);j++) {
      const k = (j+1)%r.profile.length;
      for(let i=0;i<n;i++) {
        const h = (i+1)%n;
        const a=j*n+i,b=k*n+i,c=k*n+h,d=j*n+h;
        if(r.profile[k][0]) faces.push(reverse?[c,b,a]:[a,b,c]);
        if(r.profile[j][0]) faces.push(reverse?[d,c,a]:[a,c,d]);
      }
    }
    if(!faces.length) throw new Error("A revolution needs a positive radius.");
  }
  return {points,faces};
}

export function particlePosition(start:number, seconds:number, from:number, to:number, speed:number) {
  const span = to-from;
  const distance = start-from+seconds*speed;
  return from + distance - Math.floor(distance/span)*span;
}

// Keep the working set bounded during replay. Only numeric data is cached.
const recent = new Map<string,Result>();
export function generatedGeometry(g:Generated): Result {
  const key = JSON.stringify(g);
  const hit = recent.get(key);
  if (hit) return hit;
  const result = build(g);
  if(g.twist || g.bend) result.points = result.points.map(p=>deform(p,g.twist??0,g.bend??0));
  if(g.field){
    const {min,max,value,displacement,factor}=g.field;
    if(!(max>min) || !result.faces.length)throw new Error("A field needs a surface and increasing limits.");
    if(factor!==undefined && !displacement)throw new Error("Field magnification requires displacement.");
    const scalar=compileExpression(value);
    const offsets=displacement?.map(compileExpression);
    const values:number[]=[];
    result.points=result.points.map(point=>{
      // All expressions see the same local coordinates before displacement.
      const read=(name:string)=>{
        const axis=["x","y","z"].indexOf(name);
        if(axis>=0)return point[axis];
        const index=["a","b","c","d"].indexOf(name);
        const parameter=g.args?.[index];
        if(parameter===undefined)throw new Error("Missing field parameter "+name);
        return parameter;
      };
      const v=scalar(read);
      const tolerance=8*Number.EPSILON*Math.max(Math.abs(min),Math.abs(max));
      if(v<min-tolerance || v>max+tolerance)throw new Error("Field values exceed the declared scale.");
      values.push(Math.max(min,Math.min(max,v)));
      return offsets?point.map((p,i)=>p+(factor??1)*offsets[i](read)) as Vec3:point;
    });
    result.values=values;
  }
  if(result.points.some(p=>p.some(n=>!Number.isFinite(n) || Math.abs(n)>1000)))
    throw new Error("Generated coordinates must remain within ±1,000 m.");
  if(recent.size>=12) recent.delete(recent.keys().next().value!);
  recent.set(key,result);
  return result;
}

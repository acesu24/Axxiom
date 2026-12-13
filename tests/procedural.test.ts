import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Vector3 } from "three";
import { generatedGeometry, particlePosition, type Generated } from "../src/shared/procedural.js";
import { applyStudioCommands, blankStudio } from "../src/shared/studio-engine.js";
import { solidTriangles } from "../src/shared/studio-solids.js";
import { sampleStudioTimeline } from "../src/shared/studio-timeline.js";
import { studioRequestSchema } from "../src/shared/studio.js";

function volume(recipe: Generated["recipe"]) {
  const {points,faces} = generatedGeometry({kind:"generated",recipe});
  const vertices = points.map(p=>new Vector3(...p));
  return faces.reduce((sum,[a,b,c])=>sum+vertices[a].dot(vertices[b].clone().cross(vertices[c]))/6,0);
}
function near(actual:number, expected:number, tol=1e-6) {
  assert.ok(Math.abs(actual-expected)<tol,actual+" vs "+expected);
}

test("particle travel is in metres and seconds and wraps in both directions",()=>{
  near(particlePosition(.25,.5,0,1,1),.75);
  near(particlePosition(.25,.5,0,1,-1),.75);
  near(particlePosition(-1,2,-2,2,2),-1);
});
test("Boolean operations give the analytic volumes of overlapping boxes",()=>{
  for (const operation of ["union","difference","intersection"] as const) {
    const result = volume({type:"boolean",operation,
      left:{shape:{type:"box",size:[2,2,2]},center:[0,0,0]},
      right:{shape:{type:"box",size:[2,2,2]},center:[1,.5,.25]}});
    const overlap=1*1.5*1.75;
    near(result,operation==="union"?16-overlap:operation==="difference"?8-overlap:overlap);
  }
});
test("closed loft and solid of revolution match prism and annular cylinder volumes",()=>{
  const outline: [number,number][] = [[0,0],[2,0],[2,1],[1,1],[1,2],[0,2]];
  near(volume({type:"loft",sections:[{z:-1,outline},{z:1,outline}],subdivisions:4}),6);
  near(volume({type:"revolve",segments:64,solid:true,profile:[[.5,-1],[1,-1],[1,1],[.5,1]]}),
    1.5*Math.PI,.008);
  near(volume({type:"revolve",segments:64,solid:true,profile:[[0,0],[1,0],[0,3]]}),Math.PI,.006);
});
test("an open generator revolves to a surface with two open boundaries",()=>{
  const {points,faces} = generatedGeometry({kind:"generated",recipe:{
    type:"revolve",solid:false,profile:[[1,0],[2,3]],segments:24,
  }});
  assert.equal(faces.length,48);
  for(const [x,y,z] of points) near(Math.hypot(x,z),y===0?1:2);
  const edges = new Map<string,number>();
  for (const face of faces) for(let j=0;j<3;j++) {
    const key = [face[j],face[(j+1)%3]].sort().join("/");
    edges.set(key,1+(edges.get(key)??0));
  }
  assert.equal([...edges.values()].filter(count=>count===1).length,48);
});
test("a triangle can loft to an oppositely wound square without dropping corners",()=>{
  const shape = generatedGeometry({kind:"generated",recipe:{type:"loft",subdivisions:2,sections:[
    {z:0,outline:[[0,0],[2,0],[1,2]]},{z:2,outline:[[0,0],[0,2],[2,2],[2,0]]},
  ]}});
  for(const [x,y,z] of [[0,0,0],[2,0,0],[1,2,0],[0,0,2],[2,0,2],[2,2,2],[0,2,2]])
    assert.ok(shape.points.some(p=>Math.hypot(x-p[0],y-p[1],z-p[2])<1e-9));
  assert.ok(shape.points.some(p=>p[2]===1));
});
test("parameterized surface and particle field respect axes, deformation and clipping",()=>{
  const recipe:Generated["recipe"]={type:"surface",columns:2,rows:2,xyz:["u","a*v","v"]};
  const g:Generated={kind:"generated",args:[2],recipe};
  assert.deepEqual(generatedGeometry(g).points[4],[.5,1,.5]);
  const twisted = generatedGeometry({...g,twist:Math.PI/2}).points[8];
  near(twisted[0],-2); near(twisted[1],1);
  const bent = generatedGeometry({...g,bend:1}).points[6];
  near(bent[0],1-Math.cos(1)); near(bent[2],Math.sin(1));
  const clip = solidTriangles(g,{axis:"x",offset:.3,keep:"positive"});
  assert.ok(clip.shell.length && clip.shell.every((v,i)=>i%3!==0 || v>=.3-1e-9));
  const field:Generated={kind:"generated",recipe:{type:"particles",count:11,size:.08,xyz:["i","u","0"]}};
  assert.equal(solidTriangles(field,{axis:"x",offset:4.5,keep:"positive"}).shell.length,18);
  assert.throws(()=>generatedGeometry({...g,args:[]}),/input/);
  assert.throws(()=>generatedGeometry({...g,recipe:{...recipe,xyz:["u","1/(v-.5)","v"]}}),/arithmetic/);
});
test("one timeline input drives bending, twist, slice and sampled fields continuously",()=>{
  const commands = JSON.parse(readFileSync("docs/benchmarks/procedural.json","utf8"));
  const scene = applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands}));
  const sample = sampleStudioTimeline(scene,1100);
  const [loft,rev,,surface,particles] = sample.objects;
  assert.ok(loft.geometry.kind==="generated" && surface.geometry.kind==="generated" && particles.geometry.kind==="generated");
  near(loft.geometry.twist!, .75); near(loft.geometry.bend!, .36);
  near(rev.cut!.offset,.325);
  near(surface.geometry.args![0],Math.PI/2); near(particles.geometry.args![0],Math.PI*.675);
  assert.equal(sample.revision,scene.revision);
});

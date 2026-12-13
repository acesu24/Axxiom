import assert from "node:assert/strict";
import test from "node:test";
import { applyStudioCommands, blankStudio, validateStudioScene } from "../src/shared/studio-engine.js";
import { studioRequestSchema, type StudioGeometry } from "../src/shared/studio.js";
import { solidTriangles } from "../src/shared/studio-solids.js";
import { sampleStudioTimeline } from "../src/shared/studio-timeline.js";
import type { Sweep } from "../src/shared/studio-sweep.js";

const sweep = (r: number): Sweep => ({kind:"sweep",stations:[
  {center:[0,0,-2],radius:1,bore:.5},{center:[0,0,2],radius:r,bore:r/2},
]});
const mesh = (height: number): StudioGeometry => ({
  kind:"mesh",vertices:[[0,0,0],[2,0,0],[0,height,0]],faces:[[0,1,2]],
});
function scene(geometry:unknown, end?:unknown) {
  return applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands:[
    {op:"add",object:{id:"subject",label:"Subject",geometry}},
    ...(end ? [
      {op:"cue_capture",id:"a",label:"Start",durationMs:100},
      {op:"geometry",id:"subject",geometry:end},
      {op:"cue_capture",id:"b",label:"End",durationMs:1000},
    ] : []),
  ]}));
}

test("sweep section preserves the bore, axial length and annular area",()=>{
  const area = (axis:"z"|"x") => {
    const {section,shell} = solidTriangles(sweep(1),{axis,offset:0,keep:"negative"});
    const k = axis === "z" ? 2 : 0;
    assert.ok(shell.every((x,i)=>i%3 !== k || x <= 1e-8));
    let total = 0;
    for(let i=0;i<section.length;i+=9){
      const [a,b,c,d,e,f,g,h,j] = section.slice(i,i+9);
      total += Math.abs(k ? (d-a)*(h-b)-(e-b)*(g-a) : (e-b)*(j-c)-(f-c)*(h-b))/2;
    }
    return total;
  };
  assert.ok(Math.abs(area("x")-4)<1e-8);
  assert.ok(Math.abs(area("z")-Math.PI*.75)<.016);
});

test("invalid meshes and inconsistent sweeps fail before scene commit",()=>{
  assert.throws(()=>scene({...mesh(1),faces:[[0,1,9]]}),/index/);
  assert.throws(()=>scene(mesh(0)),/collinear/);
  const shape = sweep(1);
  delete shape.stations[1].bore;
  assert.throws(()=>scene(shape),/bore/);
  shape.stations[1].bore=1;
  assert.throws(()=>scene(shape),/bore/);
  shape.stations[1].bore=.5;
  shape.stations[1].center=[0,0,-2];
  assert.throws(()=>scene(shape),/apart/);
});

test("same-topology sweep and mesh edits interpolate under one persistent ID",()=>{
  for(const [a,b,expected] of [[mesh(1),mesh(3),mesh(2)],[sweep(1),sweep(.5),sweep(.75)]]) {
    const saved = scene(a,b);
    const restored = validateStudioScene(JSON.parse(JSON.stringify(saved)));
    const middle = sampleStudioTimeline(restored,500).objects[0];
    assert.equal(middle.id,"subject");
    assert.deepEqual(middle.geometry,expected);
  }
});

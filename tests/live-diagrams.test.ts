import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {blankStudio,applyStudioCommands,validateStudioScene} from "../src/shared/studio-engine.js";
import {studioRequestSchema,type StudioScene} from "../src/shared/studio.js";
import {evaluateModel} from "../src/shared/parameters.js";
import {plotReading} from "../src/shared/studio-drawing.js";
import {sampleStudioTimeline} from "../src/shared/studio-timeline.js";

const apply=(scene:StudioScene,commands:unknown[])=>applyStudioCommands(scene,
  studioRequestSchema.parse({baseRevision:scene.revision,commands}));
const fixture=(name:string)=>apply(blankStudio(),JSON.parse(readFileSync("docs/benchmarks/"+name+"-live.json","utf8")));
function plot(scene:StudioScene,id:string){
  const g=scene.objects.find(o=>o.id===id)?.geometry;
  assert.ok(g?.kind==="plot" && g.diagram);
  return g;
}
function close(a:number,b:number){assert.ok(Math.abs(a-b)<1e-8,a+" vs "+b)}

test("point loads preserve both shear limits and the peak during timeline playback",()=>{
  const scene=fixture("beam");
  const cue=(id:string)=>({op:"cue_capture",id,label:id,durationMs:1000});
  const moved=apply(scene,[cue("one"),{op:"set",name:"a",value:6},{op:"set",name:"P",value:20},cue("two")]);
  const half=sampleStudioTimeline(moved,500,true);
  const shear=plot(half,"shear"),moment=plot(half,"moment");
  assert.deepEqual(plotReading(shear,5),[9.5,-9.5]);
  assert.deepEqual(plotReading(shear,0),[0,9.5]);
  assert.deepEqual(plotReading(moment,5),[47.5]);
  assert.deepEqual(plotReading(moment,2),[19]);
  assert.deepEqual(plotReading(moment,11),[]);
  const q=evaluateModel(half.model!);
  assert.equal(q.get("beamPeak"),47.5);
  assert.equal(q.get("beamPeakX"),5);
  assert.equal(plot(scene,"moment").points[1][0],4);
});

test("uniform load samples the parabolic moment and includes the stationary point",()=>{
  const scene=fixture("beam"),model=scene.model!;
  model.inputs.push({name:"start",unit:"m",value:0},{name:"w",unit:"kN/m",value:2});
  model.beam!.loads=[{kind:"uniform",from:"start",to:"L",intensity:"w"}];
  model.bindings=[];
  delete model.checks;
  const resolved=validateStudioScene(scene);
  const q=evaluateModel(resolved.model!);
  assert.equal(q.get("beamLeft"),10);
  assert.equal(q.get("beamPeak"),25);
  for(const [x,y] of plot(resolved,"moment").points)close(y,x*(10-x));
  assert.deepEqual(plotReading(plot(resolved,"shear"),5),[0]);
});

test("formula traces track pressure, resultant and signed stress at the limits",()=>{
  const tank=apply(fixture("pressure"),[{op:"set",name:"h",value:5}]);
  close(plot(tank,"p").points.at(-1)![1],49.05);
  close(plot(tank,"resultant").points.at(-1)![1],122.625);
  const stress=apply(fixture("stress"),[{op:"set",name:"M",value:108}]);
  const points=plot(stress,"stress").points;
  assert.equal(points[0][1],6);
  assert.equal(points.at(-1)![1],-6);
  close(points[30][1],0);
  const math=fixture("stress");
  math.model!.traces![0].expression="sin(pi*y)+M/108";
  const curve=plot(validateStudioScene(math),"stress");
  for(const [x,y] of curve.points)close(y,Math.sin(Math.PI*x)+2/3);
});

test("reject invalid beam units, duplicate diagram targets, bad formulas and clipped ordinates",()=>{
  const beam=fixture("beam");
  beam.model!.inputs[1].unit="N";
  assert.throws(()=>validateStudioScene(beam),/requires P in kN/);
  for(const override of [{variable:"M"},{expression:"1/0"},{expression:"unknown"},{expression:"6.1"},{samples:300},{id:"member"}]){
    const scene=fixture("stress");
    Object.assign(scene.model!.traces![0],override);
    assert.throws(()=>validateStudioScene(scene));
  }
  const tank=fixture("pressure");
  tank.model!.traces![1].id="p";
  assert.throws(()=>validateStudioScene(tank),/distinct plot/);
});

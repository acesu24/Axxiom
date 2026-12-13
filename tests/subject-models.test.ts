import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { solveBeam } from "../src/shared/engineering-beam.js";
import { evaluateModel } from "../src/shared/parameters.js";
import { resolveDimension } from "../src/shared/studio-measurements.js";
import { applyStudioCommands, blankStudio } from "../src/shared/studio-engine.js";
import { studioRequestSchema } from "../src/shared/studio.js";

function change(subject:string,name:string,value:number) {
  const commands = JSON.parse(readFileSync("docs/benchmarks/"+subject+".json","utf8"));
  const initial = applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands}));
  const scene = applyStudioCommands(initial,{baseRevision:1,commands:[{op:"set",name,value}]});
  const item = (id:string) => scene.objects.find(o=>o.id===id)!;
  assert.equal(initial.revision,1);
  assert.deepEqual(scene.objects.map(o=>o.id),initial.objects.map(o=>o.id));
  return {item,scene,get:evaluateModel(scene.model!).get};
}
test("MSTE radius resizes disk, changes area and circumference and redraws the plot",()=>{
  const {item,get} = change("circle","R",2);
  const disk = item("disk").geometry,plot = item("curve").geometry;
  assert.ok(disk.kind==="cylinder" && plot.kind==="plot");
  assert.equal(disk.radius,2);
  assert.equal(get("A"),4*Math.PI);
  assert.equal(get("C"),4*Math.PI);
  assert.deepEqual(plot.points[8],[1,Math.PI]);
  assert.deepEqual(plot.points.at(-1),[2,4*Math.PI]);
});
test("HGE depth changes hydrostatic distribution, area and line of action",()=>{
  const {item,get} = change("hydrostatic","H",4.5);
  const bottom = item("pressure5").geometry;
  assert.ok(bottom.kind==="arrow");
  assert.ok(Math.abs(bottom.vector[0]-9.81*4.5*.04)<1e-12);
  assert.equal(get("F"),9.81*4.5*4.5/2);
  assert.equal(item("resultant").position[1],-1);
});
test("PSAD span changes supports, UDL positions, reactions and moment plot against independent solver",()=>{
  for(const spanM of [3,7.5,10]) {
    const {item,get} = change("beam-span","L",spanM);
    const beam = solveBeam({spanM,loads:[{kind:"uniform",fromM:0,toM:spanM,loadKNPerM:4}]});
    assert.equal(item("left").position[0],-spanM/2);
    assert.equal(item("right").position[0],spanM/2);
    assert.equal(item("load6").position[0],spanM/2);
    assert.equal(get("R"),beam.reactionsKN.left);
    assert.equal(get("M"),beam.maximumMoment.valueKNm);
    const shear = item("shear").geometry;
    assert.ok(shear.kind==="plot");
    assert.deepEqual(shear.points,[[0,beam.reactionsKN.left],[spanM,-beam.reactionsKN.right]]);
    const line = item("moment").geometry;
    assert.ok(line.kind==="plot");
    assert.deepEqual(line.points[8],[spanM/2,beam.maximumMoment.valueKNm]);
  }
});
test("survey endpoint elevation changes grade, profile and measured distance",()=>{
  const {item,get,scene} = change("survey","rise",-2);
  const line = item("terrain").geometry,dim = item("distance").geometry;
  assert.ok(line.kind==="polyline" && dim.kind==="dimension");
  assert.equal(line.points[2][1],-2);
  assert.equal(get("slope"),-200/6);
  assert.equal(resolveDimension(scene,dim).distanceM,Math.hypot(6,2));
});
test("soil coefficient changes lateral pressure triangle and resultant",()=>{
  const {item,get} = change("soil","K",.5);
  const line = item("distribution").geometry;
  assert.ok(line.kind==="polyline");
  assert.equal(line.points[1][0],27*.04);
  assert.equal(get("F"),40.5);
});

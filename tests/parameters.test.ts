import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { StudioSession } from "../src/runtime/studio-session.js";
import { compileExpression } from "../src/shared/expression.js";
import { evaluateModel } from "../src/shared/parameters.js";
import { applyStudioCommands, blankStudio } from "../src/shared/studio-engine.js";
import { sampleStudioTimeline } from "../src/shared/studio-timeline.js";
import { studioRequestSchema, type StudioScene } from "../src/shared/studio.js";

const fixture = JSON.parse(readFileSync("docs/benchmarks/continuity.json","utf8"));
function check(scene:StudioScene,d:number) {
  const area = Math.PI*d*d/4, speed = .4/area;
  const byId = (id:string) => scene.objects.find(o=>o.id===id)!.geometry;
  const wall = byId("wall"), water = byId("water"), arrow = byId("arrow"), chart = byId("chart");
  const dim = byId("diameter"), label = byId("area"), velocity = byId("speed");
  assert.ok(wall.kind==="sweep" && water.kind==="sweep" && arrow.kind==="arrow" && chart.kind==="plot");
  assert.ok(dim.kind==="dimension" && label.kind==="note" && velocity.kind==="note");
  const near = (v:number,w:number) => assert.ok(Math.abs(v-w)<1e-9);
  near(wall.stations[0].bore!, .75);
  near(water.stations[0].radius,.75);
  const upstream = byId("upstream");
  assert.ok(upstream.kind==="arrow");
  near(upstream.vector[0],.95*.4/(Math.PI*.75**2));
  near(wall.stations[3].bore!,d/2);
  near(water.stations[3].radius,d/2);
  near(wall.stations[3].radius,d/2+.12);
  near(arrow.vector[0],speed*.95);
  const tracers = byId("outlet");
  assert.ok(tracers.kind==="generated" && tracers.recipe.type==="particles");
  near(tracers.recipe.drift!.speed,speed);
  near(tracers.args![0],d/2);
  near(dim.to.point[1]-dim.from.point[1],d);
  near(chart.points[1][1],speed);
  assert.equal(label.text,"Area  "+area.toFixed(3)+" m²");
  assert.equal(velocity.text,"Speed  "+speed.toFixed(3)+" m/s");
}
test("one input updates every representation through undo, redo and disk recovery",async()=>{
  const dir = await mkdtemp(join(tmpdir(),"axiom-params-"));
  try {
    const file = join(dir,"scene.json");
    const session = new StudioSession(file);
    assert.ok((await session.apply({baseRevision:0,commands:fixture})).ok);
    check(session.snapshot(),1.2);
    const result = await session.apply({baseRevision:1,commands:[{op:"set",name:"D",value:.6}]});
    assert.ok(result.ok);
    check(result.scene,.6);
    assert.equal((await session.apply({baseRevision:2,commands:[{op:"set",name:"D",value:0}]})).ok,false);
    assert.equal(session.snapshot().revision,2);
    assert.ok((await session.history({baseRevision:2,direction:"undo"})).ok);
    check(session.snapshot(),1.2);
    assert.ok((await session.history({baseRevision:3,direction:"redo"})).ok);
    check(session.snapshot(),.6);
    const restored = new StudioSession(file);
    await restored.restore();
    check(restored.snapshot(),.6);
    assert.deepEqual(session.observe().quantities,restored.observe().quantities);
  } finally { await rm(dir,{recursive:true,force:true}); }
});

test("nonlinear formulas follow the interpolated input, not interpolated outputs",()=>{
  const scene = applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands:[
    ...fixture,{op:"cue_capture",id:"a",label:"Wide",durationMs:100},
    {op:"set",name:"D",value:.6},{op:"cue_capture",id:"b",label:"Narrow",durationMs:1000},
  ]}));
  for (const t of [0,200,500,750,1000]) check(sampleStudioTimeline(scene,t),1.2-.6*t/1000);
  check(scene,.6);
});
test("bounded expressions respect precedence, domain and dependency errors",()=>{
  const run = (s:string) => compileExpression(s)(()=>{throw Error("unexpected variable")});
  assert.equal(run("-2^2+2^3^2"),508);
  assert.equal(run("sin(π/2)+hypot(3,4)+min(1,2)"),7);
  for (const s of ["1/0","sqrt(-1)","process.exit()","constructor(1)","1 2","2^999","-".repeat(110)+"1"])
    assert.throws(()=>run(s));
  const model = structuredClone(fixture.at(-1).model);
  for(const expression of ["V","missing","A/0"]) {
    model.formulas[1].expression = expression;
    assert.throws(()=>evaluateModel(model));
  }
});
test("invalid writes reject the batch without mutating a previous revision",()=>{
  const before = applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands:fixture}));
  for(const path of ["geometry.__proto__.x","geometry.stations.length","geometry.stations.0.radius","geometry.kind"]) {
    const model = structuredClone(before.model!);
    model.bindings.push({id:"wall",path,expression:"-1"});
    assert.throws(()=>applyStudioCommands(before,studioRequestSchema.parse({baseRevision:1,commands:[{op:"model",model}]})));
    check(before,1.2);
  }
});

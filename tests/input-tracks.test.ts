import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {applyStudioCommands,blankStudio,validateStudioScene} from "../src/shared/studio-engine.js";
import {createStudioGraph} from "../src/shared/studio-graph.js";
import {studioRequestSchema} from "../src/shared/studio.js";
import {sampleStudioTimeline} from "../src/shared/studio-timeline.js";

const commands=JSON.parse(readFileSync("docs/benchmarks/bridge-inputs.json","utf8"));
const build=(steps:unknown)=>applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands:steps}));
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8,a+" vs "+b);
const smooth=(u:number)=>u*u*(3-2*u);

test("independent timing keeps the tip, water, vertical line and labels synchronized in both directions",()=>{
  const scene=build(commands);
  const original=JSON.stringify(scene);
  const loaded=validateStudioScene(JSON.parse(original));
  for(let i=100;i>=0;i--){
    const angle=i<=20?0:i<50?42*smooth((i-20)/30):i<=70?42:42-18*smooth((i-70)/30);
    const water=i<=20?-1.3+.3*smooth(i/20):i<=50?-1:i<=70?-1+.5*smooth((i-50)/20):-.5-.35*smooth((i-70)/30);
    const sample=sampleStudioTimeline(loaded,i*60);
    const geo=(id:string)=>sample.objects.find(o=>o.id===id)!.geometry;
    const channel=geo("channel"),line=geo("drop"),tip=geo("tip");
    assert.ok(channel.kind==="box" && line.kind==="polyline" && tip.kind==="note" && tip.anchor);
    const graph=createStudioGraph(sample);
    const [x,y,z]=graph.point(tip.anchor.id,tip.anchor.point);
    near(x,-2.6+5.18*Math.cos(angle*Math.PI/180));
    near(y,5.18*Math.sin(angle*Math.PI/180));
    near(graph.point("channel",[0,channel.size[1]/2,0])[1],water);
    near(graph.point("channel",[0,-channel.size[1]/2,0])[1],-1.65);
    for(const [index,height] of [y,water].entries()){
      const p=line.points[index];
      near(p[0],x);near(p[1],height);near(p[2],z);
    }
    assert.equal(tip.text,"Tip to water  "+(y-water).toFixed(2)+" m");
  }
  assert.equal(JSON.stringify(loaded),original);
});

test("invalid track names, ranges, ordering and endpoint contracts reject the batch",()=>{
  const key={at:.5,value:12};
  const valid={name:"angle",keys:[key]};
  for(const tracks of [[valid,valid],[{...valid,name:"rise"}],[{...valid,keys:[key,key]}],
    [{...valid,keys:[key,{at:.2,value:0}]}],[{...valid,keys:[{at:.3,value:90}]}],
    [{...valid,keys:[{at:1,value:0}]}],[{...valid,easing:[0,2]}]]){
    assert.throws(()=>build([...commands.slice(0,-1),{...commands.at(-1),inputTracks:tracks}]));
  }
  const scene=build(commands);
  const changed=structuredClone(scene);
  changed.timeline![0].state.model!.inputs[0].unit="rad";
  assert.throws(()=>validateStudioScene(changed),/matching models/);
  assert.throws(()=>applyStudioCommands(scene,{baseRevision:1,commands:[{op:"cue_remove",id:"start"}]}),/adjacent/);
  assert.equal(scene.timeline?.length,2);
});

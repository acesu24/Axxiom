import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {applyStudioCommands,blankStudio,validateStudioScene} from "../src/shared/studio-engine.js";
import {studioRequestSchema,type StudioScene} from "../src/shared/studio.js";
import {generatedGeometry,type Generated} from "../src/shared/procedural.js";
import {solidTriangles} from "../src/shared/studio-solids.js";
import {sampleStudioTimeline} from "../src/shared/studio-timeline.js";
import {evaluateModel} from "../src/shared/parameters.js";
import {describeStudio} from "../src/shared/studio-observation.js";

const apply=(scene:StudioScene,commands:unknown[])=>applyStudioCommands(scene,
  studioRequestSchema.parse({baseRevision:scene.revision,commands}));
const fixture=(name:string)=>apply(blankStudio(),JSON.parse(readFileSync("docs/benchmarks/field-"+name+".json","utf8")));
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8,a+" vs "+b);
function geometry(scene:StudioScene,id:string){
  const g=scene.objects.find(o=>o.id===id)?.geometry;
  assert.ok(g?.kind==="generated" && g.field);
  return g;
}

test("beam deformation and stress use undeformed coordinates and agree with the moving section",()=>{
  const scene=fixture("beam");
  const {points,values}=generatedGeometry(geometry(scene,"front"));
  const bottom=24,neutral=4*49+24,top=8*49+24;
  const deflection=5*18*8**4/(384*162000);
  near(points[neutral][1],-140*deflection);
  near(points[0][1],-.3);
  near(values![bottom],8);
  near(values![neutral],0);
  near(values![top],-8);
  near(evaluateModel(scene.model!).get("def"),deflection*1000);
  const cue=(id:string)=>({op:"cue_capture",id,label:id,durationMs:1000});
  const moved=apply(scene,[cue("centre"),{op:"set",name:"s",value:4},{op:"set",name:"q",value:24},cue("end")]);
  const half=sampleStudioTimeline(moved,500,true);
  const stats=describeStudio(half,null,null).fields!;
  const expected=21*(16-4)/36;
  near(stats.find(s=>s.id==="section")!.high,expected);
  near(evaluateModel(half.model!).get("edge"),expected);
  near(evaluateModel(moved.model!).get("def"),0);
  near(evaluateModel(moved.model!).get("edge"),0);
});

test("surface clipping keeps scalar samples aligned across new triangle vertices",()=>{
  const surface:Generated={kind:"generated",recipe:{type:"surface",rows:1,columns:1,xyz:["u","v","0"]},
    field:{label:"Gradient",unit:"m",min:0,max:3,value:"x+2*y",displacement:["0","0","x"],factor:2}};
  const {shell,values}=solidTriangles(surface,{axis:"x",keep:"positive",offset:.4});
  assert.equal(values!.length,shell.length/3);
  assert.ok(values!.length>=6);
  values!.forEach((v,i)=>{
    const [x,y,z]=shell.slice(i*3,i*3+3);
    near(v,x+2*y);
    near(z,x*2);
    assert.ok(x>=.4-1e-9);
  });
});

test("channel has zero wall velocity and shares the same model as the arrows",()=>{
  const scene=apply(fixture("channel"),[{op:"set",name:"U",value:2}]);
  const surface=generatedGeometry(geometry(scene,"velocity"));
  near(surface.values![0],0);
  near(surface.values![18*9],2);
  near(surface.values!.at(-1)!,0);
  const arrows=scene.objects.find(o=>o.id==="flow")!.geometry;
  assert.ok(arrows.kind==="vectorField");
  for(const sample of arrows.samples)near(sample.vector[0],2*(1-(sample.position[1]/1.5)**2));
  near(evaluateModel(scene.model!).get("mean"),4/3);
});

test("reject invalid scales, escaped values, missing parameters and unsafe expressions",()=>{
  const original=fixture("channel");
  for(const edit of [{min:2},{max:1},{value:"d"},{value:"window.open()"},{factor:2},
    {displacement:["0","0","2000"]},{displacement:["x","y","z"],factor:0}]){
    const scene=structuredClone(original);
    Object.assign(geometry(scene,"velocity").field!,edit);
    assert.throws(()=>validateStudioScene(scene));
  }
  const pulse=original.objects.find(o=>o.id==="flow")!.geometry;
  assert.ok(pulse.kind==="vectorField");
  pulse.pulseHz=100;
  assert.throws(()=>validateStudioScene(original));
});

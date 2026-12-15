import test from "node:test";
import assert from "node:assert/strict";
import {prepareInteractive} from "../src/runtime/interactive-draft.js";
import {revise} from "../src/runtime/visual-revision.js";
import {applyStudioCommands,blankStudio} from "../src/shared/studio-engine.js";
import {studioRequestSchema} from "../src/shared/studio.js";
import {placeLabels} from "../src/renderer/callouts.js";
import {visibleSilhouette} from "../src/runtime/coach-preview.js";
import {localControl} from "../src/runtime/local-control.js";

function example(finish="water",expression="level"){
  return studioRequestSchema.parse({baseRevision:0,commands:[
    {op:"add",object:{id:"first",label:"A",finish,position:[-1,1,0],geometry:{kind:"box",size:[2,2,1]}}},
    {op:"add",object:{id:"second",label:"B",finish,geometry:{kind:"profile",length:1,
      outline:[[0,1],[2,0],[2,.5],[1,1.5],[0,2]]}}},
    {op:"add",object:{id:"label",label:"Edge",geometry:{kind:"note",text:"Edge",
      anchor:{kind:"object",id:"second",point:[0,2,.5]}}}},
    {op:"model",model:{inputs:[{name:"level",value:2,min:1.5,max:3,unit:"m"}],formulas:[],bindings:[
      {id:"first",path:"geometry.size.1",expression},{id:"first",path:"position.1",expression:"level/2"}]}},
    {op:"explore",explore:{name:"level",label:"Level",step:.25}},
    {op:"inspect",targets:["first","second"]},
  ]}).commands;
}

test("fluid seam and local pin follow level without moving the fixed end or accumulating drift",()=>{
  const original=example();
  const commands=prepareInteractive(blankStudio(),original);
  let scene=applyStudioCommands(blankStudio(),{baseRevision:0,commands});
  for(const value of [1.5,3,2,2.75]){
    scene=applyStudioCommands(scene,{baseRevision:scene.revision,commands:[{op:"set",name:"level",value}]});
    const [,b,c]=scene.objects;
    assert.ok(b.geometry.kind==="profile" && c.geometry.kind==="note");
    assert.equal(b.geometry.outline[4][1],value);
    assert.equal(c.geometry.anchor?.point[1],value);
    assert.deepEqual(b.geometry.outline.slice(0,3),[[0,1],[2,0],[2,.5]]);
  }
  assert.deepEqual(original,example());
});

test("rigid objects retain their shapes and controls with broken limits are rejected",()=>{
  const rigid=example("steel");
  assert.deepEqual(prepareInteractive(blankStudio(),rigid),rigid);
  assert.throws(()=>prepareInteractive(blankStudio(),example("steel","3-level")),/Control level at 3/);
  const idle=example("steel");
  const command=idle.find(c=>c.op==="model");
  assert.ok(command?.model);
  command.model.bindings=[];
  assert.throws(()=>prepareInteractive(blankStudio(),idle),/no visible effect/);
});

test("local assignments respect units and control steps and never consume explanation requests",()=>{
  const scene=applyStudioCommands(blankStudio(),{baseRevision:0,commands:example()});
  assert.equal(localControl(scene,"Set level to 2.25 m")?.text,"level = 2.25 m");
  assert.match(localControl(scene,"change Level to 2.1")?.error??"",/steps/);
  assert.equal(localControl(scene,"adjust level to 3 km"),undefined);
  assert.equal(localControl(scene,"set level to 3 m and explain why"),undefined);
  assert.equal(localControl(scene,"set something else to 3"),undefined);
  assert.equal(scene.model!.inputs[0].value,2);
});

test("compact drawing creates a true local attachment and still rejects invalid geometry",()=>{
  const command={op:"draw",id:"direction",at:[1,3,0],geometry:{kind:"arrow",vector:[4,2,0]},tag:"Direction"};
  const parse=(c:unknown)=>revise(JSON.stringify({text:"Example",commands:[c,{op:"inspect",targets:["direction"]}]}));
  const result=parse(command);
  assert.ok(result.ok);
  const note=result.proposal.commands[1];
  assert.ok(note.op==="add" && note.object.geometry.kind==="note");
  assert.deepEqual(note.object.geometry.anchor,{kind:"object",id:"direction",point:[2,1,0]});
  assert.equal(parse({...command,geometry:{kind:"box",size:[1,-2,3]}}).ok,false);
});

test("labels change rows to avoid projected geometry and preserve their exact pin",()=>{
  const css=new Map<string,string>();
  const style={translate:"",setProperty:(key:string,value:string)=>css.set(key,value)};
  const label={offsetWidth:90,offsetHeight:20,matches:()=>false,style,dataset:{}};
  const positions=[{label,x:300,y:240}];
  placeLabels(positions,800,480);
  const [x,y]=style.translate.split(" ").map(parseFloat);
  placeLabels(positions,800,480,[],[{x,y,w:90,h:20}]);
  const [a,b]=style.translate.split(" ").map(parseFloat);
  assert.ok(Math.abs(a-x)>=90 || Math.abs(b-y)>=20);
  assert.equal(a+parseFloat(css.get("--pin-x")!),300);
  assert.equal(b+parseFloat(css.get("--pin-y")!),240);
});

test("only a sufficiently large, almost entirely visible silhouette resolves a sparse partial sample",()=>{
  const check=(total:number,shown:number,clear=7)=>visibleSilhouette({
    targets:["a"],action:"unchanged",before:[],remaining:[{id:"a",issue:"partial",blocker:"b"}],
    samples:[{id:"a",tested:9,clear}],raster:{width:256,height:128,coverage:[],silhouettes:[{id:"a",total,shown}]},
  },"a");
  assert.equal(check(500,495),true);
  assert.equal(check(500,400),false);
  assert.equal(check(50,50),false);
  assert.equal(check(500,500,0),false);
});

test("a compact arrow label follows a bound vector through a turn",()=>{
  const result=revise(JSON.stringify({text:"Move",commands:[
    {op:"draw",id:"v",tag:"speed",geometry:{kind:"arrow",vector:[2,0,0]}},
    {op:"model",model:{inputs:[{name:"s",value:6,unit:"m"}],formulas:[],
      bindings:[{id:"v",path:"geometry.vector.0",expression:"s"}]}},
    {op:"inspect",targets:["v"]}]}));
  assert.ok(result.ok);
  const scene=applyStudioCommands(blankStudio(),{baseRevision:0,commands:result.proposal.commands});
  const note=scene.objects[1].geometry;
  assert.ok(note.kind==="note");
  assert.equal(note.anchor?.point[0],3);
});

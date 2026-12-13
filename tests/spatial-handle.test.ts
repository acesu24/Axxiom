import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {handlePath,handlePoint,nearestValue} from "../src/shared/spatial-handle.js";
import {applyStudioCommands,blankStudio,validateStudioScene} from "../src/shared/studio-engine.js";
import {studioRequestSchema} from "../src/shared/studio.js";

const fixture=(name:string)=>JSON.parse(readFileSync("docs/benchmarks/"+name+".json","utf8"));
const [pipe,bridge]=fixture("handles");
function create(commands:unknown[]){
  return applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands}));
}

test("diameter endpoint follows radius and rejects unrelated or missing targets",()=>{
  const scene=create([...fixture("equations"),...fixture("detail"),pipe]);
  const original=structuredClone(scene);
  const path=handlePath(scene);
  assert.equal(path.length,25);
  for(const {value,point} of path)assert.ok(Math.abs(point[1]-(.6+value/2))<1e-10);
  assert.deepEqual(scene,original);
  for(const handle of [{id:"wall",end:"to"},{id:"missing",point:[0,0,0]},
    {id:"diameter",point:[1,0,0]},{id:"diameter",end:"other"}]){
    assert.throws(()=>validateStudioScene({...scene,explore:{...scene.explore,handle}}));
  }
});

test("bridge point rotates around its parent hinge with constant arm length",()=>{
  const scene=create([...fixture("bridge-inputs"),bridge]);
  const hinge=handlePoint(scene,{id:"leaf",point:[0,0,0]});
  const path=handlePath(scene);
  assert.ok(path.length<=26 && path.some(s=>s.value===24));
  for(const {point,value} of path){
    assert.ok(Math.abs(Math.hypot(...point.map((n,i)=>n-hinge[i]))-5.18)<1e-8);
    assert.ok(Math.abs(point[1]-hinge[1]-5.18*Math.sin(value*Math.PI/180))<1e-8);
  }
});

test("projected drag interpolates, clamps and handles degenerate and crossing paths",()=>{
  const path=[{x:0,y:0,value:0},{x:10,y:10,value:20},{x:0,y:10,value:40},{x:10,y:0,value:60}];
  assert.equal(nearestValue(path,{x:5,y:5},8),10);
  assert.equal(nearestValue(path,{x:5,y:5},52),50);
  assert.equal(nearestValue(path,{x:9,y:13},20),22);
  assert.equal(nearestValue(path,{x:20,y:-5},20),60);
  assert.equal(nearestValue([path[0],path[0]],{x:1,y:2},3),3);
});

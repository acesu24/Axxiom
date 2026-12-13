import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {applyStudioCommands,blankStudio,validateStudioScene} from "../src/shared/studio-engine.js";
import {explorationControls,studioRequestSchema} from "../src/shared/studio.js";
import {adjustmentRequest} from "../src/shared/learner-coach.js";
import {handlePath} from "../src/shared/spatial-handle.js";
import {evaluateModel} from "../src/shared/parameters.js";

const fixture=(name:string)=>JSON.parse(readFileSync("docs/benchmarks/"+name+".json","utf8"));
const commands=[...fixture("bridge-inputs"),...fixture("multi")];
const scene=applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands}));
const [deck,water]=explorationControls(scene);

test("water handle follows the surface while bridge angle stays independent",()=>{
  const path=handlePath(scene,water);
  assert.ok(path.length>10);
  for(const {value,point} of path)assert.ok(Math.abs(point[1]-value)<1e-10);
  const edit=adjustmentRequest(scene,{baseRevision:1,name:"water",value:-.1});
  const raised=applyStudioCommands(scene,edit);
  assert.deepEqual(handlePath(scene,deck),handlePath(raised,deck));
  assert.deepEqual(raised.timeline,scene.timeline);
  assert.throws(()=>adjustmentRequest(raised,{baseRevision:1,name:"angle",value:0}));
  const lowered=applyStudioCommands(raised,adjustmentRequest(raised,{baseRevision:2,name:"angle",value:0}));
  assert.equal(evaluateModel(lowered.model!).get("gap"),.1);
  assert.deepEqual(lowered.model!.inputs.map(i=>i.value),[0,-.1]);
  assert.throws(()=>adjustmentRequest(lowered,{baseRevision:3,name:"gap",value:1}));
});

test("all controls validate their ranges, names, targets and lesson protections",()=>{
  for(const extra of [{name:"angle"},{label:"DECK ANGLE"},{step:.3},{handle:deck.handle},
    {handle:{id:"channel",anchor:true}},{name:"gap"}]){
    assert.throws(()=>validateStudioScene({...scene,explore:{...deck,additional:[{...water,...extra}]}}));
  }
  assert.throws(()=>validateStudioScene({...scene,lesson:{goal:"Hold level",focus:[{id:"leaf",role:"deck"}],
    hold:[{name:"water",unit:"m",value:-.85}]}}),/protected/);
  assert.throws(()=>validateStudioScene({...scene,explore:{...deck,additional:[water,water,water,water]}}));
  const four=structuredClone(scene);
  for(const name of ["x","y"]){
    four.model!.inputs.push({name,min:0,max:10,value:2,unit:"m"});
    four.explore!.additional!.push({name,label:name,step:1});
  }
  assert.equal(explorationControls(validateStudioScene(four)).length,4);
  const closed=applyStudioCommands(scene,studioRequestSchema.parse({baseRevision:1,commands:[{op:"explore",explore:null}]}));
  assert.equal(explorationControls(closed).length,0);
});

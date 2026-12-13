import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {blankStudio,applyStudioCommands,validateStudioScene} from "../src/shared/studio-engine.js";
import {studioRequestSchema,type StudioScene} from "../src/shared/studio.js";
import {evaluateModel} from "../src/shared/parameters.js";

const apply=(scene:StudioScene,commands:unknown[])=>applyStudioCommands(scene,
  studioRequestSchema.parse({baseRevision:scene.revision,commands}));
const fixture=(name:string)=>JSON.parse(readFileSync("docs/benchmarks/"+name+".json","utf8"));
const initial=apply(blankStudio(),fixture("equations"));
const compared=apply(initial,fixture("detail"));

test("detail keeps the saved geometry and its quantities across edits and reload",()=>{
  const updated=apply(compared,[{op:"set",name:"D",value:.9}]);
  const saved=validateStudioScene(JSON.parse(JSON.stringify(updated)));
  const original=saved.timeline![0].state;
  assert.deepEqual(original.objects,initial.objects);
  assert.equal(evaluateModel(original.model!).get("A"),evaluateModel(compared.model!).get("A")*4);
  assert.equal(evaluateModel(saved.model!).get("D"),.9);
  assert.deepEqual(saved.detail,compared.detail);
  assert.equal(apply(saved,[{op:"clear"}]).detail,undefined);
  const closed=apply(saved,[{op:"detail",detail:null},{op:"cue_remove",id:"wide"}]);
  assert.equal(closed.detail,undefined);
  assert.ok(apply(closed,[{op:"detail",detail:{id:"wall",title:"Wall"}}]).detail);
});

test("detail rejects invalid comparisons without mutating the model",()=>{
  const prior=structuredClone(compared);
  for(const override of [{id:"missing"},{id:"area"},{id:"inlet"},{reference:"missing"},
    {reference:undefined,mode:"split"},{quantity:"missing"},{zoom:500}]){
    assert.throws(()=>apply(compared,[{op:"detail",detail:{...compared.detail,...override}}]));
  }
  assert.throws(()=>apply(compared,[{op:"cue_remove",id:"wide"}]),/reference cue/);
  const changed=structuredClone(compared);
  delete changed.timeline![0].state.model!.checks;
  changed.timeline![0].state.model!.formulas.find(f=>f.name==="A")!.unit="ft²";
  assert.throws(()=>validateStudioScene(changed),/matching quantity and unit/);
  assert.deepEqual(compared,prior);
});

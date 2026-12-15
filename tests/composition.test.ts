import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {candidates,checkComposition,overlap} from "../src/runtime/composition.js";
import {composeSchema} from "../src/runtime/preview-recovery.js";
import {blankStudio,applyStudioCommands} from "../src/shared/studio-engine.js";
import {studioRequestSchema} from "../src/shared/studio.js";
import type {StudioViewport} from "../src/shared/studio-observation.js";

const request=studioRequestSchema.parse({baseRevision:0,
  commands:JSON.parse(readFileSync("docs/benchmarks/beam-live.json","utf8"))});
const beam=()=>applyStudioCommands(blankStudio(),request);
const plots=["shear","moment"];
const view:StudioViewport={width:800,height:600,camera:beam().camera,objects:[
  {id:"beam",state:"visible",bounds:[[-5,1.72,-.16],[5,1.98,.16]]},
  {id:"shear",state:"visible",bounds:[[-5,-1,0],[5,.5,0]]},
  {id:"moment",state:"visible",bounds:[[-5,-1,0],[5,.5,0]]},
]};

test("composition refuses position bindings, anchors, grouped plots and duplicate IDs",()=>{
  const scene=beam();
  assert.equal(composeSchema.safeParse({plots:["moment","moment"]}).success,false);
  scene.model!.bindings.push({id:"shear",path:"position.0",expression:"0"});
  assert.throws(()=>checkComposition(scene,{plots}),/position-bound/);
  scene.model!.bindings.pop();
  const note=scene.objects.find(o=>o.id==="RA")!.geometry;
  assert.ok(note.kind==="note" && note.anchor);
  note.anchor.id="shear";
  assert.throws(()=>checkComposition(scene,{plots}),/referenced/);
  scene.objects.find(o=>o.id==="moment")!.parentId="group";
  assert.throws(()=>checkComposition(scene,{plots:["moment"]}),/ungrouped/);
});

test("overlap depends on rendered bounds and ignores hidden panels",()=>{
  assert.equal(overlap(view,{plots}),"shear overlaps moment");
  const hidden=structuredClone(view);
  hidden.objects[2].state="hidden";
  assert.equal(overlap(hidden,{plots}),undefined);
  assert.equal(overlap(view,{plots:[]}),undefined);
});

test("both layouts preserve inspection and resolve only named model quantities",()=>{
  const scene=beam();
  const options=candidates(scene,view,{plots,caption:"{{layout}} at {{beamPeak}}"},request.commands,"original");
  assert.deepEqual(options.map(o=>o.strategy).sort(),["beside","stack"]);
  for(const option of options){
    assert.equal(option.text,(option.strategy==="stack"?"below":"beside")+" at 43.2 kN·m");
    assert.deepEqual(option.commands.at(-1),request.commands.at(-1));
    const changed=applyStudioCommands(blankStudio(),{...request,commands:option.commands});
    assert.deepEqual(changed.model,scene.model);
    assert.notDeepEqual(changed.objects.find(o=>o.id==="shear")!.position,
      changed.objects.find(o=>o.id==="moment")!.position);
  }
  assert.throws(()=>candidates(scene,view,{plots,caption:"{{missing}}"},request.commands,""),/Unknown caption/);
});

import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {StudioSession} from "../src/runtime/studio-session.js";
import {LearnerCoach} from "../src/runtime/learner-coach.js";
import {applyStudioCommands,blankStudio,validateStudioScene} from "../src/shared/studio-engine.js";
import {studioRequestSchema} from "../src/shared/studio.js";
import {evaluateModel} from "../src/shared/parameters.js";

const commands=["equations","detail","explore"].flatMap(name=>
  JSON.parse(readFileSync("docs/benchmarks/"+name+".json","utf8")));
const request={baseRevision:0,commands};
const scene=applyStudioCommands(blankStudio(),studioRequestSchema.parse(request));

test("exploration requires a free bounded input with reachable endpoints",()=>{
  for(const spec of [{name:"A"},{step:0},{step:.07},{step:.000001}]){
    assert.throws(()=>validateStudioScene({...scene,explore:{...scene.explore,...spec}}));
  }
  const missing=structuredClone(scene);
  delete missing.model!.inputs[0].min;
  assert.throws(()=>validateStudioScene(missing),/minimum/);
  assert.throws(()=>validateStudioScene({...scene,lesson:{goal:"Keep D",focus:[{id:"section",role:"outlet"}],
    hold:[{name:"D",unit:"m",value:.6}]}}),/protected/);
  const cleared=applyStudioCommands(scene,studioRequestSchema.parse({baseRevision:1,commands:[{op:"clear"}]}));
  assert.equal(cleared.explore,undefined);
});

test("adjustments are scoped, serialized, verified and recoverable as one history entry",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"axiom-explore-"));
  const session=new StudioSession(join(directory,"scene.json"));
  const coach=new LearnerCoach(session);
  try{
    const turn=await coach.ask("Let me try.");
    assert.ok((await coach.respond({...request,turnId:turn.pending!.id,text:"Drag the diameter."})).ok);
    const change={baseRevision:1,name:"D",value:.9};
    for(const override of [{baseRevision:0},{value:1.3},{value:.905},{value:NaN},{name:"Q",value:.2},{commands:[]}]){
      assert.equal((await coach.adjust({...change,...override})).ok,false);
    }
    assert.equal(session.snapshot().revision,1);
    const [a,b]=await Promise.all([coach.adjust(change),coach.adjust(change)]);
    assert.ok(a.ok && !b.ok);
    assert.equal(coach.snapshot().reply,null);
    assert.equal(coach.read().context.revision,2);
    const model=evaluateModel(a.scene.model!);
    assert.equal(model.get("A"),Math.PI*.9**2/4);
    assert.equal(model.get("V"),.4/model.get("A"));
    assert.deepEqual(a.scene.timeline,scene.timeline);
    assert.deepEqual(a.scene.inspection,scene.inspection);
    assert.deepEqual((await session.history({baseRevision:2,direction:"undo"})).scene.model,scene.model);
  }finally{
    await coach.close();
    await session.close();
    await rm(directory,{recursive:true,force:true});
  }
});

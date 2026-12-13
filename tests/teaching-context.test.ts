import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {LearnerCoach} from "../src/runtime/learner-coach.js";
import {StudioSession} from "../src/runtime/studio-session.js";
import {verifyProposal} from "../src/runtime/scene-verification.js";
import {blankStudio,validateStudioScene} from "../src/shared/studio-engine.js";
import {studioRequestSchema} from "../src/shared/studio.js";

const block={op:"add",object:{id:"block",label:"Block",geometry:{kind:"box",size:[2,1,1]}}};
const model={
  inputs:[{name:"width",value:2,unit:"m"}],formulas:[],
  bindings:[{id:"block",path:"geometry.size.0",expression:"width"}],
  checks:[{name:"positive",left:[{quantity:"width"}],right:{value:0,unit:"m"},relation:"gte"}],
};
const lesson={goal:"Keep the width fixed.",focus:[{id:"block",role:"Reference"}],
  assumptions:["Schematic depth"],hold:["width"],checks:["positive"]};
const setup=[block,{op:"model",model},{op:"lesson",lesson}];
const propose=(commands:unknown,scene=blankStudio())=>verifyProposal(scene,studioRequestSchema.parse({baseRevision:scene.revision,commands}));

test("a protected lesson rejects silent changes, including remove and recreate, but allows explicit revision",()=>{
  const scene=propose(setup).scene!;
  assert.equal(scene.lesson?.hold[0].value,2);
  for(const batch of [
    [{op:"clear"}],
    [{op:"remove",id:"block"},block],
    [{op:"model",model:{...model,checks:undefined}}],
    [{op:"model",model:{...model,checks:[{...model.checks[0],tolerance:10}]}}],
    [{op:"set",name:"width",value:3}],
    [{op:"lesson",lesson:{...lesson,hold:["missing"]}}],
    [{op:"lesson",lesson:{...lesson,focus:[...lesson.focus,...lesson.focus]}}],
  ])assert.equal(propose(batch,scene).report.ok,false);
  const revised=propose([{op:"set",name:"width",value:3},{op:"lesson",lesson}],scene).scene!;
  assert.equal(revised.lesson?.hold[0].value,3);
  assert.equal(scene.lesson?.hold[0].value,2);
  assert.equal(propose([{op:"lesson",lesson:null},{op:"clear"}],scene).scene?.lesson,undefined);
  assert.throws(()=>validateStudioScene({...scene,lesson:{...scene.lesson,hold:[{name:"width",value:3,unit:"m"}]}}),/requires/);
});

test("a transient violation between matching cue endpoints fails verification",()=>{
  const scene=propose(setup).scene!;
  const result=propose([
    {op:"cue_capture",id:"a",label:"Start",durationMs:100},
    {op:"cue_capture",id:"b",label:"End",durationMs:1000,
      inputTracks:[{name:"width",keys:[{at:.5,value:3}]}]},
  ],scene);
  assert.equal(result.report.ok,false);
  assert.equal(result.report.check,"width");
  assert.equal(result.report.cue,"b");
  assert.ok(result.report.fraction!>0 && result.report.fraction!<1);
});

test("only accepted turns enter bounded memory and only lesson metadata survives restart",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"axiom-context-"));
  try{
    const file=join(dir,"scene.json");
    const studio=new StudioSession(file);
    const coach=new LearnerCoach(studio);
    const answer=async(question:string,commands:unknown[])=>{
      const turnId=(await coach.ask(question)).pending!.id;
      return coach.respond({turnId,baseRevision:studio.snapshot().revision,commands,text:"Private reply"});
    };
    assert.ok((await answer("Private question",setup)).ok);
    assert.equal((await answer("Rejected",[{op:"set",name:"width",value:6}])).ok,false);
    await coach.cancel();
    assert.equal(coach.read().context.recent.length,1);
    for(let i=0;i<7;i++)await answer("Question "+i,[]);
    assert.equal(coach.read().context.recent.length,6);
    assert.equal(coach.read().context.recent[0].question,"Question 1");
    assert.doesNotMatch(await readFile(file,"utf8"),/Private|Question|Rejected/);
    await coach.close();
    await studio.close();
    const restored=new StudioSession(file);
    await restored.restore();
    const fresh=new LearnerCoach(restored);
    assert.deepEqual(fresh.read().context.lesson,studio.snapshot().lesson);
    assert.deepEqual(fresh.read().context.recent,[]);
    assert.equal((await restored.apply({baseRevision:1,commands:[{op:"clear"}]})).ok,false);
    await fresh.close();
    await restored.close();
  }finally{await rm(dir,{recursive:true,force:true})}
});

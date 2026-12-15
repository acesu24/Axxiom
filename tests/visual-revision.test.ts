import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {LiveCoach} from "../src/runtime/live-coach.js";
import {LearnerCoach} from "../src/runtime/learner-coach.js";
import {StudioSession} from "../src/runtime/studio-session.js";
import {revise} from "../src/runtime/visual-revision.js";

const block={op:"add",object:{id:"block",label:"Block",geometry:{kind:"box",size:[1,1,1]}}};
const inspect={op:"inspect",targets:["block"]};
const draft={text:"Study the block.",commands:[{op:"clear"},block,inspect]};
const correction={op:"transform",id:"block",position:[2,0,0]};

test("edits use original indexes, preserve untouched commands and revalidate the batch",()=>{
  const edit=(edits:unknown)=>revise(JSON.stringify({edits}),draft);
  const changed=edit([{index:0,replace:[]},{index:2,replace:[correction,inspect]}]);
  assert.ok(changed.ok);
  assert.deepEqual(changed.proposal.commands.map(c=>c.op),["add","transform","inspect"]);
  assert.equal(draft.commands.length,3);
  for(const edits of [[{index:3,replace:[]}],[{index:0,replace:[]},{index:0,replace:[]}],
    [{index:2,replace:[]}],[{index:0,replace:[{op:"execute"}]}]])assert.equal(edit(edits).ok,false);
});

test("a measured obstruction informs a private patch and only the corrected scene commits",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"axiom-patch-"));
  const studio=new StudioSession(join(dir,"test.json"));
  await studio.restore();
  let count=0;
  const learner:LearnerCoach=new LearnerCoach(studio,()=>{},({id,scene})=>{
    const moved=scene.objects[0].position[0]===2;
    queueMicrotask(()=>learner.reportPreview({id,view:{
      revision:scene.revision,mode:"edit",selectedId:null,views:[{
        width:800,height:600,camera:scene.camera,objects:[{id:"block",state:"visible"}],
        inspection:{targets:["block"],action:"unchanged",before:[],
          remaining:moved?[]:[{id:"block",issue:"blocked"}],
          samples:[{id:"block",tested:8,clear:moved?8:0}]},
      }],
    }}));
    return true;
  });
  try{
    const prompts:string[]=[];
    const live=new LiveCoach(learner,studio,async prompt=>{
      prompts.push(prompt);
      assert.equal(studio.snapshot().revision,0);
      return {status:"SUCCESS",response:JSON.stringify(count++===0?draft:
        {edits:[{index:2,replace:[correction,inspect]}]})};
    });
    await live.ask("Show a block");
    for(let i=0;i<100 && learner.snapshot().pending;i++)await new Promise(r=>setTimeout(r,10));
    assert.match(prompts[1],/"tested":8/);
    assert.deepEqual(live.diagnostics().map(d=>d.stage),["review","presented"]);
    assert.equal(studio.snapshot().revision,1);
    assert.equal(studio.snapshot().objects[0].position[0],2);
  }finally{await learner.close();await studio.close();await rm(dir,{recursive:true,force:true})}
});

test("repeated malformed replies end with a simpler representation request and a specific failure",async()=>{
  const studio=new StudioSession("unused.json");
  const learner=new LearnerCoach(studio);
  const prompts:string[]=[];
  const live=new LiveCoach(learner,studio,async prompt=>{
    prompts.push(prompt);
    return {status:"SUCCESS",response:"invalid"};
  });
  await live.ask("Explain the concept");
  await new Promise(r=>setImmediate(r));
  assert.equal(prompts.length,3);
  assert.match(prompts[2],/simpler visual/);
  assert.match(learner.snapshot().failure!,/JSON/);
  assert.equal(studio.snapshot().revision,0);
});

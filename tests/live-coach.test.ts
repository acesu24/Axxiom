import test from "node:test";
import assert from "node:assert/strict";
import {VisualStream} from "../src/runtime/live-cli.js";
import {LiveCoach} from "../src/runtime/live-coach.js";
import {LearnerCoach} from "../src/runtime/learner-coach.js";
import {StudioSession} from "../src/runtime/studio-session.js";
import {setTimeout as wait} from "node:timers/promises";

const init={event:"init",init:{cwd:process.cwd(),agent:"axiom-visual",model:"gemini-4-neon-low",
  permission_mode:"request-review",tools:["finish","read_file"]}};
test("live CLI requires the configured agent and rejects tool steps, permissions and duplicate results",()=>{
  const stream=new VisualStream(process.cwd());
  assert.throws(()=>stream.accept(JSON.stringify({...init,init:{...init.init,agent:"another"}})));
  assert.equal(stream.accept(JSON.stringify(init)),true);
  for(const frame of [init,{event:"permission_request"},{event:"step_update",step_update:{step_type:"tool"}},
    {event:"result",result:{status:"ERROR",response:"invalid"}}])
    assert.throws(()=>stream.accept(JSON.stringify(frame)));
  const final=JSON.stringify({event:"result",result:{status:"SUCCESS",response:"{}",usage:{total_tokens:12}}});
  stream.accept(final);
  assert.equal(stream.answer?.usage?.total_tokens,12);
  assert.throws(()=>stream.accept(final));
});

test("live coach retries once and leaves the scene intact on malformed or rejected replies",async()=>{
  const studio=new StudioSession("unused.json");
  const learner=new LearnerCoach(studio);
  const prompts:string[]=[];
  const coach=new LiveCoach(learner,studio,async prompt=>{
    prompts.push(prompt);
    return {status:"SUCCESS",response:prompts.length===1?"bad":JSON.stringify({text:"no",commands:[]})};
  });
  await coach.ask("Explain the slope");
  await wait(10);
  assert.equal(prompts.length,2);
  assert.match(prompts[1],/Private preview rejected/);
  assert.ok(learner.snapshot().failure);
  assert.equal(studio.snapshot().revision,0);
});

test("superseded live outputs and late failures cannot change a newer reply",async()=>{
  const studio=new StudioSession("unused.json");
  const learner=new LearnerCoach(studio);
  let first:AbortSignal|undefined;
  const coach=new LiveCoach(learner,studio,async (prompt,signal)=>{
    if(!first){first=signal;await wait(25)}
    return {status:"SUCCESS",response:JSON.stringify({text:first===signal?"late":"current",commands:[]})};
  });
  const old=await coach.ask("First question");
  await coach.ask("Second question");
  await wait(40);
  await learner.fail(old.pending!.id,"obsolete");
  assert.ok(first?.aborted);
  assert.equal(learner.snapshot().reply?.text,"current");
  assert.equal(learner.snapshot().failure,undefined);
});

test("live coach retries once on a transient provider stream drop",async()=>{
  const studio=new StudioSession("unused.json");
  const learner=new LearnerCoach(studio);
  let calls=0;
  const coach=new LiveCoach(learner,studio,async()=>{
    calls++;
    if(calls===1)throw new Error("transient stream drop");
    return {status:"SUCCESS",response:JSON.stringify({text:"Recovered after drop",commands:[]})};
  });
  await coach.ask("Explain buoyancy");
  await wait(20);
  assert.equal(calls,2);
  assert.equal(learner.snapshot().reply?.text,"Recovered after drop");
  assert.equal(learner.snapshot().failure,undefined);
});

test("VisualStream permits scoped read_file only when allowReadFile is enabled and blocks all other tools",()=>{
  const stream=new VisualStream(process.cwd(),true);
  assert.equal(stream.accept(JSON.stringify(init)),true);
  assert.equal(stream.accept(JSON.stringify({event:"step_update",step_update:{step_type:"tool",tool_name:"read_file"}})),false);
  assert.equal(stream.accept(JSON.stringify({event:"step_update",step_update:{step_type:"finish"}})),false);
  assert.throws(()=>stream.accept(JSON.stringify({event:"step_update",step_update:{step_type:"tool",tool_name:"write_file"}})));
  assert.throws(()=>stream.accept(JSON.stringify({event:"step_update",step_update:{step_type:"tool",tool_name:"command"}})));
});

test("LiveCoach forwards attached problem figures and reconstruction instructions to generate",async()=>{
  const studio=new StudioSession("unused.json");
  const learner=new LearnerCoach(studio);
  let capturedPrompt="";
  let capturedAttachments:unknown;
  const coach=new LiveCoach(learner,studio,async(prompt,_signal,attachments)=>{
    capturedPrompt=prompt;
    capturedAttachments=attachments;
    return {status:"SUCCESS",response:JSON.stringify({text:"Reconstructed from attached problem sheet.",commands:[]})};
  });
  const sampleBase64=Buffer.from("fake-png-bytes-1234567890").toString("base64");
  await coach.ask({
    question:"Reconstruct this CELE beam problem",
    attachment:{name:"margallos-beam.png",mimeType:"image/png",dataBase64:sampleBase64},
  });
  await wait(20);
  assert.match(capturedPrompt,/Problem & figure reconstruction/);
  assert.ok(Array.isArray(capturedAttachments) && capturedAttachments.length===1);
  assert.equal((capturedAttachments as Array<{role?:string;name:string}>)[0].role,"problem");
  assert.equal((capturedAttachments as Array<{role?:string;name:string}>)[0].name,"margallos-beam.png");
  assert.equal(learner.snapshot().reply?.text,"Reconstructed from attached problem sheet.");
});

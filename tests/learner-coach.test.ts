import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { LearnerCoach } from "../src/runtime/learner-coach.js";
import { StudioSession } from "../src/runtime/studio-session.js";
import { createStudioServer, studioToolReceiptSchema } from "../src/runtime/studio-tools.js";
import { learnerStateSchema, type LearnerState } from "../src/shared/learner-coach.js";
import type { StudioRequest } from "../src/shared/studio.js";

const plate: StudioRequest["commands"] = [
  { op: "add", object: { id: "plate", label: "Plate", geometry: { kind: "box", size: [3, 0.1, 2] } } },
];

async function fixture(run: (studio: StudioSession, coach: LearnerCoach, states: LearnerState[]) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "axiom-learner-test-"));
  const studio = new StudioSession(join(directory, "scene.json"));
  const states: LearnerState[] = [];
  const coach = new LearnerCoach(studio, state => states.push(state));
  try {
    await studio.restore();
    await run(studio, coach, states);
  } finally {
    await coach.close();
    await studio.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("a private preview cannot outlive its turn or authorize a changed proposal",async()=>{
  await fixture(async studio=>{
    const ids:string[]=[];
    const coach=new LearnerCoach(studio,()=>{},draft=>{ids.push(draft.id);return true});
    const turnId=(await coach.ask("Show the plate")).pending!.id;
    const proposal={turnId,baseRevision:0,commands:[...plate,{op:"inspect",targets:["plate"]}],text:"First"};
    const report=(id:string,revision=1)=>coach.reportPreview({id,view:{
      revision,mode:"edit",selectedId:null,views:[{width:800,height:600,
        camera:studio.snapshot().camera,objects:[{id:"plate",state:"visible"}],
        inspection:{targets:["plate"],action:"unchanged",before:[],remaining:[],samples:[{id:"plate",tested:9,clear:9}]}
      }],
    }});
    const tick=()=>new Promise<void>(done=>setImmediate(done));
    const first=coach.preview(proposal);
    await tick();
    const second=coach.preview({...proposal,text:"Second"});
    assert.equal((await first).status,"expired");
    report(ids[0]);
    report(ids[1],99);
    assert.equal((await second).status,"unavailable");
    const third=coach.preview(proposal);
    await tick();
    report(ids[2]);
    const ready=await third;
    assert.equal(ready.status,"ready");
    assert.equal(studio.snapshot().revision,0);
    assert.equal(studio.observe().view,null);
    const pending=coach.preview({...proposal,text:"Replacement"});
    await tick();
    assert.equal((await coach.present(ready.previewId!)).ok,false);
    await coach.cancel();
    assert.equal((await pending).status,"expired");
    report(ids[3]);
    assert.equal((await coach.present(ids[3])).ok,false);
    assert.equal(studio.snapshot().revision,0);
    await coach.close();
  });
});

test("preview fails closed without a renderer and skips rendering for invalid commands",async()=>{
  await fixture(async (studio,coach)=>{
    const turnId=(await coach.ask("Review the plate")).pending!.id;
    const request={turnId,baseRevision:0,commands:[...plate,{op:"inspect",targets:["plate"]}],text:"Review"};
    assert.equal((await coach.preview({...request,commands:plate})).status,"invalid");
    const invalid=await coach.preview({...request,commands:[...request.commands,...plate]});
    assert.equal(invalid.status,"invalid");
    assert.equal(invalid.verification?.ok,false);
    assert.equal((await coach.preview(request)).status,"unavailable");
    assert.equal(studio.snapshot().revision,0);
    assert.equal(coach.snapshot().pending?.id,turnId);
  });
});

test("automatic recovery tries each permitted adjustment once and never edits the lesson",async()=>{
  await fixture(async studio=>{
    const attempts: Array<{fit?:boolean;orbit?:boolean}>=[];
    const coach=new LearnerCoach(studio,()=>{},({id,scene})=>{
      attempts.push({fit:scene.inspection?.diagram,orbit:scene.inspection?.allowOrbit});
      queueMicrotask(()=>coach.reportPreview({id,view:{
        revision:scene.revision,mode:"edit",selectedId:null,views:[{
          width:800,height:600,camera:scene.camera,
          objects:[{id:"plate",state:"visible"},{id:"wall",state:"visible"}],
          inspection:{targets:["plate"],action:"unchanged",before:[],
            remaining:[{id:"plate",issue:"partial",blocker:"wall"}],
            samples:[{id:"plate",tested:9,clear:5}]},
        }],
      }}));
      return true;
    });
    const request={turnId:(await coach.ask("Can I see the plate?")).pending!.id,baseRevision:0,
      text:"Plate",commands:[...plate,
        {op:"add",object:{id:"wall",label:"Wall",geometry:{kind:"box",size:[2,2,1]}}},
        {op:"inspect",targets:["plate"]}],recovery:{fit:true,orbit:true}};
    const before=structuredClone(request);
    const result=await coach.preview(request);
    assert.deepEqual(result.attempts.map(a=>a.strategy),["original","fit","orbit"]);
    assert.deepEqual(attempts,[{fit:undefined,orbit:undefined},{fit:true,orbit:undefined},{fit:true,orbit:true}]);
    assert.equal(result.status,"review");
    assert.equal(result.previewId,undefined);
    assert.equal(result.next.tool,"coach_preview");
    assert.match(result.next.action,/wall.*Orbit could not/);
    assert.deepEqual(request,before);
    assert.equal(studio.snapshot().revision,0);
    const stale=await coach.preview({...request,baseRevision:2});
    assert.equal(stale.next.tool,"coach_read");
    assert.equal(stale.attempts.length,0);
    await coach.close();
  });
});

test("only the current question can receive edits and concurrent replies commit once", async () => {
  await fixture(async (studio, coach, states) => {
    await assert.rejects(coach.ask("    "), /Enter a question/);
    const first = (await coach.ask(" Locate the plate. ")).pending!;
    assert.equal(first.question, "Locate the plate.");
    const cancellation = coach.cancel();
    const cancelledReply = coach.respond({ turnId: first.id, baseRevision: 0, commands: plate, text: "Here is the plate." });
    assert.equal((await cancellation).pending, null);
    assert.equal((await cancelledReply).ok, false);

    const superseded = (await coach.ask("Build the plate.")).pending!;
    const replacement = coach.ask("Show me the plate.");
    assert.equal((await coach.respond({ turnId: superseded.id, baseRevision: 0, commands: plate, text: "Here it is." })).ok, false);
    const current = (await replacement).pending!;
    const revision = studio.snapshot().revision;
    assert.equal((await coach.respond({ turnId: current.id, baseRevision: revision + 1, commands: plate, text: "Look here." })).ok, false);
    assert.equal((await coach.respond({ turnId: current.id, baseRevision: revision, commands: [
      ...plate, { op: "remove", id: "missing" },
    ], text: "Unapplied." })).ok, false);
    assert.equal(coach.snapshot().pending?.id, current.id);
    assert.deepEqual(studio.snapshot().objects, []);

    const response = { turnId: current.id, baseRevision: revision, commands: plate, text: "This is the plate." };
    const receipts = await Promise.all([coach.respond(response), coach.respond(response)]);
    assert.deepEqual(receipts.map(receipt => receipt.ok), [true, false]);
    assert.deepEqual(coach.snapshot(), {
      sequence: 5, pending: null, reply: { turnId: current.id, text: response.text, revision: 1 },
    });
    assert.deepEqual(states.map(state => state.sequence), [1, 2, 3, 4, 5]);
    assert.equal(studio.snapshot().objects[0]?.id, "plate");
  });
});

test("the learner MCP exposes read tools and responds to a question through a guarded writer", async () => {
  await fixture(async (studio, coach) => {
    const server = createStudioServer(studio, coach);
    const client = new Client({ name: "axiom-learner-test", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const catalog = await client.listTools();
      assert.deepEqual(catalog.tools.map(tool => tool.name).sort(), [
        "beam_analyze", "cele_analyze", "coach_present", "coach_preview", "coach_read", "coach_respond",
        "engine_reflect", "scene_capabilities", "scene_exec", "scene_import_mesh", "scene_inspect", "scene_measure", "scene_observe", "scene_read_snapshot", "scene_snapshot", "scene_verify", "section_analyze",
      ]);
      await coach.ask("What does a plate represent?");
      const question = await client.callTool({ name: "coach_read", arguments: {} });
      const pending = learnerStateSchema.parse(question.structuredContent).pending!;
      const reply = await client.callTool({ name: "coach_respond", arguments: {
        turnId: pending.id, baseRevision: 0, commands: [], text: "A flat structural element.",
      } });
      assert.equal(studioToolReceiptSchema.parse(reply.structuredContent).receipt.ok, true);
      assert.equal(studio.snapshot().revision, 0);
      const followup = await coach.ask("Where would the load be?");
      assert.equal(followup.reply?.text, "A flat structural element.");
      assert.equal(followup.pending?.question, "Where would the load be?");
    } finally {
      await client.close();
      await server.close();
    }
  });
});

test("particle paths are bounded and only this turn's ordered captures play", async () => {
  await fixture(async (studio, coach) => {
    const turnId = (await coach.ask("Slide the plate")).pending!.id;
    const request = {turnId, baseRevision: 0, commands: [
      ...plate,
      {op:"cue_capture", id:"initial", label:"Start", durationMs:100},
      {op:"transform", id:"plate", position:[2,0,0]},
      {op:"cue_capture", id:"end", label:"End", durationMs:1200},
    ], text:"The plate moves two units."};
    const flight = {path:[[-.7,.3],[0,.5],[.6,0]], spread:.08, durationMs:1800};
    for (const invalid of [{...flight, durationMs:100000}, {...flight, path:[[2,1],[0,0]]}, {...flight, script:"invalid"}]) {
      assert.equal((await coach.respond({...request, flight:invalid})).ok,false);
      assert.equal(studio.snapshot().revision,0);
    }
    assert.equal((await coach.respond({...request,flight})).ok,true);
    assert.deepEqual(coach.snapshot().reply?.cues,["initial","end"]);
    assert.deepEqual(coach.snapshot().reply?.flight,flight);
    const next = (await coach.ask("Explain")).pending!;
    await coach.respond({turnId:next.id, baseRevision:1, commands:[], text:"Translation."});
    assert.equal(coach.snapshot().reply?.cues,undefined);
    assert.equal(coach.snapshot().reply?.flight,undefined);
  });
});

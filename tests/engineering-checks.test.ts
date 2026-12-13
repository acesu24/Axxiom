import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {StudioSession} from "../src/runtime/studio-session.js";
import {verifyProposal} from "../src/runtime/scene-verification.js";
import {blankStudio} from "../src/shared/studio-engine.js";
import {studioRequestSchema} from "../src/shared/studio.js";

const fixture=(name:string)=>JSON.parse(readFileSync("docs/benchmarks/"+name+".json","utf8"));
const run=(commands:unknown)=>verifyProposal(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands})).report;

test("flow and diameter checks reject inconsistent pipe drawings and velocity",()=>{
  const flow=fixture("continuity");
  const model=flow.at(-1).model;
  model.checks.push({name:"converted",left:[{quantity:"Q"}],right:{value:400,unit:"L/s"}});
  assert.equal(run(flow).ok,true);
  const bad=structuredClone(flow);
  bad.at(-1).model.formulas[0].expression="Q/A*2";
  assert.equal(run(bad).check,"flow");
  const dimension=model.bindings.find((b:{id:string})=>b.id==="diameter");
  dimension.expression="0.1";
  assert.equal(run(flow).check,"bore");
});

test("signed force sums, moment products, limits and incompatible dimensions",()=>{
  const model={inputs:[{name:"force",value:5,unit:"kN"},{name:"arm",value:2000,unit:"mm"}],
    formulas:[],bindings:[],checks:[
      {name:"balance",left:[{quantity:"force"},{value:-5000,unit:"N"}],right:{value:0,unit:"N"}},
      {name:"moment",left:[{product:["force","arm"]}],right:{value:10,unit:"kN·m"}},
      {name:"maxForce",left:[{quantity:"force"}],right:{value:5,unit:"kN"},relation:"lte"}
    ]};
  const commands=[{op:"model",model}];
  assert.equal(run(commands).ok,true);
  model.checks[2].right.value=4;
  assert.equal(run(commands).check,"maxForce");
  model.checks[2].right.unit="m";
  assert.match(run(commands).message,/Incompatible units/);
  model.checks[2].right.unit="unknown";
  assert.match(run(commands).message,/Unsupported unit/);
  model.checks[2].right.unit="kN";
  model.checks[2].name="balance";
  assert.match(run(commands).message,/Duplicate/);
});

test("off-grid input keys and singular motion cannot replace the previous scene or history",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"axiom-checks-"));
  try{
    const file=join(dir,"scene.json");
    const session=new StudioSession(file);
    const first=await session.apply({baseRevision:0,commands:fixture("continuity")});
    assert.ok(first.ok);
    const saved=readFileSync(file,"utf8");
    const bridge=fixture("bridge-inputs");
    bridge.at(-1).inputTracks[0].keys=[{at:.377,value:38}];
    bridge.find((c:{op:string})=>c.op==="model").model.formulas.push({name:"bad",unit:"",expression:"1/(angle-38)"});
    const request=studioRequestSchema.parse({baseRevision:1,commands:bridge});
    const result=verifyProposal(session.snapshot(),request);
    assert.equal(result.report.ok,false);
    assert.equal(result.report.fraction,.377);
    assert.equal((await session.apply(request)).ok,false);
    assert.equal(readFileSync(file,"utf8"),saved);
    assert.deepEqual(session.snapshot(),first.scene);
    assert.match(verifyProposal(blankStudio(),request).report.message,/Stale/);
    const undo=await session.history({baseRevision:1,direction:"undo"});
    assert.ok(undo.ok);
    assert.equal(undo.scene.objects.length,0);
  }finally{await rm(dir,{recursive:true,force:true})}
});

import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, TorusGeometry } from "three";
import { applyStudioCommands, blankStudio, validateStudioScene } from "../src/shared/studio-engine.js";
import { studioRequestSchema, type StudioCamera } from "../src/shared/studio.js";
import { planView, verifyView } from "../src/shared/view-inspection.js";

const front: StudioCamera = {eye:[0,0,8],target:[0,0,0]};
function box(x=0,z=0,size=1,opacity=1) {
  const g = new Group();
  g.add(new Mesh(new BoxGeometry(size,size,size),new MeshBasicMaterial({side:DoubleSide,opacity})));
  g.position.set(x,0,z);
  return g;
}
function run(groups:Map<string,Group>,allowOrbit=false,pose=front,width=1200) {
  const camera = new PerspectiveCamera(42,width/740,.01,4200);
  const targets = ["subject"];
  const result = planView(pose,camera,groups,{targets,allowOrbit},width,740);
  camera.position.fromArray(result.pose.eye);
  camera.lookAt(...result.pose.target);
  return {...result,...verifyView(camera,groups,{targets},width,740)};
}

test("repairs offscreen, tiny and cropped targets even in portrait and keeps the requested angle",()=>{
  for(const [g,reason] of [[box(17),"outside"],[box(0,0,.08),"small"],[box(0,0,5),"clipped"]] as const) {
    const result = run(new Map([["subject",g]]),false,front,360);
    assert.ok(result.before.some(issue=>issue.issue===reason));
    assert.equal(result.action,"reframed");
    assert.deepEqual(result.issues,[]);
    assert.equal(result.pose.eye[0],result.pose.target[0]);
    assert.equal(result.pose.eye[1],result.pose.target[1]);
    assert.deepEqual(g.position.toArray(),[reason==="outside"?17:0,0,0]);
  }
});

test("a locked view reports the blocker, a permitted orbit finds a clear angle",()=>{
  const groups = new Map([["subject",box(0,-1.5)],["wall",box(0,1.5,2)]]);
  const locked = run(groups);
  assert.equal(locked.action,"unchanged");
  assert.deepEqual(locked.issues,[{id:"subject",issue:"blocked",blocker:"wall"}]);
  const moved = run(groups,true);
  assert.equal(moved.action,"orbited");
  assert.deepEqual(moved.issues,[]);
  assert.ok(moved.samples[0].clear>=5);
  assert.deepEqual(groups.get("wall")!.position.toArray(),[0,0,1.5]);
});

test("transparent context, hollow targets and deliberately hidden parts do not cause spurious moves",()=>{
  const ring = new Group();
  ring.add(new Mesh(new TorusGeometry(1,.13),new MeshBasicMaterial()));
  const groups = new Map([["subject",ring],["glass",box(0,2,3,.4)]]);
  const clear = run(groups,true);
  assert.equal(clear.action,"unchanged");
  assert.equal(clear.samples[0].clear,9);
  assert.deepEqual(clear.issues,[]);
  ring.visible = false;
  const hidden = run(groups,true);
  assert.equal(hidden.action,"unchanged");
  assert.equal(hidden.issues[0].issue,"hidden");
  assert.equal(ring.visible,false);
});

test("a fully enclosed target stays unresolved without editing or entering its enclosure",()=>{
  const result = run(new Map([["subject",box()],["casing",box(0,0,4)]]),true);
  assert.equal(result.action,"unchanged");
  assert.equal(result.issues[0].blocker,"casing");
  assert.equal(result.samples[0].clear,0);
});

test("an offscreen part inside a housing cannot be repaired by putting the eye inside the housing",()=>{
  const result = run(new Map([["subject",box(17,0,.1)],["housing",box(17,0,3)]]),true);
  assert.equal(result.action,"unchanged");
  assert.equal(result.issues[0].issue,"outside");
});

test("inspection is validated, restorable and expires on a later authored edit",()=>{
  const scene = applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands:[
    {op:"add",object:{id:"beam",label:"Beam",geometry:{kind:"box",size:[6,1,1]}}},
    {op:"inspect",targets:["beam"]},
  ]}));
  assert.deepEqual(validateStudioScene(JSON.parse(JSON.stringify(scene))),scene);
  assert.throws(()=>validateStudioScene({...scene,inspection:{targets:["beam","beam"]}}),/distinct/);
  assert.throws(()=>validateStudioScene({...scene,inspection:{targets:["missing"]}}),/existing/);
  const next = applyStudioCommands(scene,{baseRevision:1,commands:[{op:"camera",camera:front}]});
  assert.equal(next.inspection,undefined);
  assert.deepEqual(next.objects,scene.objects);
  assert.throws(()=>validateStudioScene({...scene,inspection:{targets:["beam"],overlayArrows:["beam"]}}),/arrows/);
});

test("diagram lens separates close boxes without editing geometry or accumulating zoom",()=>{
  const groups = new Map<string,Group>();
  for(let i=-2;i<=2;i++) groups.set(String(i),box(i*1.04));
  const camera=new PerspectiveCamera(42,1.5,.01,4200);
  const check={targets:["-2","2"],diagram:true};
  const result=planView(front,camera,groups,check,1200,800);
  assert.ok(result.before.some(f=>f.issue==="partial"));
  assert.ok(result.zoom>1);
  assert.equal(result.action,"reframed");
  camera.zoom=result.zoom;
  camera.updateProjectionMatrix();
  camera.position.fromArray(result.pose.eye);
  camera.lookAt(...result.pose.target);
  assert.deepEqual(verifyView(camera,groups,check,1200,800).issues,[]);
  assert.deepEqual(planView(front,camera,groups,check,1200,800),result);
  assert.equal(groups.get("2")!.position.x,2.08);
});

test("declared overlays retain partial evidence and never excuse complete blockage",()=>{
  const camera=new PerspectiveCamera(42,1.5,.01,4200);
  const groups=new Map([["surface",box()],["arrow",box(.3,1.5,.6)]]);
  const check={targets:["surface"],overlayArrows:["arrow"]};
  const partial=planView(front,camera,groups,check,1200,800);
  assert.deepEqual(partial.before,[{id:"surface",issue:"partial",blocker:"arrow",intentional:true}]);
  assert.equal(partial.action,"unchanged");
  groups.set("arrow",box(0,1.5,2));
  const blocked=planView(front,camera,groups,check,1200,800);
  assert.deepEqual(blocked.before,[{id:"surface",issue:"blocked",blocker:"arrow"}]);
});

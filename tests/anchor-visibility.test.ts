import test from "node:test";
import assert from "node:assert/strict";
import {BoxGeometry,Group,Mesh,MeshBasicMaterial,PerspectiveCamera,Vector3} from "three";
import {pinInspector} from "../src/shared/anchor-visibility.js";
import {studioRequestSchema} from "../src/shared/studio.js";
import {applyStudioCommands,blankStudio,validateStudioScene} from "../src/shared/studio-engine.js";

function fixture(size=1,opacity=1){
  const camera=new PerspectiveCamera(42,1.5,.01,100);
  camera.position.z=8;
  camera.updateMatrixWorld();
  const groups=new Map([["label",new Group()]]);
  for(const [id,w,z] of [["owner",4,0],["cover",size,2]] as const){
    const group=new Group();
    group.add(new Mesh(new BoxGeometry(w,w,.2),new MeshBasicMaterial({opacity})));
    group.position.z=z;
    group.updateMatrixWorld();
    groups.set(id,group);
  }
  return {inspect:pinInspector(camera,groups,1200,800),groups};
}

test("pins retain exact points unless surface relocation is authorized",()=>{
  const {inspect}=fixture(1,.75);
  const point=new Vector3(0,0,.1);
  assert.deepEqual(inspect("label","owner",point),{id:"label",state:"blocked",blocker:"cover"});
  const result=inspect("label","owner",point,true);
  assert.equal(result.state,"moved");
  assert.equal(result.blocker,"cover");
  assert.ok(result.point);
  assert.ok(Math.abs(result.point[2]-.1)<1e-6);
  assert.equal(inspect("label","owner",new Vector3(...result.point)).state,"clear");
  assert.deepEqual(point.toArray(),[0,0,.1]);
});

test("a covered, hidden or offscreen target never jumps to an unrelated object",()=>{
  const {inspect,groups}=fixture(6);
  assert.equal(inspect("label","owner",new Vector3(0,0,.1),true).state,"blocked");
  assert.equal(inspect("label","owner",new Vector3(30,0,0),true).state,"outside");
  groups.get("owner")!.visible=false;
  assert.equal(inspect("label","owner",new Vector3(),true).state,"unavailable");
});

test("pin requests require unique anchored notes and expire with a new edit",()=>{
  const scene=applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands:[
    {op:"add",object:{id:"box",label:"Box",geometry:{kind:"box",size:[1,1,1]}}},
    {op:"add",object:{id:"tag",label:"Tag",geometry:{kind:"note",text:"Volume",anchor:{kind:"object",id:"box",point:[0,0,0]}}}},
    {op:"inspect",targets:["box"],pins:[{id:"tag",surface:true}]}
  ]}));
  for(const ids of [["box"],["missing"],["tag","tag"]]){
    assert.throws(()=>validateStudioScene({...scene,inspection:{targets:["box"],pins:ids.map(id=>({id}))}}),/anchored/);
  }
  assert.equal(applyStudioCommands(scene,{baseRevision:1,commands:[{op:"title",title:"Later"}]}).inspection,undefined);
});

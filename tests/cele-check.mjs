// Check measured scene geometry independently of the coach's expected outputs.
import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
import {createHash} from "node:crypto";
const run=process.argv.includes("--diagram")?(process.argv.includes("--narrow")?"diagram-narrow":"diagram"):"replay";
const folder="test-results/cele-01/"+run+"/";
const sha=file=>createHash("sha256").update(read(file)).digest("hex");
const json=file=>JSON.parse(read(file));
const frozen=json("docs/benchmarks/cele-01/first-record.json");
assert.equal(sha("tests/cele-first.mjs"),frozen.coach);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+" vs "+b);
let clean=0;
for(const [index,{id,question}] of json("docs/benchmarks/cele-01/draw.json").entries()){
  let previous;
  for(const next of [false,true]){
    const file=folder+id+(next?"-next":"-first");
    const record=json(file+".json");
    const {scene,issues,prompt}=record;
    assert.equal(sha(file+".png"),record.imageSha256);
    if (run!=="replay") {
      const base=json("test-results/cele-01/replay/"+id+(next?"-next":"-first")+".json");
      assert.deepEqual(scene.objects,base.scene.objects);
      assert.deepEqual(scene.model,base.scene.model);
      assert.deepEqual(scene.camera,base.scene.camera);
      assert.equal(record.text,base.text);
      const inspection=record.readback.view.views[0].inspection;
      if (id==="MSTE1" || (id==="PSAD1" && !next)) {
        assert.equal(inspection.action,"reframed");
        assert.ok(inspection.before.length);
        assert.deepEqual(inspection.remaining,[]);
      }
      if (id==="PSAD1" && next) assert.deepEqual(inspection.remaining,
        [{id:"plate",issue:"partial",blocker:"lower",intentional:true}]);
    }
    assert.equal(prompt,next?json("docs/benchmarks/cele-01/follow.json").find(q=>q.id===id).question:question);
    for(const field of ["lost","wrong","hiddenNotes"])assert.deepEqual(issues[field],[]);
    if(!issues.remaining.length&&!issues.warnings.length)clean++;
    const obj=name=>scene.objects.find(o=>o.id===name&&o.visible);
    const g=name=>obj(name).geometry;
    const x=name=>obj(name).position[0];
    const width=name=>g(name).size[0];
    if(next){
      assert.equal(scene.revision,previous.revision+1);
      for(const o of previous.objects)assert.ok(obj(o.id));
    }
    previous=scene;
    switch(id){
      case "MSTE1":{
        const blocks=Array.from({length:5},(_,i)=>"pass"+i);
        blocks.forEach(b=>close(width(b),width("pass0")));
        if(next)blocks.push("pause");
        const total=blocks.reduce((sum,b)=>sum+width(b),0);
        close(width("pass0")/total*360,next?66:72);
        blocks.slice(1).forEach((b,i)=>assert.ok(x(b)-x(blocks[i])>(width(b)+width(blocks[i]))/2));
        break;
      }
      case "MSTE2":{
        const [, [r],[,h]]=g("pile").recipe.profile;
        close(r,next?2.7:2); close(r*r*h,12);
        close(g("height").to.point[1],h); close(g("radius").to.point[0],r);
        break;
      }
      case "HGE1":{
        const [b,d]=g("water").size;
        const length=name=>g(name).points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(...p.map((v,j)=>v-g(name).points[i][j])),0);
        close(length("contact"),6); close(b*d,4);
        if(next){close(length("surface"),b);close(length("depthBar"),b*d/b);close(length("radiusBar"),b*d/length("contact"))}
        break;
      }
      case "HGE2":{
        const litres=name=>g(name).size.reduce((v,s)=>v*s,1000/25);
        close(litres("rain"),next?1215.2:1736);
        if(next){close(litres("losses")+litres("rain"),1736);assert.ok(x("losses")-x("rain")>4)}
        break;
      }
      case "PSAD1":{
        const forces=["upper","lower"];
        const fx=name=>5*g(name).vector[0]/2.6;
        close(fx("upper")+fx("lower"),0);
        close(forces.reduce((sum,b)=>sum-obj(b).position[1]*fx(b),0),next?-5:-10);
        close(g("arm").from.point[1]-g("arm").to.point[1],next?1:2);
        break;
      }
      case "PSAD2":
        for(const name of next?["tie","thin"]:["tie"]){
          close(x(name)-width(name)/2,-2);
          close((x(name)+width(name)/2-g("datum").points[0][0])*1000/250,name==="tie"?2:4);
          close(x(name==="tie"?"load":"pull"),x(name)+width(name)/2);
        }
        break;
      default: throw Error("Unexpected case "+index);
    }
  }
}
console.log("Geometry and continuity passed. Views without inspection flags:",clean);

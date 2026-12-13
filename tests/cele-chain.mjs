import assert from "node:assert/strict";
import {warm,cold,cone,cam,check,input,calc,bind,label,note} from "./cele-first.mjs";

export const questions={
  section:"Can I look through the middle and see how the new slope compares with the original?",
  halfway:"Split it halfway up. Lift the top so I can see whether each part holds half the material.",
  equal:"Where should I cut instead so both parts have exactly the same volume?",
  restore:"Go back to the original radius but keep that equal-volume split. What changes?"
};
const hide=id=>({op:"style",id,visible:false});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+" vs "+b);
export function extend(stage,current,prior){
  assert.equal(prior.view.revision,current.revision);
  const quantities=Object.fromEntries(prior.quantities.map(q=>[q.name,q.value]));
  const m=structuredClone(current.model);
  const model={op:"model",model:m};
  const expected={volume:4*Math.PI,h:12/7.29,r:2.7};
  const answer=(text,...commands)=>({text,expected,commands});
  const both=()=>check("pile","cap");
  if(stage==="section"){
    return answer("The vertical section shows the original steep outline in cyan. The new base is wider and the peak lower. The 12.57 m³ label refers to the whole pile. The front half is hidden to expose the section.",
      cam([0,1.65,9],[0,1.3,0]),{op:"cut",id:"pile",cut:{axis:"z",keep:"negative",offset:0}},check("pile"));
  }
  if(stage==="halfway"){
    m.inputs.push(input("fraction",.5,""));
    m.formulas.push(calc("level","h*(1-fraction)","m"),calc("top","volume*fraction^3","m³"),calc("bottom","volume-top","m³"));
    m.bindings=m.bindings.filter(b=>b.id!=="volumeLabel" && b.id!=="pile");
    m.bindings.push(bind("pile","geometry.recipe.profile.1.0","r"),
      bind("pile","geometry.recipe.profile.2.0","r*fraction"),
      bind("pile","geometry.recipe.profile.2.1","level"),
      bind("pile","geometry.recipe.profile.3.1","level"),
      bind("cap","geometry.recipe.profile.1.0","r*fraction"),
      bind("cap","geometry.recipe.profile.2.1","h*fraction"),
      bind("cap","position.1","level+0.85"),
      bind("volumeLabel","geometry.anchor.point.0","-r*(1+fraction)*0.4"),
      bind("volumeLabel","geometry.anchor.point.2","r*(1+fraction)*0.3"),
      bind("volumeLabel","geometry.anchor.point.1","level/2"),
      label("volumeLabel","bottom","Base · "," m³"),
      bind("tip","geometry.anchor.point.1","h*fraction"),label("tip","top","Top · "," m³"),
      bind("levelLabel","geometry.anchor.point.0","r*fraction"),
      bind("levelLabel","geometry.anchor.point.1","level"),
      label("levelLabel","level","Cut above base · "," m",3));
    Object.assign(expected,{top:Math.PI/2,bottom:3.5*Math.PI,level:6/7.29});
    return answer("At half height, the top cone has half the radius too. Its volume scales by ½ × ½ × ½ = ⅛. The lower part keeps ⅞. The gap just separates the pieces.",
      ...["old","oldProfile","height","radius"].map(hide),
      {op:"cut",id:"pile",cut:null},
      {op:"geometry",id:"pile",geometry:{kind:"generated",recipe:{type:"revolve",solid:true,segments:48,profile:[[0,0],[2,0],[1,1],[0,1]]}}},
      cone("cap",[0,1,0],1,1,{color:cold,opacity:.85}),
      note("tip","cap",[0,1,0],"Top"),note("levelLabel","pile",[1,1,0],"Cut",warm),
      model,cam([0,2.55,9],[0,1.2,0]),both());
  }
  const ratio=Math.cbrt(.5);
  Object.assign(expected,{top:2*Math.PI,bottom:2*Math.PI,level:(1-ratio)*expected.h});
  if(stage==="equal"){
    m.inputs=m.inputs.filter(i=>i.name!=="fraction");
    m.inputs.push(input("share",.5,""));
    m.formulas.unshift(calc("fraction","share^(1/3)",""));
    return answer("To hold half the volume, the top needs ∛½ ≈ 79.37% of the full height. Cut 20.63% of the way up from the base, about "+expected.level.toFixed(3)+" m. Each piece holds 2π m³.",
      model,both());
  }
  assert.equal(stage,"restore");
  assert.equal(quantities.share,.5);
  const original=current.objects.find(o=>o.id==="oldProfile").geometry.points;
  const radius=Math.abs(original[0][0]);
  Object.assign(expected,{r:2,h:3,level:3*(1-ratio)});
  return answer("At the original 2 m radius the full height returns to 3 m. The cut rises to 0.619 m above the base. Its relative height stays at 20.63%, and both pieces still hold 2π m³ each.",
    {op:"set",name:"r",value:radius},cam([0,3.25,9],[0,1.9,0]),both());
}

// Recover volumes from the actual generating profiles rather than the coach's formulas.
export function audit(records){
  assert.equal(records.length,6);
  for(const [i,{scene,stage,commands,issues}] of records.entries()){
    assert.equal(scene.revision,records[0].scene.revision+i);
    if(i)assert.ok(commands.every(c=>!["clear","remove"].includes(c.op)));
    for(const key of ["lost","wrong","hiddenNotes"])assert.deepEqual(issues[key],[]);
    const obj=id=>scene.objects.find(o=>o.id===id);
    const profile=id=>obj(id).geometry.recipe.profile;
    const radius=i===0||i===5?2:2.7;
    const p=profile("pile");
    close(p[1][0],radius);
    if(i<3){
      close(Math.PI*p[1][0]**2*p[2][1]/3,4*Math.PI);
      assert.equal(obj("oldProfile")?.visible,i>0?true:undefined);
      if(i===2)assert.deepEqual(obj("pile").cut,{axis:"z",keep:"negative",offset:0});
      continue;
    }
    assert.equal(obj("pile").cut,null);
    const [, [r],[,height]]=profile("cap");
    const [,level]=p[2];
    close(p[3][1],level);close(p[2][0],r);
    close(level+height,12/radius**2);
    close(r/height,radius/(level+height));
    close(obj("cap").position[1]-level,.85);
    const [x,y,z]=obj("volumeLabel").geometry.anchor.point;
    close(Math.hypot(x,z),radius+(r-radius)*y/level);
    assert.ok(z>0 && y>0 && y<level);
    const top=Math.PI*r*r*height/3;
    const base=Math.PI*level*(radius**2+radius*r+r*r)/3;
    close(top+base,4*Math.PI);close(top/base,stage==="halfway"?1/7:1);
    for(const [id,value,digits] of [["tip",top,2],["volumeLabel",base,2],["levelLabel",level,3]]){
      assert.ok(obj(id).visible && obj(id).geometry.text.includes(value.toFixed(digits)));
    }
    for(const id of ["old","oldProfile","height","radius"])assert.equal(obj(id).visible,false);
  }
}

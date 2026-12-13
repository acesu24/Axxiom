import {evaluateModel} from "./parameters.js";
import {CheckFailure} from "./engineering-checks.js";
import type {StudioCommand,StudioScene,StudioStage} from "./studio.js";

type Plan=NonNullable<Extract<StudioCommand,{op:"lesson"}>["lesson"]>;
type Lesson=NonNullable<StudioScene["lesson"]>;

function values(stage:StudioStage){
  return new Map((stage.model?evaluateModel(stage.model).quantities:[]).map(q=>[q.name,q]));
}

export function captureLesson(plan:Plan,stage:StudioStage):Lesson{
  const quantities=values(stage);
  const hold=(plan.hold??[]).map(name=>{
    const q=quantities.get(name);
    if(!q)throw new CheckFailure(name,"Cannot hold a missing lesson quantity.");
    return q;
  });
  return {...plan,hold};
}

export function verifyLesson(lesson:Lesson,stage:StudioStage,baseline?:StudioStage){
  const quantities=values(stage);
  const distinct=(keys:string[])=>{
    if(new Set(keys).size!==keys.length)throw new Error("Lesson references must be distinct within each list.");
  };
  distinct(lesson.focus.map(f=>f.id));
  distinct(lesson.hold.map(q=>q.name));
  distinct(lesson.checks??[]);
  for(const {id,role} of lesson.focus){
    if(!stage.objects.some(o=>o.id===id))throw new CheckFailure(id,"Missing lesson object ("+role+").");
  }
  for(const q of lesson.hold){
    const actual=quantities.get(q.name);
    if(!actual || actual.unit!==q.unit || Math.abs(q.value-actual.value)>1e-9*Math.max(1,Math.abs(q.value)))
      throw new CheckFailure(q.name,"Lesson requires "+q.value+" "+q.unit+". Found "+
        (actual?actual.value+" "+actual.unit:"no quantity")+". Preserve it or explicitly revise the lesson.");
  }
  for(const name of lesson.checks??[]){
    const check=stage.model?.checks?.find(c=>c.name===name);
    if(!check)throw new CheckFailure(name,"Required lesson check is missing.");
    if(baseline && JSON.stringify(check)!==JSON.stringify(baseline.model?.checks?.find(c=>c.name===name)))
      throw new CheckFailure(name,"Required lesson check changed. Preserve its definition or revise the lesson.");
  }
}

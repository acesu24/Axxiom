import { Box3, Group, Line, Matrix4, Mesh, PerspectiveCamera, Points, Raycaster, Vector3 } from "three";
import type { StudioCamera, StudioScene } from "./studio.js";
import type { StudioViewport } from "./studio-observation.js";

type Check = NonNullable<StudioScene["inspection"]>;
type Report = NonNullable<StudioViewport["inspection"]>;
type Finding = Report["before"][number];
type Subject = { id:string; bounds:Box3; sites:Vector3[] };
type Groups = ReadonlyMap<string,Group>;

export function framingRisk(width:number,height:number) {
  return Math.min(65,Math.min(width,height)*.085);
}

// Sample triangle interiors, line midpoints and actual particle positions.
// A ray through the bounding box center alone can pass through a hollow part.
function subject(id:string, group?:Group):Subject {
  const bounds = new Box3(), sites:Vector3[] = [];
  if (!group?.visible) return {id,bounds,sites};
  bounds.setFromObject(group,true);
  group.traverseVisible(node=>{
    if (node.userData.decoration || !(node instanceof Mesh || node instanceof Line || node instanceof Points)) return;
    const pos = node.geometry.getAttribute("position");
    const index = node.geometry.index;
    const stride = node instanceof Mesh ? 3 : node instanceof Points ? 1 : 2;
    const count = Math.floor((index?.count ?? pos.count)/stride);
    const n = Math.min(count,9-sites.length);
    for(let i=0;i<n;i++) {
      const base = Math.floor((i+.5)*count/n)*stride;
      const site = new Vector3();
      for(let k=base;k<base+stride;k++)
        site.add(new Vector3().fromBufferAttribute(pos,index?.getX(k) ?? k));
      sites.push(site.divideScalar(stride).applyMatrix4(node.matrixWorld));
    }
  });
  return {id,bounds,sites};
}

function corners(box:Box3) {
  const {min,max}=box;
  return Array.from({length:8},(_,i)=>new Vector3(i&1?max.x:min.x,i&2?max.y:min.y,i&4?max.z:min.z));
}

function evaluate(camera:PerspectiveCamera, subjects:Subject[], groups:Groups, width:number,height:number,
  arrows:readonly string[] = []) {
  camera.updateMatrixWorld();
  const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const issues:Finding[] = [];
  const footprints = new Map<string,Box3>();
  const samples:Report["samples"] = [];
  const blockers = new Map<string,Mesh[]>();
  for (const [id,group] of groups) {
    if (!group.visible) continue;
    const meshes:Mesh[] = [];
    group.traverseVisible(child=>{
      if(child instanceof Mesh && !child.userData.decoration && !Array.isArray(child.material) &&
         child.material.visible && child.material.colorWrite && child.material.opacity>=.999) meshes.push(child);
    });
    if (meshes.length) blockers.set(id,meshes);
  }
  const ray = new Raycaster();
  let score = 0;
  for(const {id,bounds,sites} of subjects) {
    const sample = {id,clear:0,tested:0};
    samples.push(sample);
    if(bounds.isEmpty()) {
      issues.push({id,issue:groups.get(id)?.visible?"unconfirmed":"hidden"});
      continue;
    }
    const viewBox = bounds.clone().applyMatrix4(camera.matrixWorldInverse);
    const screen = bounds.clone().applyMatrix4(projection);
    footprints.set(id,screen);
    const entirelyOutside = !screen.intersectsBox(new Box3(new Vector3(-1,-1,-1),new Vector3(1,1,1)));
    if(viewBox.min.z >= -camera.near || (entirelyOutside && viewBox.max.z < -camera.near)) {
      issues.push({id,issue:"outside"}); score+=100; continue;
    }
    if(viewBox.max.z >= -camera.near || Math.max(...screen.max.toArray(),...screen.min.toArray().map(x=>-x))>1) {
      issues.push({id,issue:"clipped"}); score+=60;
    } else {
      const extent = screen.getSize(new Vector3());
      const size = Math.max(extent.x*width,extent.y*height)/2;
      if(size<framingRisk(width,height)) { issues.push({id,issue:"small"}); score+=15; }
    }
    const obstructed = new Map<string,number>();
    for(const site of sites) {
      const p = site.clone().applyMatrix4(projection);
      if(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>1) continue;
      sample.tested++;
      const direction = site.clone().sub(camera.position);
      ray.far = direction.length()-1e-5;
      ray.near = camera.near;
      ray.set(camera.position,direction.normalize());
      let blockedBy:string|undefined;
      for(const [other,meshes] of blockers) {
        if(other===id) continue;
        const hit = ray.intersectObjects(meshes,false)[0];
        if(hit && hit.distance<ray.far) { ray.far=hit.distance; blockedBy=other; }
      }
      if(blockedBy) obstructed.set(blockedBy,(obstructed.get(blockedBy)??0)+1);
      else sample.clear++;
    }
    if(!sample.tested) { issues.push({id,issue:"unconfirmed"}); score+=10; }
    else if(sample.clear<sample.tested) {
      const blocker = [...obstructed].sort((a,b)=>b[1]-a[1])[0][0];
      const intentional = sample.clear>0 && (
        [...obstructed.keys()].every(other=>arrows.includes(other)) ||
        (arrows.includes(id) && sample.clear*2>=sample.tested)
      );
      issues.push({id,issue:sample.clear?"partial":"blocked",blocker,...(intentional && {intentional:true as const})});
      if (!intentional) score+=40*(1-sample.clear/sample.tested);
    }
  }
  return {issues,samples,score,footprints};
}

export function verifyView(camera:PerspectiveCamera, groups:Groups, check:Check, width:number,height:number) {
  return evaluate(camera,check.targets.map(id=>subject(id,groups.get(id))),groups,width,height,check.overlayArrows);
}

export function planView(pose:StudioCamera, camera:PerspectiveCamera, groups:Groups, check:Check,
  width:number,height:number) {
  for (const group of groups.values()) group.updateWorldMatrix(true,true);
  const probe = camera.clone();
  probe.zoom = 1;
  probe.updateProjectionMatrix();
  let zoom = 1;
  probe.position.fromArray(pose.eye);
  probe.lookAt(...pose.target);
  const subjects = check.targets.map(id=>subject(id,groups.get(id)));
  const initial = evaluate(probe,subjects,groups,width,height,check.overlayArrows);
  let best = initial.score;
  let action:Report["action"] = "unchanged";
  let result = pose;
  const bounds = new Box3();
  for(const item of subjects) bounds.union(item.bounds);
  // Preserve surrounding geometry when a small detail needs magnification.
  if (check.diagram && best>0) {
    for (const group of groups.values()) if (group.visible) bounds.expandByObject(group,true);
  }
  if(!bounds.isEmpty() && best>0) {
    const center = bounds.getCenter(new Vector3());
    const direction = probe.position.clone().sub(new Vector3(...pose.target)).normalize();
    const up = new Vector3(0,1,0);
    const side = new Vector3().crossVectors(direction,Math.abs(direction.y)>.97 ? new Vector3(1,0,0):up).normalize();
    const horizontal = new Vector3().crossVectors(direction,side).normalize();
    const moves:[Vector3,number][] = [[horizontal,0]];
    if (check.allowOrbit) {
      for(const angle of [.45,-.45,.82,-.82,1.35,-1.35,2.05,-2.05]) moves.push([horizontal,angle],[side,angle]);
    }
    const blocked = initial.issues.filter(issue=>issue.blocker && !issue.intentional);
    const blockerBounds = new Map<string,Box3>();
    if (check.diagram) for (const {blocker} of blocked) {
      const group = blocker && groups.get(blocker);
      if (group && blocker) blockerBounds.set(blocker,new Box3().setFromObject(group,true));
    }
    const obstacles:Box3[] = [];
    for (const [id,group] of groups) {
      if(!check.diagram && check.targets.includes(id)) continue;
      group.traverseVisible(node=>{
        if (node instanceof Mesh && !node.userData.decoration && !Array.isArray(node.material) &&
            node.material.visible && node.material.colorWrite && node.material.opacity>=.999)
          obstacles.push(new Box3().setFromObject(node));
      });
    }
    // A longer lens and proportionally greater distance reduce perspective
    // overlap without moving the diagram or changing any measured length.
    const lenses = check.diagram && blocked.length ? [1,2,4,8] : [1];
    const fills=check.diagram && initial.issues.some(i=>i.issue==="small") ? [.72,.9] : [.72];
    for(const [axis,angle,lens,fill] of moves.flatMap(move=>lenses.flatMap(lens=>fills.map(fill=>[...move,lens,fill] as const)))) {
      probe.zoom = lens;
      probe.updateProjectionMatrix();
      const back = direction.clone().applyAxisAngle(axis,angle);
      probe.position.copy(center).add(back);
      probe.lookAt(center);
      const inverse = probe.quaternion.clone().invert();
      const tan = Math.tan(probe.fov*Math.PI/360)/lens;
      let distance = .06;
      for(const point of corners(bounds)) {
        const p = point.sub(center).applyQuaternion(inverse);
        distance = Math.max(distance,p.z+Math.max(Math.abs(p.x)/probe.aspect,Math.abs(p.y))/(tan*fill)+.02);
      }
      probe.position.copy(center).addScaledVector(back,distance);
      if (distance>1000 || [...center.toArray(),...probe.position.toArray()].some(v=>Math.abs(v)>1000)) continue;
      // A fit must not fake visibility by moving through a nearer opaque object.
      if (blocked.length) {
        const priorDistance = new Vector3(...pose.eye).distanceTo(center);
        if (priorDistance>distance) probe.position.copy(center).addScaledVector(back,priorDistance);
      }
      if(probe.position.distanceTo(center)>1000 || probe.position.toArray().some(v=>Math.abs(v)>1000)) continue;
      if (obstacles.some(box=>box.containsPoint(probe.position))) continue;
      const candidate = evaluate(probe,subjects,groups,width,height,check.overlayArrows);
      // When a previously occluding pair has clear rays but their projected
      // bounds still touch, favor a small gap if an alternative offers one.
      for(const {id,blocker} of blocked) {
        const a = candidate.footprints.get(id);
        const b = candidate.footprints.get(blocker!) ?? blockerBounds.get(blocker!)?.clone()
          .applyMatrix4(new Matrix4().multiplyMatrices(probe.projectionMatrix,probe.matrixWorldInverse));
        if (!a || !b) continue;
        const gap = Math.max(
          Math.max(a.min.x-b.max.x,b.min.x-a.max.x)*width/2,
          Math.max(a.min.y-b.max.y,b.min.y-a.max.y)*height/2);
        if(gap<12) candidate.score+=check.diagram ? Math.min(.5,(12-gap)/48) : .5;
      }
      const regressed = candidate.issues.some(i=>i.issue==="outside" || i.issue==="clipped" ||
        (i.blocker && !i.intentional && !blocked.some(prev=>prev.id===i.id &&
          (i.issue!=="blocked" || prev.issue==="blocked"))) ||
        (check.diagram && i.issue==="small" && !initial.issues.some(prev=>prev.id===i.id && prev.issue==="small")));
      if(candidate.score < best && !regressed) {
        best = candidate.score;
        zoom = lens;
        action = angle ? "orbited" : "reframed";
        result = {eye:probe.position.toArray(),target:center.toArray()};
      }
      if(best===0) break;
    }
  }
  return {pose:result,action,before:initial.issues,zoom};
}

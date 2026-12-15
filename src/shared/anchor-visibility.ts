import {Group,Mesh,PerspectiveCamera,Raycaster,Vector2,Vector3} from "three";
import type {StudioViewport} from "./studio-observation.js";

type Report = NonNullable<NonNullable<StudioViewport["inspection"]>["pins"]>[number];

// Inspect only on settled frames. Search in screen space so a replacement
// is both near the original leader and the frontmost hit on the same object.
export function pinInspector(camera:PerspectiveCamera, groups:ReadonlyMap<string,Group>,width:number,height:number) {
  const surfaces:Mesh[]=[];
  const owners=new Map<Mesh,string>();
  for(const [id,g] of groups) g.traverseVisible(node=>{
    if(node instanceof Mesh && !node.userData.decoration && !Array.isArray(node.material)
      && node.material.visible && node.material.colorWrite && node.material.opacity>=.5){
      owners.set(node,id);
      surfaces.push(node);
    }
  });
  const ray=new Raycaster();
  function first(x:number,y:number) {
    ray.setFromCamera(new Vector2(x,y),camera);
    const depth=ray.ray.direction.dot(camera.getWorldDirection(new Vector3()));
    ray.near=camera.near/depth;
    ray.far=camera.far/depth;
    return ray.intersectObjects(surfaces,false)[0];
  }
  return (id:string,owner:string,point:Vector3,surface=false):Report=>{
    if(!groups.get(owner)?.visible || !groups.get(id)?.visible) return {id,state:"unavailable"};
    const p=point.clone().project(camera);
    if(!p.toArray().every(v=>Math.abs(v)<=1))return {id,state:"outside"};
    const hit=first(p.x,p.y);
    const distance=camera.position.distanceTo(point);
    if(!hit || hit.distance>=distance-Math.max(1e-5,distance*1e-6))return {id,state:"clear"};
    const blocker=owners.get(hit.object as Mesh)!;
    if(surface){
      const moved=(v:Vector3):Report=>({id,state:"moved",blocker,point:v.toArray()});
      if(blocker===owner)return moved(hit.point);
      const scale=Math.min(width,height);
      let fallback:Vector3|undefined;
      for(const radius of [.025,.06,.12,.21,.32]) {
        for(let i=0;i<8;i++){
          const angle=i*Math.PI/4;
          const x=p.x+Math.sin(angle)*radius*scale*2/width;
          const y=p.y-Math.cos(angle)*radius*scale*2/height;
          if(Math.abs(x)>.97 || Math.abs(y)>.97)continue;
          const candidate=first(x,y);
          if(!candidate || owners.get(candidate.object as Mesh)!==owner)continue;
          fallback??=candidate.point;
          // Leave room for the circular marker, not just its centre.
          const clear=[[16/width,0],[-16/width,0],[0,16/height],[0,-16/height]].every(([dx,dy])=>{
            const neighbor=first(x+dx,y+dy);
            return neighbor && owners.get(neighbor.object as Mesh)===owner;
          });
          if(clear)return moved(candidate.point);
        }
      }
      if(fallback)return moved(fallback);
    }
    return {id,state:"blocked",blocker};
  };
}

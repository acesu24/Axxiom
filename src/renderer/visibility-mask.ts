import * as THREE from "three";
import type { StudioViewport } from "../shared/studio-observation";

type Mask = NonNullable<NonNullable<StudioViewport["inspection"]>["raster"]>;

// A small depth-tested ID pass. Reuse geometry and world transforms but never
// replace the learner's scene materials. Only aggregate counts leave the renderer.
export function visiblePixels(renderer:THREE.WebGLRenderer, camera:THREE.PerspectiveCamera,
  groups:ReadonlyMap<string,THREE.Group>, targets:string[], partial:string[]=[]):Mask|undefined {
  const width = Math.min(256,Math.max(1,Math.round(256*camera.aspect)));
  const height = Math.min(256,Math.max(1,Math.round(256/camera.aspect)));
  const visible = new Set<string>();
  const scene = new THREE.Scene();
  const materials = Array.from({length:targets.length+1},(_,i)=>new THREE.MeshBasicMaterial({
    color:new THREE.Color(i/255,0,0),side:THREE.DoubleSide,toneMapped:false,fog:false,
  }));
  // A dimension endpoint or diagram marker can be subpixel. Measure
  // the dimension segments and actual plotted trace, excluding the grid.
  const lines=new Map<number,THREE.LineBasicMaterial>();
  const prior = renderer.getRenderTarget();
  const target = new THREE.WebGLRenderTarget(width,height,{depthBuffer:true});
  try {
    for (const [id,group] of groups) {
      const code = targets.indexOf(id)+1;
      group.traverseVisible(child=>{
        const dimension=code && group.userData.dimension && child instanceof THREE.LineSegments;
        const trace=code && child.userData.trace && child instanceof THREE.Line;
        if (!(child instanceof THREE.Mesh || dimension || trace) || child.userData.decoration || Array.isArray(child.material)) return;
        const material = child.material;
        if (!material.visible || !material.colorWrite || material.opacity<=0 ||
            (material.opacity<.999 && !partial.includes(id))) return;
        if((dimension || trace) && !lines.has(code))lines.set(code,new THREE.LineBasicMaterial({
          color:materials[code].color,toneMapped:false,fog:false,
        }));
        const proxy=dimension?new THREE.LineSegments(child.geometry,lines.get(code)):
          trace?new THREE.Line(child.geometry,lines.get(code)):
          new THREE.Mesh(child.geometry,materials[code]);
        proxy.matrixAutoUpdate = false;
        proxy.matrix.copy(child.matrixWorld);
        proxy.userData={id,opaque:material.opacity>=.999};
        proxy.visible=proxy.userData.opaque;
        scene.add(proxy);
        if (code && proxy.visible) visible.add(id);
      });
    }
    if(!visible.size && !partial.length) return;
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    const data = new Uint8Array(width*height*4);
    renderer.readRenderTargetPixels(target,0,0,width,height,data);
    const counts = new Uint32Array(materials.length);
    for(let i=0;i<data.length;i+=4) if(data[i]<counts.length) counts[data[i]]++;
    const coverage=targets.flatMap((id,i)=>visible.has(id)?[{id,pixels:counts[i+1]}]:[]);
    // Some ray samples lie on an edge shared with an adjacent part. Compare
    // the target silhouette alone and with opaque context, even for glass.
    const silhouettes:NonNullable<Mask["silhouettes"]>=[];
    for(const id of new Set(partial)){
      const code=targets.indexOf(id)+1;
      if(!code)continue;
      const count=(context:boolean)=>{
        for(const proxy of scene.children)
          proxy.visible=proxy.userData.id===id || (context && proxy.userData.opaque);
        renderer.clear();
        renderer.render(scene,camera);
        renderer.readRenderTargetPixels(target,0,0,width,height,data);
        let pixels=0;
        for(let i=0;i<data.length;i+=4)if(data[i]===code)pixels++;
        return pixels;
      };
      const total=count(false);
      const shown=visible.has(id)?counts[code]:count(true);
      if(total>0 || shown>0)silhouettes.push({id,total:Math.max(total,shown),shown});
    }
    return {width,height,coverage,...(silhouettes.length && {silhouettes})};
  } finally {
    renderer.setRenderTarget(prior);
    target.dispose();
    for(const m of materials) m.dispose();
    for(const m of lines.values())m.dispose();
  }
}

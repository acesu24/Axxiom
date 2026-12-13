import * as THREE from "three";
import type { StudioViewport } from "../shared/studio-observation";

type Mask = NonNullable<NonNullable<StudioViewport["inspection"]>["raster"]>;

// A small depth-tested ID pass. Reuse geometry and world transforms but never
// replace the learner's scene materials. Only aggregate counts leave the renderer.
export function visiblePixels(renderer:THREE.WebGLRenderer, camera:THREE.PerspectiveCamera,
  groups:ReadonlyMap<string,THREE.Group>, targets:string[]):Mask|undefined {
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
        if (!material.visible || !material.colorWrite || material.opacity<.999) return;
        if((dimension || trace) && !lines.has(code))lines.set(code,new THREE.LineBasicMaterial({
          color:materials[code].color,toneMapped:false,fog:false,
        }));
        const proxy=dimension?new THREE.LineSegments(child.geometry,lines.get(code)):
          trace?new THREE.Line(child.geometry,lines.get(code)):
          new THREE.Mesh(child.geometry,materials[code]);
        proxy.matrixAutoUpdate = false;
        proxy.matrix.copy(child.matrixWorld);
        scene.add(proxy);
        if (code) visible.add(id);
      });
    }
    if(!visible.size) return;
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    const data = new Uint8Array(width*height*4);
    renderer.readRenderTargetPixels(target,0,0,width,height,data);
    const counts = new Uint32Array(materials.length);
    for(let i=0;i<data.length;i+=4) if(data[i]<counts.length) counts[data[i]]++;
    return {width,height,coverage:targets.flatMap((id,i)=>visible.has(id)?[{id,pixels:counts[i+1]}]:[])};
  } finally {
    renderer.setRenderTarget(prior);
    target.dispose();
    for(const m of materials) m.dispose();
    for(const m of lines.values())m.dispose();
  }
}

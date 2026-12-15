import * as THREE from "three";

// A recessed base joins the shaft inside the tip. A regular rim keeps
// the silhouette clean as the camera rotates around the vector.
export function vectorGlyph(length:number){
  const head=Math.min(.25*length,.34*Math.sqrt(length),.58);
  // Give short arrows a wider profile so they survive a distant view.
  const compact = Math.max(0, 1 - length / 2);
  const radius=head*(.081+.06*compact);
  const neck=length-head*.58;
  const shaft=new THREE.CylinderGeometry(radius,radius*.82,neck,20);
  const vertices:number[]=[];
  const rim=(i:number)=>{
    const angle=i*Math.PI/6;
    const r=head*(.315+.16*compact);
    return [r*Math.cos(angle),-head,r*Math.sin(angle)];
  };
  for(let i=0;i<12;i++){
    const a=rim(i),b=rim(i+1);
    vertices.push(0,0,0,...b,...a, 0,-head*.61,0,...a,...b);
  }
  const tip=new THREE.BufferGeometry();
  tip.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  tip.computeVertexNormals();
  tip.userData.vectorTip=true;
  return {shaft,tip,neck};
}

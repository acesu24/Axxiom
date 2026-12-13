import * as THREE from "three";
import type {Generated} from "../shared/procedural";
import type {StudioScene} from "../shared/studio";

type Field=NonNullable<Generated["field"]>;
const format=new Intl.NumberFormat("en",{maximumSignificantDigits:5,useGrouping:false});

function palette({min,max}:Field):[number,string][]{
  if(min<0 && max>0){
    const zero=-min/(max-min);
    return [[0,"#ff9159"],[zero*.55,"#cf7950"],[zero,"#183453"],
      [zero+(1-zero)*.55,"#219cbd"],[1,"#8bfbff"]];
  }
  return [[0,"#102039"],[.33,"#174e85"],[.62,"#068197"],[.84,"#4cad9c"],[1,"#c37e37"]];
}

// Interpolate the scalar across triangles before looking up its colour.
// Blending vertex colours directly would erase neutral bands on coarse meshes.
export function fieldMesh(geometry:THREE.BufferGeometry,values:number[],field:Field){
  const canvas=document.createElement("canvas");
  canvas.width=512;
  canvas.height=1;
  const ctx=canvas.getContext("2d")!;
  const ramp=ctx.createLinearGradient(0,0,512,0);
  for(const [stop,color] of palette(field))ramp.addColorStop(stop,color);
  ctx.fillStyle=ramp;
  ctx.fillRect(0,0,512,1);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.generateMipmaps=false;
  map.minFilter=THREE.LinearFilter;
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,map});
  material.addEventListener("dispose",()=>map.dispose());
  const uv=new Float32Array(values.length*2);
  values.forEach((v,i)=>{uv[i*2]=(v-field.min)/(field.max-field.min);uv[i*2+1]=.5});
  geometry.setAttribute("uv",new THREE.BufferAttribute(uv,2));
  const mesh=new THREE.Mesh(geometry,material);
  mesh.userData.field=field;
  return mesh;
}

export class FieldView{
  private legends=document.createElement("div");
  private tip=document.createElement("div");
  private key="";
  private meshes:THREE.Mesh[]=[];
  constructor(labels:HTMLElement){
    this.legends.className="field-legends";
    this.tip.className="field-tip";
    this.clear();
    labels.append(this.legends,this.tip);
  }
  clear=()=>{this.tip.hidden=true};
  update(scene:StudioScene,entries:Map<string,{group:THREE.Group}>){
    this.clear();
    this.meshes=[];
    const fields=new Map<string,Field>();
    for(const {id,geometry} of scene.objects){
      if(geometry.kind!=="generated" || !geometry.field || !entries.get(id)?.group.visible)continue;
      const {label,unit,min,max,factor,displacement}=geometry.field;
      const scale=JSON.stringify([label,unit,min,max]);
      const existing=fields.get(scale);
      if(!existing || !existing.displacement)fields.set(scale,geometry.field);
      else if(displacement && (factor??1)!==(existing.factor??1))
        fields.set(scale+"-"+(factor??1),geometry.field);
    }
    if(fields.size)for(const {group} of entries.values())group.traverseVisible(o=>{
      if(o instanceof THREE.Mesh && !o.userData.decoration && o.material.colorWrite && o.material.opacity>0)
        this.meshes.push(o);
    });
    const key=JSON.stringify([...fields.keys()]);
    if(this.key===key)return;
    this.key=key;
    this.legends.replaceChildren();
    for(const field of fields.values()){
      const row=document.createElement("div"),bar=document.createElement("i");
      const stops=palette(field);
      bar.style.background="linear-gradient(90deg,"+stops.map(([n,c])=>c+" "+100*n+"%").join(",")+")";
      if(field.min<0 && field.max>0){
        const zero=document.createElement("b");
        zero.style.left=(-100*field.min/(field.max-field.min))+"%";
        bar.append(zero);
      }
      const header=document.createElement("strong");
      header.textContent=field.label+" ("+field.unit+")";
      row.append(header,format.format(field.min),bar,format.format(field.max));
      if(field.displacement)row.append("  ·  deformation ×"+(field.factor??1));
      this.legends.append(row);
    }
  }
  move(event:PointerEvent,canvas:HTMLCanvasElement,camera:THREE.Camera){
    if(!this.meshes.length)return;
    this.clear();
    const rect=canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
    const ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x*2/rect.width-1,1-y*2/rect.height),camera);
    const hit=ray.intersectObjects(this.meshes,false)[0];
    const field:Field|undefined=hit?.object.userData.field;
    if(!field || !hit.uv)return;
    const value=field.min+hit.uv.x*(field.max-field.min);
    this.tip.textContent=field.label+" ≈ "+format.format(value)+" "+field.unit;
    this.tip.hidden=false;
    this.tip.style.left=Math.max(0,Math.min(rect.width-this.tip.offsetWidth,x+14))+"px";
    this.tip.style.top=Math.max(0,y-this.tip.offsetHeight-10)+"px";
  }
  dispose(){this.legends.remove();this.tip.remove();this.meshes=[]}
}

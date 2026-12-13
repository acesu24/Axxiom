import * as THREE from "three";
import type {StudioScene,StudioGeometry} from "../shared/studio";
import {plotReading} from "../shared/studio-drawing";

type Plot=Extract<StudioGeometry,{kind:"plot"}>;
type Panel={plot:Plot,group:THREE.Group,color:string};
const format=new Intl.NumberFormat("en",{maximumSignificantDigits:5,useGrouping:false});
const plane=new THREE.Plane(new THREE.Vector3(0,0,1),0);

export class PlotProbe {
  private root=document.createElement("div");
  private panels:Panel[]=[];
  constructor(labels:HTMLElement){
    this.root.className="plot-probe";
    labels.append(this.root);
  }
  clear=()=>{this.root.replaceChildren()};
  dispose(){this.root.remove()}
  update(scene:StudioScene,entries:Map<string,{group:THREE.Group}>){
    this.clear();
    this.panels=[];
    for(const o of scene.objects){
      const group=entries.get(o.id)?.group;
      if(o.geometry.kind==="plot" && o.geometry.diagram && group?.visible)
        this.panels.push({plot:o.geometry,group,color:o.color});
    }
  }
  move(event:PointerEvent,canvas:HTMLCanvasElement,camera:THREE.Camera){
    if(!this.panels.length)return;
    this.clear();
    const {left,top,width,height}=canvas.getBoundingClientRect();
    const ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(2*(event.clientX-left)/width-1,1-2*(event.clientY-top)/height),camera);
    for(const panel of this.panels){
      const {plot,group}=panel;
      const local=ray.ray.clone().applyMatrix4(group.matrixWorld.clone().invert());
      const hit=local.intersectPlane(plane,new THREE.Vector3());
      if(!hit || hit.x<0 || hit.y<0 || hit.x>plot.width || hit.y>plot.height)continue;
      const axis=plot.x;
      let x=axis.min+(axis.max-axis.min)*hit.x/plot.width;
      const linked=this.panels.filter(p=>p.plot.x.label===axis.label && p.plot.x.unit===axis.unit &&
        p.plot.x.min===axis.min && p.plot.x.max===axis.max);
      const project=(p:Panel,x:number,y:number)=>{
        const v=new THREE.Vector3((x-axis.min)*p.plot.width/(axis.max-axis.min),y,0)
          .applyMatrix4(p.group.matrixWorld).project(camera);
        return {x:(1+v.x)*width/2,y:(1-v.y)*height/2,z:v.z};
      };
      // Snap within five screen pixels of a discontinuity, including supports.
      let nearest=5;
      for(const p of linked)for(const [i,[station]] of p.plot.points.entries()){
        if(!i || station!==p.plot.points[i-1][0])continue;
        const point=project(panel,station,hit.y);
        const distance=Math.hypot(event.clientX-left-point.x,event.clientY-top-point.y);
        if(distance<nearest){nearest=distance;x=station}
      }
      const box=document.createElement("div");
      box.className="probe-values";
      box.textContent=axis.label+" "+format.format(x)+" "+axis.unit;
      for(const p of linked){
        const values=plotReading(p.plot,x);
        if(!values.length)continue;
        const a=project(p,x,0),b=project(p,x,p.plot.height);
        if(Math.abs(a.z)>1 || Math.abs(b.z)>1)continue;
        const guide=document.createElement("div");
        guide.className="probe-line";
        guide.style.left=a.x+"px";
        guide.style.top=a.y+"px";
        guide.style.width=Math.hypot(b.x-a.x,b.y-a.y)+"px";
        guide.style.transform="rotate("+Math.atan2(b.y-a.y,b.x-a.x)+"rad)";
        this.root.append(guide);
        const text=document.createElement("span");
        text.style.color=p.color;
        text.textContent=p.plot.y.label+" ≈ "+values.map(v=>format.format(v)).join(" → ")+" "+p.plot.y.unit;
        box.append(text);
      }
      if(box.children.length){
        this.root.append(box);
        // Prefer the side margin when a centred readout would hide a label or handle.
        const initial=box.getBoundingClientRect();
        const obstacles=canvas.parentElement?.querySelectorAll(".studio-note-label:not([hidden]),.drag-handle:not([hidden])")??[];
        const conflict=Array.from(obstacles).some(el=>{
          const r=el.getBoundingClientRect();
          return initial.left<r.right && initial.right>r.left && initial.top<r.bottom && initial.bottom>r.top;
        });
        if(conflict){
          box.style.top="auto";
          box.style.bottom=".2rem";
          if(width>=980){
            box.classList.add("probe-side");
            if(event.clientX-left>width/2){box.style.left=".5rem";box.style.right="auto"}
          }
        }
      }
      break;
    }
  }
}

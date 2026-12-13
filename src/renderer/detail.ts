import * as THREE from "three";
import {evaluateModel} from "../shared/parameters";
import {createStudioGraph} from "../shared/studio-graph";
import {isCuttable,solidTriangles} from "../shared/studio-solids";
import type {StudioScene,StudioStage} from "../shared/studio";

class Subject {
  readonly group=new THREE.Group();
  private key="";
  radius=0;

  update(stage:StudioStage,id:string,color:number){
    const object=stage.objects.find(o=>o.id===id);
    if(!object || !isCuttable(object.geometry) ||
      (object.geometry.kind==="generated" && object.geometry.recipe.type==="particles"))return false;
    const matrix=createStudioGraph(stage).matrix(id);
    const key=JSON.stringify([object.geometry,object.cut,matrix.elements]);
    if(this.key===key)return this.radius>0;
    this.dispose();
    this.key=key;
    const {shell,section}=solidTriangles(object.geometry,object.cut);
    if(!shell.length && !section.length)return false;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(shell.concat(section),3));
    geometry.applyMatrix4(matrix);
    geometry.center();
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    this.radius=geometry.boundingSphere!.radius;
    const fill=new THREE.MeshPhongMaterial({color,side:THREE.DoubleSide,flatShading:true});
    const outline=new THREE.LineBasicMaterial({color,transparent:true,opacity:.95});
    this.group.add(new THREE.Mesh(geometry,fill),new THREE.LineSegments(new THREE.EdgesGeometry(geometry,22),outline));
    return this.radius>0;
  }
  ghost(enabled:boolean){
    const fill=(this.group.children[0] as THREE.Mesh<THREE.BufferGeometry,THREE.MeshPhongMaterial>).material;
    fill.transparent=enabled;
    fill.opacity=enabled ? .17 : 1;
    // Keep the reference contour legible when the current solid grows around it.
    const edge=this.group.children[1] as THREE.LineSegments<THREE.BufferGeometry,THREE.LineBasicMaterial>;
    edge.material.depthTest=!enabled;
    edge.renderOrder=enabled ? 2 : 0;
    fill.depthWrite=!enabled;
  }
  dispose(){
    for(const child of this.group.children){
      const mesh=child as THREE.Mesh<THREE.BufferGeometry,THREE.Material>;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.group.clear();
    this.key="";
    this.radius=0;
  }
}

function metric(stage:StudioStage,name?:string){
  if(!name || !stage.model)return "";
  const q=evaluateModel(stage.model).quantities.find(q=>q.name===name);
  return q?" "+Number(Math.abs(q.value)<.001?q.value.toPrecision(3):q.value.toFixed(3))+" "+q.unit:"";
}

export class Detail {
  private root=document.createElement("section");
  private heading=document.createElement("strong");
  private before=document.createElement("span");
  private now=document.createElement("span");
  private toggle=document.createElement("button");
  private current=new Subject();
  private original=new Subject();
  private scene=new THREE.Scene();
  private camera=new THREE.OrthographicCamera();
  private renderer?:THREE.WebGLRenderer;
  private key="";
  private id="";
  private split=false;
  private zoom=1;
  private ready=false;

  constructor(private stage:HTMLElement,invalidate:()=>void){
    this.root.className="study-detail";
    const controls=document.createElement("div");
    const button=(label:string,text:string,action:()=>void,el=document.createElement("button"))=>{
      el.textContent=text;
      el.setAttribute("aria-label",label);
      el.onclick=()=>{action();invalidate()};
      controls.append(el);
    };
    button("Zoom out detail","−",()=>this.zoom=Math.max(1,this.zoom-.25));
    button("Toggle split comparison","Split",()=>this.split=!this.split,this.toggle);
    button("Zoom in detail","+",()=>this.zoom=Math.min(3,this.zoom+.25));
    const canvas=document.createElement("canvas");
    this.root.append(this.heading,canvas,this.before,this.now,controls);
    stage.append(this.root);
    stage.classList.add("has-detail");
    try{
      this.renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.65));
      this.renderer.autoClear=false;
      canvas.addEventListener("webglcontextlost",()=>{this.ready=false;invalidate()});
      canvas.addEventListener("webglcontextrestored",invalidate);
    }catch{
      this.root.textContent="Detail unavailable";
      return;
    }
    const light=new THREE.DirectionalLight(0xffffff,2.2);
    light.position.set(3,5,6);
    this.scene.add(this.current.group,this.original.group,new THREE.AmbientLight(0xffffff,1.6),light);
  }

  update(scene:StudioScene){
    if(!this.renderer || !scene.detail)return;
    const detail=scene.detail;
    const key=JSON.stringify(detail);
    if(this.key!==key){
      this.key=key;
      this.split=detail.mode==="split";
      this.zoom=1;
    }
    this.id=detail.id;
    const ref=scene.timeline?.find(c=>c.id===detail.reference)?.state;
    if(!ref)this.original.dispose();
    const valid=this.current.update(scene,this.id,0xffb452) &&
      (!ref || this.original.update(ref,this.id,0x65eaff));
    this.ready=false;
    this.heading.textContent=valid?detail.title:"Detail unavailable";
    this.before.textContent=ref?"Original"+metric(ref,detail.quantity):"";
    this.now.textContent="Current"+metric(scene,detail.quantity);
    this.toggle.hidden=!ref;
    this.root.dataset.valid=String(valid);
  }

  draw(main:THREE.Camera){
    const r=this.renderer;
    if(!r || this.root.dataset.valid!=="true" || r.getContext().isContextLost())return;
    const {clientWidth:w,clientHeight:h}=r.domElement;
    if(!w || !h)return;
    const size=r.getSize(new THREE.Vector2());
    if(w!==size.x || h!==size.y)r.setSize(w,h,false);
    this.toggle.textContent=this.split?"Overlay":"Split";
    const radius=Math.max(this.original.radius,this.current.radius);
    const width=this.split?Math.floor(w/2):w;
    const scale=2.25*radius/(Math.min(width,h)*this.zoom);
    const camera=this.camera;
    camera.quaternion.copy(main.quaternion);
    camera.position.set(0,0,3*radius).applyQuaternion(camera.quaternion);
    Object.assign(camera,{left:-width*scale/2,right:width*scale/2,top:h*scale/2,bottom:-h*scale/2,near:0,far:6*radius});
    camera.updateProjectionMatrix();
    r.clear();
    r.setScissorTest(true);
    if(this.original.radius)this.original.ghost(!this.split);
    for(let i=0;i<(this.split?2:1);i++){
      this.original.group.visible=i===0;
      this.current.group.visible=!this.split || i===1;
      r.setViewport(i*width,0,width,h);
      r.setScissor(i*width,0,width,h);
      r.render(this.scene,camera);
    }
    r.setScissorTest(false);
    this.ready=true;
  }
  observe(){
    return this.ready?{id:this.id,mode:this.split?"split" as const:"overlay" as const,zoom:this.zoom}:undefined;
  }
  dispose(){
    this.current.dispose();
    this.original.dispose();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.root.remove();
    this.stage.classList.remove("has-detail");
  }
}

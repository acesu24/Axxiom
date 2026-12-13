import {nearestValue,type Projected,type ScreenPoint} from "../shared/spatial-handle";

type Projection=ScreenPoint & {path:Projected[]};

export class DragHandle {
  private dot=document.createElement("button");
  private guide=document.createElementNS("http://www.w3.org/2000/svg","svg");
  private line=document.createElementNS(this.guide.namespaceURI!,"polyline");
  private projection?:Projection;
  private pointer?:{id:number,offset:ScreenPoint,path:Projected[]};

  constructor(stage:HTMLElement,range:HTMLInputElement,busy:()=>boolean,cancel:()=>void,tint:string){
    this.dot.style.setProperty("--tint",tint);
    this.line.setAttribute("stroke",tint);
    this.dot.type="button";
    this.dot.className="drag-handle";
    this.dot.hidden=true;
    this.guide.classList.add("drag-guide");
    this.guide.setAttribute("aria-hidden","true");
    this.guide.append(this.line);
    stage.append(this.guide,this.dot);
    const move=(event:PointerEvent)=>{
      const p=this.pointer;
      if(!p || p.id!==event.pointerId)return;
      const cursor={x:event.clientX-p.offset.x,y:event.clientY-p.offset.y};
      const previous=range.value;
      range.value=String(nearestValue(p.path,cursor,range.valueAsNumber));
      if(previous!==range.value)range.dispatchEvent(new Event("input"));
    };
    this.dot.onpointerdown=event=>{
      if(event.button!==0 || !event.isPrimary || !this.projection || this.pointer || busy() || range.disabled)return;
      const {x,y,path}=this.projection;
      this.pointer={id:event.pointerId,offset:{x:event.clientX-x,y:event.clientY-y},path};
      this.dot.setPointerCapture(event.pointerId);
      this.dot.focus({preventScroll:true});
      this.dot.classList.add("dragging");
      this.line.setAttribute("points",path.map(p=>p.x+","+p.y).join(" "));
    };
    this.dot.onpointermove=move;
    this.dot.onpointerup=event=>{
      if(this.pointer?.id!==event.pointerId)return;
      move(event);
      this.release();
      range.dispatchEvent(new Event("change"));
    };
    this.dot.onpointercancel=this.dot.onlostpointercapture=event=>{
      if(this.pointer?.id===event.pointerId)cancel();
    };
    this.dot.onkeydown=event=>{
      if(event.key==="Escape")cancel();
      if(event.key.startsWith("Arrow")){
        event.stopPropagation();
        event.preventDefault();
        if(!this.pointer && !busy() && !range.disabled){
          if(event.key==="ArrowUp" || event.key==="ArrowRight")range.stepUp();
          else range.stepDown();
          range.dispatchEvent(new Event("input"));
          range.dispatchEvent(new Event("change"));
        }
      }
    };
    this.dot.onclick=event=>{if(!event.detail)range.focus()};
  }
  get active(){return !!this.pointer}
  release(){
    const id=this.pointer?.id;
    this.pointer=undefined;
    if(id!==undefined && this.dot.hasPointerCapture(id))this.dot.releasePointerCapture(id);
    this.dot.classList.remove("dragging");
    this.line.removeAttribute("points");
  }
  place(projection?:Projection,label=""){
    this.projection=projection;
    if(!projection && this.pointer)return;
    this.dot.hidden=!projection;
    if(!projection)return;
    this.dot.style.left=projection.x+"px";
    this.dot.style.top=projection.y+"px";
    this.dot.title="Drag "+label;
    this.dot.setAttribute("aria-label",this.dot.title);
  }
  dispose(){
    this.release();
    this.dot.remove();
    this.guide.remove();
  }
}

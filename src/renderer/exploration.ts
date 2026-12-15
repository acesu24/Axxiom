import {DragHandle} from "./drag-handle";
import type {StudioWorld} from "./studio-world";
import {adjustmentRequest,type LearnerBridge} from "../shared/learner-coach";
import {applyStudioCommands} from "../shared/studio-engine";
import {explorationControls,type StudioControl,type StudioScene} from "../shared/studio";

export function controlLayout(stage:HTMLElement,scene:StudioScene){
  const count=explorationControls(scene).length;
  stage.classList.toggle("has-exploration",count>0);
  stage.classList.toggle("many-controls",count>2);
}

export class Exploration {
  private controls:Control[]=[];
  private panel=document.createElement("div");
  constructor(private stage:HTMLElement,private bridge:LearnerBridge,
    private render:(scene:StudioScene)=>void,private accept:(scene:StudioScene)=>void){
    this.panel.className="exploration-panel";
    stage.append(this.panel);
  }
  get editing(){return this.controls.some(c=>c.editing)}
  update(scene:StudioScene,blocked:boolean){
    const specs=explorationControls(scene);
    controlLayout(this.stage,scene);
    for(const old of this.controls.splice(specs.length))old.dispose();
    specs.forEach((spec,index)=>{
      const control=this.controls[index]??=new Control(this.stage,this.panel,this.bridge,this.render,this.accept,
        index,()=>this.controls.some((other,i)=>i!==index && other.busy));
      control.update(scene,spec,blocked);
    });
  }
  place(world?:StudioWorld){for(const c of this.controls)c.place(world)}
  cancel(){for(const c of this.controls)c.cancel()}
  async settle(){await Promise.all(this.controls.map(c=>c.settle()))}
  dispose(){
    for(const c of this.controls)c.dispose();
    this.panel.remove();
    this.stage.classList.remove("has-exploration","many-controls");
  }
}

class Control {
  private spec?:StudioControl;
  private handle:DragHandle;
  private root=document.createElement("label");
  private title=document.createElement("span");
  private range=document.createElement("input");
  private output=document.createElement("output");
  private scene?:StudioScene;
  private frame=0;
  private saving?:Promise<void>;
  private draft=false;
  private closed=false;

  constructor(stage:HTMLElement,panel:HTMLElement,private bridge:LearnerBridge,
    private render:(scene:StudioScene)=>void,private accept:(scene:StudioScene)=>void,
    index:number,private siblingBusy:()=>boolean){
    this.range.type="range";
    const tint=["var(--teal)","var(--amber)","color-mix(in srgb,var(--teal),#a6edaa)","color-mix(in srgb,var(--amber),#c8b4ff)"][index];
    this.root.style.setProperty("--tint",tint);
    this.handle=new DragHandle(stage,this.range,()=>!!this.saving || this.siblingBusy(),()=>this.cancel(),tint);
    this.root.className="exploration";
    this.root.append(this.title,this.range,this.output);
    this.root.hidden=true;
    panel.append(this.root);
    this.range.oninput=()=>{
      if(this.saving || this.siblingBusy() || this.range.disabled){this.restoreValue();return}
      this.draft=true;
      this.showValue();
      if(!this.frame)this.frame=requestAnimationFrame(()=>this.preview());
    };
    this.range.onchange=()=>{
      if(!this.scene || !this.draft || this.saving)return;
      if(!this.preview()){this.reset("Outside lesson limits");return}
      const scene=this.scene;
      const change=this.change();
      if(change.value===this.input?.value){this.reset();return}
      this.root.setAttribute("aria-busy","true");
      this.saving=this.bridge.adjust(change).then(receipt=>{
        if(this.closed || scene!==this.scene)return;
        if(receipt.ok || receipt.scene.revision>scene.revision)this.accept(receipt.scene);
        else this.reset(receipt.message);
      }).catch(()=>{
        if(!this.closed && scene===this.scene)this.reset("Could not save change");
      }).finally(()=>{
        this.saving=undefined;
        this.root.removeAttribute("aria-busy");
      });
    };
    this.range.onkeydown=event=>{
      if(event.key.startsWith("Arrow"))event.stopPropagation();
      if(event.key==="Escape")this.cancel();
    };
    this.range.onpointercancel=()=>this.cancel();
  }

  private get input(){
    return this.scene?.model?.inputs.find(i=>i.name===this.spec?.name);
  }
  get busy(){return this.editing || !!this.saving}
  get editing(){return this.draft || this.handle.active}
  place(world?:StudioWorld){
    const spec=this.spec;
    this.handle.place(!this.range.disabled && this.scene && spec?.handle?
      world?.handleProjection(this.scene,spec):undefined,spec?.label);
  }
  async settle(){this.cancel();await this.saving}
  cancel(){this.handle.release();if(this.draft && !this.saving)this.reset()}
  private change(){
    return {baseRevision:this.scene!.revision,name:this.input!.name,value:this.range.valueAsNumber};
  }
  private preview(){
    cancelAnimationFrame(this.frame);
    this.frame=0;
    if(!this.scene || !this.draft)return false;
    try{
      const next=applyStudioCommands(this.scene,adjustmentRequest(this.scene,this.change()));
      this.render(next);
      return true;
    }catch{
      this.render(this.scene);
      this.output.textContent="Out of range";
      return false;
    }
  }
  private reset(message?:string){
    cancelAnimationFrame(this.frame);
    this.frame=0;
    this.draft=false;
    this.restoreValue();
    if(message){
      this.output.textContent="Change rejected";
      this.output.title=message;
    }
    if(this.scene)this.render(this.scene);
  }
  private showValue(){
    const min=Number(this.range.min),max=Number(this.range.max);
    const percent=100*(this.range.valueAsNumber-min)/(max-min||1);
    this.range.style.setProperty("--progress",percent+"%");
    const text=Number(this.range.valueAsNumber.toPrecision(6))+" "+this.input?.unit;
    this.output.textContent=text;
    this.output.title=text;
    this.range.setAttribute("aria-valuetext",text);
  }
  private restoreValue(){
    if(!this.input)return;
    this.range.value=String(this.input.value);
    this.showValue();
  }
  update(scene:StudioScene,spec:StudioControl,blocked:boolean){
    if(this.scene!==scene){
      this.spec=spec;
      cancelAnimationFrame(this.frame);
      this.frame=0;
      this.draft=false;
      this.handle.release();
      this.handle.place();
      this.scene=scene;
      this.root.hidden=false;
      if(this.input){
        this.title.textContent=spec.label;
        this.title.title=spec.label;
        this.range.setAttribute("aria-label",spec.label);
        this.range.step=String(spec.step);
        this.range.min=String(this.input.min);
        this.range.max=String(this.input.max);
        this.restoreValue();
      }
    }
    this.range.disabled=blocked;
    if(blocked)this.handle.place();
  }
  dispose(){
    this.closed=true;
    cancelAnimationFrame(this.frame);
    this.handle.dispose();
    this.root.remove();
  }
}

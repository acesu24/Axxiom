import {expressionTree,type MathNode} from "../shared/expression";
import {engineeringText} from "./engineering-text";
import {evaluateModel} from "../shared/parameters";
import type {StudioModel,StudioScene} from "../shared/studio";

function math(tag:string,...parts:(Element|string)[]){
  const el=document.createElementNS("http://www.w3.org/1998/Math/MathML",tag);
  el.append(...parts);
  return el;
}
const op=(symbol:string)=>math("mo",symbol);
const greek=new Map(Object.entries({alpha:"α",beta:"β",gamma:"γ",delta:"δ",Delta:"Δ",theta:"θ",rho:"ρ",sigma:"σ",tau:"τ",phi:"φ",mu:"μ",omega:"ω",epsilon:"ε",lambda:"λ",nu:"ν"}));
function symbol(name:string){
  const index=/^([a-zA-Z]+)_(.+)$/.exec(name)??/^([a-zA-Z])(\d+)$/.exec(name);
  const base=index?.[1]??name;
  const letter=math("mi",greek.get(base)??base);
  if(!index)return letter;
  const sub=index[2].match(/^([cm]*m)([234])$/);
  return math("msub",letter,sub?math("msup",math("mtext",sub[1]),math("mn",sub[2])):math("mtext",index[2]));
}
function units(text:string){
  const row=math("mrow");
  let start=0;
  for(const m of text.matchAll(/([A-Za-z]+)\^(-?\d+)/g)){
    row.append(math("mtext",text.slice(start,m.index)),math("msup",math("mtext",m[1]),math("mn",m[2])));
    start=m.index+m[0].length;
  }
  row.append(math("mtext",text.slice(start)));
  return row;
}

type TermLink = { id: string; color: string };

function typeset(
  {token,children}:MathNode,
  values?:Map<string,number>,
  termLinks?:Map<string,TermLink>,
):Element {
  const args=children.map(node=>typeset(node,values,termLinks));
  if(!args.length){
    if(token==="pi"||token==="π")return math("mi","π");
    if(/^[.0-9]/.test(token))return math("mn",token);
    const link=termLinks?.get(token);
    const value=values?.get(token);
    let node:Element;
    if(value===undefined){
      node=symbol(token);
    }else{
      const n=math("mn",String(Number(value.toPrecision(6))));
      node=value<0?math("mrow",op("("),n,op(")")):n;
    }
    node.setAttribute("data-symbol",token);
    if(link){
      const wrap=math("mrow",node);
      wrap.setAttribute("mathcolor",link.color);
      wrap.setAttribute("data-term-target",link.id);
      wrap.setAttribute("class","derivation-term");
      return wrap;
    }
    return node;
  }
  if(token==="(")return math("mrow",op("("),args[0],op(")"));
  if(token==="/")return math("mfrac",...args);
  if(token==="^")return math("msup",...args);
  if(token==="sqrt")return math("msqrt",args[0]);
  if(["+","-","*"].includes(token)){
    const operator=op(token==="*"?"·":token==="-"?"−":"+");
    return args.length===1?math("mrow",operator,args[0]):math("mrow",args[0],operator,args[1]);
  }
  return math("mrow",math("mi",token),op("("),args[0],...(args[1]?[op(","),args[1]]:[]),op(")"));
}

function buildAutoUnitTrail(expression:string, unitMap:Map<string,string>, resultUnit:string):string|undefined {
  if(!resultUnit.trim())return undefined;
  const node=expressionTree(expression);
  let hasVariable=false;
  let missingUnit=false;
  const render=(n:MathNode):string=>{
    if(!n.children.length){
      if(n.token==="pi"||n.token==="π"||/^[.0-9]/.test(n.token))return "";
      hasVariable=true;
      const u=unitMap.get(n.token)?.trim();
      if(!u){missingUnit=true;return ""}
      return u;
    }
    if(n.token==="(")return `(${render(n.children[0])})`;
    if(n.token==="^"){
      const base=render(n.children[0]);
      const exp=n.children[1]?.token??"";
      return base && /^[0-9.]+$/.test(exp)?`${base}^${exp}`:base;
    }
    if(n.token==="sqrt"){
      const inner=render(n.children[0]);
      return inner?`√(${inner})`:"";
    }
    if(n.token==="*"||n.token==="/"){
      const a=render(n.children[0]);
      const b=render(n.children[1]);
      if(a && b)return `${a} ${n.token==="*"?"·":"/"} ${b}`;
      return a || (b && n.token==="/" ? `1 / ${b}` : b);
    }
    if(n.token==="+"||n.token==="-"){
      const a=render(n.children[0]);
      const b=n.children[1]?render(n.children[1]):"";
      return a || b;
    }
    return render(n.children[0]);
  };
  const lhs=render(node).replace(/^\(([^()]+)\)$/,"$1").trim();
  if(!hasVariable || missingUnit || !lhs || lhs===resultUnit.trim())return undefined;
  return `${lhs} → ${resultUnit.trim()}`;
}

export class Equations {
  private root=document.createElement("div");
  private line=document.createElement("div");
  private caption=document.createElement("div");
  private whyEl=document.createElement("div");
  private unitsEl=document.createElement("div");
  private back=document.createElement("button");
  private next=document.createElement("button");
  private toggle=document.createElement("button");
  private model?:StudioModel;
  private scene?:StudioScene;
  private index=0;
  private numeric=false;
  private key="";
  private sequence="";
  private progress=document.createElement("div");
  private resize=new ResizeObserver(()=>this.fit());
  private motion=matchMedia("(prefers-reduced-motion: reduce)");
  private flights=new Set<Element>();

  constructor(
    private stage:HTMLElement,
    private changed:(cueId?:string)=>void,
    private onHoverTarget:(id:string|null)=>void=()=>{},
    private displayColor:(color:string)=>string=color=>color,
  ){
    this.root.className="derivation";
    this.root.hidden=true;
    this.caption.className="derivation-caption";
    this.whyEl.className="derivation-why";
    this.whyEl.hidden=true;
    this.line.className="derivation-line";
    this.line.setAttribute("aria-live","polite");
    this.unitsEl.className="derivation-units";
    this.unitsEl.hidden=true;
    this.back.textContent="‹";
    this.next.textContent="›";
    this.back.setAttribute("aria-label","Previous equation");
    this.next.setAttribute("aria-label","Next equation");
    this.back.onclick=()=>this.step(-1);
    this.next.onclick=()=>this.step(1);
    this.toggle.onclick=()=>{this.numeric=!this.numeric;this.draw()};
    this.line.addEventListener("pointerover",(event)=>{
      const el=(event.target as Element|null)?.closest?.("[data-term-target]");
      this.onHoverTarget(el?.getAttribute("data-term-target")??null);
    });
    this.line.addEventListener("pointerout",(event)=>{
      const next=(event.relatedTarget as Element|null)?.closest?.("[data-term-target]");
      if(!next)this.onHoverTarget(null);
    });
    const body=document.createElement("div");
    body.className="derivation-body";
    this.progress.className="derivation-progress";
    body.append(this.caption,this.whyEl,this.line,this.unitsEl,this.progress);
    this.root.append(body,this.back,this.next,this.toggle);
    stage.append(this.root);
    this.resize.observe(this.line);
  }

  get active(){return this.model?.steps?.[this.index]}
  get current(){return this.active?this.index:undefined}

  update(model?:StudioModel,scene?:StudioScene){
    this.model=model;
    this.scene=scene;
    const sequence=JSON.stringify(model?.steps??[]);
    if(this.sequence!==sequence){
      this.sequence=sequence;
      this.index=0;
      this.numeric=false;
      this.key="";
    }
    this.root.hidden=!this.active;
    this.stage.classList.toggle("has-derivation",!!this.active);
    this.draw();
  }

  step(delta:number){
    if(!this.active)return false;
    const next=this.index+delta;
    const target=this.model?.steps?.[next];
    if(target){
      this.onHoverTarget(null);
      const before=this.positions();
      this.index=next;
      this.draw();
      this.connect(before);
      this.changed(target.cue);
    }
    return true;
  }

  private fit(){
    const formula=this.line.firstElementChild as MathMLElement|null;
    if(!formula || !this.line.clientWidth)return;
    formula.style.fontSize="";
    const ratio=(this.line.clientWidth-2)/formula.getBoundingClientRect().width;
    if(ratio<1)formula.style.fontSize=Math.max(15,parseFloat(getComputedStyle(formula).fontSize)*ratio)+"px";
  }

  private positions(){
    return new Map(Array.from(this.line.querySelectorAll("[data-symbol]"),el=>
      [el.getAttribute("data-symbol")!,el.getBoundingClientRect()] as const));
  }

  // Carry the previous quantity into its new role, e.g. area into Q / A.
  private connect(before:Map<string,DOMRect>){
    for(const el of this.flights)el.remove();
    this.flights.clear();
    if(this.motion.matches)return;
    const ease="cubic-bezier(.22,.68,.22,1)";
    for(const node of [this.caption,this.whyEl,this.unitsEl,this.line]){
      node.getAnimations().forEach(a=>a.cancel());
      node.animate([{opacity:.15,filter:"blur(3px)"},{opacity:1,filter:"blur(0)"}],
        {duration:520,easing:ease});
    }
    for(const [name,to] of this.positions()){
      if(this.numeric)break;
      const from=before.get(name);
      if(!from || !to.width || !from.width)continue;
      const ghost=math("math",symbol(name));
      ghost.setAttribute("aria-hidden","true");
      ghost.setAttribute("style","position:fixed;pointer-events:none;z-index:6;color:var(--amber);font-family:'Cambria Math',math;left:"+to.x+"px;top:"+to.y+"px;font-size:"+Math.min(26,to.height)+"px");
      document.body.append(ghost);
      this.flights.add(ghost);
      const dx=from.x-to.x,dy=from.y-to.y;
      const flight=ghost.animate([{transform:"translate("+dx+"px,"+dy+"px)",opacity:1},
        {transform:"translate("+dx*.4+"px,"+(dy*.4-12)+"px)",opacity:.9},
        {transform:"translate(0,0)",opacity:0}],{duration:640,easing:ease});
      flight.onfinish=()=>{ghost.remove();this.flights.delete(ghost)};
    }
  }

  private resolveTermLinks():Map<string,TermLink>{
    const links=new Map<string,TermLink>();
    const step=this.active;
    if(!step || !this.model || !this.scene)return links;
    const colorById=new Map(this.scene.objects.map(o=>[o.id,this.displayColor(o.color??"#76edff")]));
    if(step.termLinks){
      for(const [sym,id] of Object.entries(step.termLinks)){
        const color=colorById.get(id);
        if(color)links.set(sym,{id,color});
      }
    }
    // Auto-infer symbol -> 3D object color links from model.bindings when not explicitly specified
    const knownNames=new Set([
      ...this.model.inputs.map(i=>i.name),
      ...this.model.formulas.map(f=>f.name),
    ]);
    for(const b of this.model.bindings){
      const color=colorById.get(b.id);
      if(!color)continue;
      for(const match of b.expression.matchAll(/\b([a-zA-Z][a-zA-Z0-9_]*)\b/g)){
        const sym=match[1];
        if(knownNames.has(sym) && !links.has(sym))links.set(sym,{id:b.id,color});
      }
    }
    return links;
  }

  private draw(){
    const step=this.active;
    if(!step || !this.model?.steps)return;
    const formula=this.model.formulas.find(f=>f.name===step.quantity)!;
    const {quantities,get}=evaluateModel(this.model);
    const value=get(formula.name);
    const termLinks=this.resolveTermLinks();
    const key=JSON.stringify([this.index,formula,value,this.numeric,step.why,step.unitsCheck,step.cue,this.numeric?quantities:null,Array.from(termLinks.entries())]);
    if(key===this.key)return;
    this.key=key;
    const values=this.numeric?new Map(quantities.map(q=>[q.name,q.value])):undefined;
    const unitMap=new Map(quantities.map(q=>[q.name,q.unit]));
    const rounded=value.toFixed(step.digits??2);
    const space=math("mspace");
    space.setAttribute("width","0.28em");
    const result=math("mrow",math("mn",rounded),space,units(formula.unit));
    result.style.color="var(--amber)";
    const lhs=symbol(formula.name);
    lhs.setAttribute("data-symbol",formula.name);
    const expression=math("math",lhs,op(this.numeric?"≈":"="),
      typeset(expressionTree(formula.expression),values,termLinks),op(this.numeric||Number(rounded)!==value?"≈":"="),result);
    expression.setAttribute("display","block");
    this.caption.textContent=(this.index+1)+" / "+this.model.steps.length+"   ·   "+step.title;
    if(step.why){
      engineeringText(this.whyEl,step.why);
      this.whyEl.hidden=false;
    }else{
      this.whyEl.hidden=true;
    }
    const unitTrail=step.unitsCheck ?? buildAutoUnitTrail(formula.expression,unitMap,formula.unit);
    if(unitTrail){
      engineeringText(this.unitsEl,"Units · "+unitTrail);
      this.unitsEl.hidden=false;
    }else{
      this.unitsEl.hidden=true;
    }
    this.stage.classList.toggle("has-derivation-meta",Boolean(step.why || unitTrail));
    this.line.replaceChildren(expression);
    this.fit();
    this.progress.style.transform="scaleX("+((this.index+1)/this.model.steps.length)+")";
    this.line.scrollLeft=0;
    this.back.disabled=this.index===0;
    this.next.disabled=this.index===this.model.steps.length-1;
    this.toggle.textContent=this.numeric?"Symbols":"Values";
    this.toggle.setAttribute("aria-pressed",String(this.numeric));
    this.toggle.title="Switch between symbols and substituted values";
  }

  dispose(){
    this.resize.disconnect();
    for(const el of this.flights)el.remove();
    this.onHoverTarget(null);
    this.stage.classList.remove("has-derivation","has-derivation-meta");
    this.root.remove();
  }
}

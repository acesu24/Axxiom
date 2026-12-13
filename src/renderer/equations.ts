import {expressionTree,type MathNode} from "../shared/expression";
import {evaluateModel} from "../shared/parameters";
import type {StudioModel} from "../shared/studio";

function math(tag:string,...parts:(Element|string)[]){
  const el=document.createElementNS("http://www.w3.org/1998/Math/MathML",tag);
  el.append(...parts);
  return el;
}
const op=(symbol:string)=>math("mo",symbol);
function typeset({token,children}:MathNode,values?:Map<string,number>):Element {
  const args=children.map(node=>typeset(node,values));
  if(!args.length){
    if(token==="pi"||token==="π")return math("mi","π");
    if(/^[.0-9]/.test(token))return math("mn",token);
    const value=values?.get(token);
    if(value===undefined)return math("mi",token);
    const n=math("mn",String(Number(value.toPrecision(6))));
    return value<0?math("mrow",op("("),n,op(")")):n;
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

export class Equations {
  private root=document.createElement("div");
  private line=document.createElement("div");
  private caption=document.createElement("div");
  private back=document.createElement("button");
  private next=document.createElement("button");
  private toggle=document.createElement("button");
  private model?:StudioModel;
  private index=0;
  private numeric=false;
  private key="";
  private sequence="";

  constructor(private stage:HTMLElement,private changed:()=>void){
    this.root.className="derivation";
    this.root.hidden=true;
    this.caption.className="derivation-caption";
    this.line.className="derivation-line";
    this.line.setAttribute("aria-live","polite");
    this.back.textContent="‹";
    this.next.textContent="›";
    this.back.setAttribute("aria-label","Previous equation");
    this.next.setAttribute("aria-label","Next equation");
    this.back.onclick=()=>this.step(-1);
    this.next.onclick=()=>this.step(1);
    this.toggle.onclick=()=>{this.numeric=!this.numeric;this.draw()};
    const body=document.createElement("div");
    body.className="derivation-body";
    body.append(this.caption,this.line);
    this.root.append(this.back,body,this.next,this.toggle);
    stage.append(this.root);
  }

  get active(){return this.model?.steps?.[this.index]}
  get current(){return this.active?this.index:undefined}

  update(model?:StudioModel){
    this.model=model;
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
    if(this.model?.steps?.[next]){
      this.index=next;
      this.draw();
      this.changed();
    }
    return true;
  }

  private draw(){
    const step=this.active;
    if(!step || !this.model?.steps)return;
    const formula=this.model.formulas.find(f=>f.name===step.quantity)!;
    const {quantities,get}=evaluateModel(this.model);
    const value=get(formula.name);
    const key=JSON.stringify([this.index,formula,value,this.numeric, this.numeric?quantities:null]);
    if(key===this.key)return;
    this.key=key;
    const values=this.numeric?new Map(quantities.map(q=>[q.name,q.value])):undefined;
    const rounded=value.toFixed(step.digits??2);
    const space=math("mspace");
    space.setAttribute("width","0.28em");
    const result=math("mrow",math("mn",rounded),space,math("mtext",formula.unit));
    result.setAttribute("mathcolor","#ffca88");
    const expression=math("math",math("mi",formula.name),op(this.numeric?"≈":"="),
      typeset(expressionTree(formula.expression),values),op(this.numeric||Number(rounded)!==value?"≈":"="),result);
    expression.setAttribute("display","block");
    this.caption.textContent=(this.index+1)+" / "+this.model.steps.length+"   ·   "+step.title;
    this.line.replaceChildren(expression);
    this.line.scrollLeft=0;
    this.back.disabled=this.index===0;
    this.next.disabled=this.index===this.model.steps.length-1;
    this.toggle.textContent=this.numeric?"Symbols":"Values";
    this.toggle.setAttribute("aria-pressed",String(this.numeric));
    this.toggle.title="Switch between symbols and substituted values";
  }

  dispose(){
    this.stage.classList.remove("has-derivation");
    this.root.remove();
  }
}

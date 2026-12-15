import katex from "katex";
import "katex/dist/katex.min.css";

// Only delimited math goes through KaTeX. Ordinary coaching text, including
// markup and failed expressions, remains literal and selectable.
const delimiters = /\\\((.+?)\\\)|\\\[(.+?)\\\]|\$\$(.+?)\$\$|\$([^$\n]+?)\$/gs;
const source = new WeakMap<HTMLElement,string>();

function plain(parent:DocumentFragment,text:string) {
  let start=0;
  for (const match of text.matchAll(/(?<=[\p{L}\d)])\^-?\d+\b|(?<=\b[A-Za-z])_\w+\b|\b[A-Za-zα-ωΑ-Ω]\d*(?=\s*[=≈]|\*|\^)|(?<=[\p{L}\d)])\*(?=[\p{L}\d(])|\b\d+(?:\.\d+)?\s?(?:kN·m|kN-m|kN\/m[²³23]?|MN·m|N·m|N·mm|kN|MN|N|kPa|MPa|GPa|Pa|mm|cm|m[²³⁴234]?\/s|m[²³⁴234]|m|kg\/m³|kg|Hz|s|deg|ft|in|kip·ft|kip|psi|ksi)\b|\b\d+(?:\.\d+)?[°%]/gu)) {
    parent.append(text.slice(start,match.index));
    const part=match[0];
    if(part.startsWith("^") || part.startsWith("_")){
      const marker=document.createElement("span");
      marker.hidden=true;
      marker.textContent=part[0];
      const script=document.createElement(part[0]==="^"?"sup":"sub");
      script.textContent=part.slice(1);
      parent.append(marker,script);
    } else if(part==="*"){
      const dot=document.createElement("span");
      dot.className="eng-times";
      dot.textContent=part;
      parent.append(dot);
    } else {
      const quantity=/^\d/.test(part);
      const el=document.createElement(quantity?"span":"i");
      el.className=quantity?"eng-value":"eng-symbol";
      if(!quantity && part.length>1){
        const index=document.createElement("sub");
        index.textContent=part.slice(1);
        el.append(part[0],index);
      } else el.textContent=part;
      parent.append(el);
    }
    start=match.index+part.length;
  }
  parent.append(text.slice(start));
}

export function engineeringText(element:HTMLElement,text:string){
  if(source.get(element)===text)return;
  source.set(element,text);
  const body=document.createDocumentFragment();
  let start=0;
  for(const m of text.matchAll(delimiters)){
    const tex:string=m[1]??m[2]??m[3]??m[4];
    if(tex.length>320 || /\\(?:def|gdef|edef|xdef|let|newcommand|renewcommand|providecommand|html\w*|href|url|includegraphics|require|begin|end|color|class|style|rule|raisebox|kern|space|vspace|hspace)\b/.test(tex))continue;
    const span=document.createElement("span");
    span.className="eng-math";
    try {
      katex.render(tex,span,{trust:false,throwOnError:true,strict:"error",maxExpand:80,maxSize:4,
        displayMode:Boolean(m[2]||m[3]),output:"htmlAndMathml"});
    } catch { continue; }
    plain(body,text.slice(start,m.index));
    body.append(span);
    start=m.index+m[0].length;
  }
  plain(body,text.slice(start));
  element.replaceChildren(body);
}

import {warm,cold,box,arrow,line,note,cam,check,input,calc,bind,label} from "./cele-first.mjs";

export function follow(id,current) {
  const m=structuredClone(current.model);
  const set=(name,value)=>({op:"set",name,value});
  const move=(id,position)=>({op:"transform",id,position});
  const shape=(id,geometry)=>({op:"geometry",id,geometry});
  const update={op:"model",model:m};
  const answer=(text,expected,...commands)=>({text,expected,commands});
  switch(id) {
    case "MSTE1":
      m.inputs.push(input("wait",30,"s"));
      m.formulas[0].expression="(60*minutes-wait)/passes";
      m.bindings[1].prefix="With wait · ";
      for(let i=0;i<5;i++) m.bindings.push(
        bind("pass"+i,"geometry.size.0","seconds/50"),
        bind("pass"+i,"position.0","-3.95+"+i+"*0.14+seconds*"+(i+.5)+"/50"));
      m.bindings.push(bind("pause","geometry.size.0","wait/50"),bind("pause","position.0","3.95-wait/100"),
        label("delay","wait","Wait · "," s",0));
      return answer("Set aside the amber 30 s first. That leaves 330 s for five equal passes, or 66 s each. The gaps separate intervals and take no time. The wait is drawn last for clarity.",
        {seconds:66},cam([0,0,10]),{op:"style",id:"pass0",color:cold},
        box("pause",[0,0,0],[.6,.87,.64],{color:warm}),note("delay","pause",[0,.44,0],"Wait",warm),update,check("pass0","pass4","pause"));
    case "MSTE2":
      m.inputs.find(i=>i.name==="r").value=2.7;
      m.inputs=m.inputs.filter(i=>i.name!=="h");
      m.inputs.push(input("fixed",4*Math.PI,"m³"));
      m.formulas.unshift(calc("h","3*fixed/(pi*r^2)","m"));
      return answer("The base grows with radius squared. To preserve 12.57 m³, the height falls to 3 × (2/2.7)² ≈ 1.65 m. Cyan traces the original profile.",
        {volume:4*Math.PI,h:12/7.29},cam([5,3.7,8.2],[0,1,0]),
        line("oldProfile",[[-2,0,0],[0,3,0],[2,0,0]]),note("old","oldProfile",[0,3,0],"Original · 3 m"),update,check("pile"));
    case "HGE1":
      m.formulas.push(calc("D","area/b","m"));
      m.bindings.push(label("depthLabel","D","Depth · "," m",3),label("radiusLabel","R","Radius · "," m",3),
        bind("radiusBar","geometry.points.1.1","R"),bind("depthBar","geometry.points.1.1","D"),
        bind("radiusLabel","geometry.anchor.point.1","R"),bind("depthLabel","geometry.anchor.point.1","D"));
      return answer("Both use 4 m². Divide by the 4 m surface width for hydraulic depth (1 m), or by the 6 m wetted U for hydraulic radius (0.667 m). The amber bar is an equivalent length.",
        {D:1,R:2/3},cam([0,1.45,7],[0,.65,0]),shape("free",{kind:"note",text:"Surface width · 4 m",anchor:{kind:"object",id:"water",point:[0,.5,0]}}),
        line("surface",[[-2,1,1.06],[2,1,1.06]]),
        line("depthBar",[[-1,0,1.08],[-1,1,1.08]]),line("radiusBar",[[1,0,1.08],[1,.667,1.08]],warm),
        note("depthLabel","depthBar",[-1,1,1.08],"Depth"),note("radiusLabel","radiusBar",[1,.667,1.08],"Radius",warm),update,check("left","right"));
    case "HGE2":
      m.inputs.push(input("fraction",.7,""));
      m.formulas.push(calc("runoff","litres*fraction","L"),calc("loss","litres-runoff","L"));
      m.bindings=m.bindings.filter(b=>b.id!=="amount");
      m.bindings.push(bind("rain","geometry.size.0","8*fraction"),bind("rain","position.0","4*fraction-4.25"),
        bind("losses","geometry.size.0","8*(1-fraction)"),bind("losses","position.0","4*fraction+0.25"),
        bind("losses","geometry.size.1","shown"),bind("losses","position.1","shown/2"),
        label("amount","runoff","Runoff · "," L",1),label("lost","loss","Losses · "," L",1));
      return answer("Split the 1,736 L into two volumes. Blue reaches the outlet (70%) and amber represents losses (30%). Width shows each share of total rain, independent of where losses occurred. Depth is exaggerated 25×.",
        {runoff:1215.2,loss:520.8},cam([3,11,14]),box("losses",[0,0,0],[2.4,.775,7],{color:warm}),
        shape("amount",{kind:"note",text:"Runoff",anchor:{kind:"object",id:"rain",point:[-1,0,2]}}),
        note("lost","losses",[0,.38,0],"Losses",warm),update,check("losses"));
    case "PSAD1":
      return answer("Same 5 kN forces, half the lever arm. Each now contributes 5 × 0.5 = 2.5 kN·m clockwise about the centre. Together they give 5 kN·m instead of 10. Net force stays zero.",
        {moment:-5,net:0},set("gap",1),cam([0,0,7]),
        move("turn",[-2.6,0,0]),move("head",[-2.05,0,0]),shape("head",{kind:"arrow",vector:[-.28,-.65,0]}),
        note("result","turn",[0,.56,0],"10 → 5 kN·m"),check("plate","head"));
    case "PSAD2":
      m.inputs.push(input("thinArea",200,"mm²"));
      m.formulas.push(calc("thinExtension","extension*A/thinArea","mm"),calc("extra","thinExtension*250/1000","m"));
      m.bindings.push(bind("thin","geometry.size.0","L+extra"),bind("thin","position.0","extra/2"),
        bind("pull","position.0","L/2+extra"),bind("thinLabel","geometry.anchor.point.0","(L+extra)/2"),
        label("thinLabel","thinExtension","200 mm² · "," mm (250×)"));
      m.bindings.find(b=>b.id==="elongation"&&b.path==="geometry.text").prefix="400 mm² · ";
      return answer("The vertical line marks the same unloaded 4 m end. At 40 kN, halving area doubles stress and elastic strain. Extension doubles from 2 to 4 mm. Only extension is magnified 250×. Thickness is schematic.",
        {extension:2,thinExtension:4},cam([.5,.4,9],[.5,0,0]),move("reference",[0,1,0]),move("tie",[.25,0,0]),move("load",[2.5,0,0]),
        shape("datum",{kind:"polyline",points:[[2,1.28,0],[2,-1.3,0]]}),
        box("thin",[.5,-1,0],[5,.09,.24],{finish:"steel"}),arrow("pull",[3,-1,0],[.82,0,0]),
        note("thinLabel","thin",[2.5,0,.12],"Thin",warm),update,check("tie","thin","reference"));
    default: throw Error(id);
  }
}

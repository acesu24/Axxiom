// Coach-authored test inputs only. No teaching scenarios are registered in AXIOM.
export const warm="#ffb45c", cold="#5ccedc";
export const add=(id,geometry,position=[0,0,0],extra={})=>({op:"add",object:{id,label:id,geometry,position,...extra}});
export const box=(id,position,size,extra)=>add(id,{kind:"box",size},position,extra);
export const arrow=(id,position,vector,color=warm)=>add(id,{kind:"arrow",vector},position,{color});
export const line=(id,points,color=cold)=>add(id,{kind:"polyline",points},[0,0,0],{color});
export const note=(id,target,point,text,color=cold)=>add(id,{kind:"note",text,anchor:{kind:"object",id:target,point}},[0,0,0],{color});
export const dim=(id,a,b)=>add(id,{kind:"dimension",from:{kind:"world",point:a},to:{kind:"world",point:b}},[0,0,0],{color:warm});
export const cam=(eye,target=[0,0,0])=>({op:"camera",camera:{eye,target}});
export const check=(...targets)=>({op:"inspect",targets});
export const input=(name,value,unit)=>({name,value,unit});
export const calc=(name,expression,unit)=>({name,expression,unit});
export const bind=(id,path,expression)=>({id,path,expression});
export const label=(id,expression,prefix,suffix,digits=2)=>({...bind(id,"geometry.text",expression),prefix,suffix,digits});
export const model=(inputs,formulas,bindings)=>({op:"model",model:{inputs,formulas,bindings}});
export const cone=(id,p,r,h,extra={})=>add(id,{kind:"generated",recipe:{type:"revolve",solid:true,segments:48,profile:[[0,0],[r,0],[0,h]]}},p,extra);

export function first(id) {
  const scene=(title,text,expected,commands)=>({text,expected,commands:[{op:"clear"},{op:"title",title},...commands]});
  switch(id) {
    case "MSTE1": return scene("Loader cycle time",
      "Six minutes is 360 seconds. With equal time per pass, each block takes 360 ÷ 5 = 72 seconds. Equal distance alone would not guarantee equal time.",
      {seconds:72},[
      cam([0,1.8,9]),
      ...Array.from({length:5},(_,i)=>box("pass"+i,[(i-2)*1.45,0,0],[1.41,.87,.64],{color:i===0?warm:cold})),
      note("duration","pass0",[0,.45,0],"Duration",warm),
      note("total","pass4",[0,-.44,0],"Total"),
      model([input("minutes",6,"min"),input("passes",5,"")],[calc("seconds","60*minutes/passes","s")],
        [label("duration","seconds","One pass · "," s",0),label("total","minutes","All five · "," min",0)]),
      check("pass0","pass4")]);
    case "MSTE2": return scene("Conical stockpile",
      "The base area is 4π m². Multiply by the vertical height and divide by three. This cone occupies 4π ≈ 12.57 m³.",
      {volume:4*Math.PI},[
      cam([5,3.7,8.2],[0,1.35,0]),cone("pile",[0,0,0],2,3,{opacity:.75,finish:"timber",color:warm}),
      dim("height",[0,0,0],[0,3,0]),dim("radius",[0,0,0],[2,0,0]),
      note("volumeLabel","pile",[0,2.8,0],"Volume"),
      model([input("r",2,"m"),input("h",3,"m")],[calc("volume","pi*r^2*h/3","m³")],[
        bind("pile","geometry.recipe.profile.1.0","r"),bind("pile","geometry.recipe.profile.2.1","h"),
        bind("height","geometry.to.point.1","h"),bind("radius","geometry.to.point.0","r"),
        bind("volumeLabel","geometry.anchor.point.1","h"),label("volumeLabel","volume","Volume · "," m³")]),
      check("pile")]);
    case "HGE1": return scene("Wetted perimeter",
      "Trace the amber U. The bed and two submerged sides touch water, but the free surface touches air. Hydraulic radius is 4 m² ÷ 6 m = 0.667 m.",
      {area:4,perimeter:6,R:2/3},[
      cam([0,2,8.6],[0,.6,0]),box("water",[0,.5,0],[4,1,2],{finish:"water",opacity:.68}),
      box("floor",[0,-.105,0],[4.4,.21,2],{finish:"concrete"}),
      ...[-1,1].map(s=>box(s===1?"right":"left",[s*2.1,.83,0],[.2,1.66,2],{finish:"concrete"})),
      line("contact",[[-2,1,1.04],[-2,0,1.04],[2,0,1.04],[2,1,1.04]],warm),
      note("free","water",[0,.5,0],"Air · excluded"),note("wet","contact",[1,0,1.04],"Contact",warm),
      model([input("b",4,"m"),input("d",1,"m")],[calc("area","b*d","m²"),calc("perimeter","b+2*d","m"),calc("R","area/perimeter","m")],[
        bind("water","geometry.size.1","d"),bind("water","position.1","d/2"),bind("free","geometry.anchor.point.1","d/2"),
        ...[0,3].map(i=>bind("contact","geometry.points."+i+".1","d")),label("wet","perimeter","Wetted · "," m")]),
      check("left","right")]);
    case "HGE2": return scene("Rainfall before losses",
      "31 mm is 0.031 m. Over 56 m² the rain adds 1.736 m³, or 1,736 litres, before any losses. The blue layer is shown 25× deeper for visibility.",
      {litres:1736},[
      cam([9,10,13]),box("land",[0,-.18,0],[8,.36,7],{finish:"timber",color:warm}),
      box("rain",[0,.3875,0],[8,.775,7],{finish:"water",opacity:.72}),
      dim("length",[-4,-.18,3.8],[4,-.18,3.8]),dim("width",[4.3,-.18,3.5],[4.3,-.18,-3.5]),
      note("depth","rain",[0,.3875,0],"Depth"),note("amount","rain",[-4,0,2],"Volume"),
      model([input("mm",31,"mm"),input("plan",56,"m²")],[calc("litres","mm*plan","L"),calc("shown","25*mm/1000","m")],[
        bind("rain","geometry.size.1","shown"),bind("rain","position.1","shown/2"),bind("depth","geometry.anchor.point.1","shown/2"),
        label("amount","litres","Before losses · "," L",0),label("depth","mm","Rain · "," mm  (25×)",0)]),
      check("land")]);
    case "PSAD1": return scene("A pure couple",
      "The equal horizontal forces cancel in translation. Their lines of action are 2 m apart, so both turn the plate clockwise. The couple is 5 × 2 = 10 kN·m.",
      {net:0,moment:-10},[
      cam([0,0,8.4]),box("plate",[0,0,-.12],[3.5,2.5,.16],{opacity:.36}),
      arrow("upper",[-1.3,1,.12],[2.6,0,0]),arrow("lower",[1.3,-1,.12],[-2.6,0,0]),
      dim("arm",[2,1,0],[2,-1,0]),note("topForce","upper",[2.6,0,0],"Force",warm),
      note("lowForce","lower",[-2.6,0,0],"Force",warm),
      add("turn",{kind:"curve",points:[[-.55,-.12,0],[-.4,.4,0],[0,.56,0],[.4,.4,0],[.55,0,0]],samples:48}),
      arrow("head",[.55,0,0],[-.14,-.38,0],cold),
      model([input("F",5,"kN"),input("gap",2,"m")],[calc("net","F-F","kN"),calc("moment","-F*gap","kN·m")],[
        label("topForce","F",""," kN",0),label("lowForce","F",""," kN",0),
        bind("upper","position.1","gap/2"),bind("lower","position.1","-gap/2"),
        bind("arm","geometry.from.point.1","gap/2"),bind("arm","geometry.to.point.1","-gap/2")]),
      check("plate")]);
    case "PSAD2": return scene("Axial elongation",
      "For a uniform elastic tie, ΔL = PL/(AE). Use 40,000 N, 4,000 mm, 400 mm² and 200,000 N/mm². The extension is 2 mm. Length change is exaggerated 250× and thickness is schematic.",
      {extension:2},[
      cam([0,1,8]),box("support",[-2.16,0,0],[.32,2.6,1],{finish:"concrete"}),
      box("reference",[0,.68,0],[4,.18,.24],{opacity:.48}),
      box("tie",[.25,-.51,0],[4.5,.18,.24],{finish:"steel"}),
      line("datum",[[2,1.05,0],[2,-1.04,0]]),arrow("load",[2.5,-.51,0],[.82,0,0]),
      note("initial","reference",[0,.1,0],"Original · 4 m"),
      note("elongation","tie",[2.25,0,.12],"Extension",warm),
      model([input("P",40,"kN"),input("L",4,"m"),input("A",400,"mm²"),input("E",200,"GPa")],
        [calc("extension","P*1000*L*1000/(A*E*1000)","mm"),calc("drawn","extension*250/1000","m")],[
        bind("tie","geometry.size.0","L+drawn"),bind("tie","position.0","drawn/2"),
        bind("load","position.0","L/2+drawn"),bind("elongation","geometry.anchor.point.0","(L+drawn)/2"),
        label("elongation","extension","ΔL · "," mm  (250×)")]),check("tie","reference")]);
    default: throw Error(id);
  }
}

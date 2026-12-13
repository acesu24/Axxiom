// A coach-authored example built entirely from ordinary Studio commands.
export function bridgeMotion() {
  const commands = [{op:"clear"},{op:"title",title:"Opening a bascule bridge"}];
  const add = (id,geometry,position,color,finish,options={}) => commands.push({
    op:"add", object:{id,label:id,geometry,position,color,finish,...options},
  });
  const box = size=>({kind:"box",size});
  const concrete = "#b6bfc6", steel="#5099b9", gold="#ffc075";
  const deck = {parentId:"leaf"};
  add("leaf",{kind:"group"},[-2.6,0,0],steel,"satin");
  add("channel",box([8.8,.26,4.15]),[0,-1.52,0],"#2189be","water",{opacity:.83});
  for (const sign of [-1,1]) {
    const name=sign===1?"east":"west";
    add(name+"-pier",box([1.04,1.58,2.26]),[sign*2.86,-.89,0],concrete,"concrete");
    add(name+"-cap",box([1.26,.23,2.52]),[sign*2.86,-.17,0],"#d3dbe1","concrete");
    add(name+"-approach",box([1.41,.19,1.81]),[sign*3.39,.03,0],"#b37c55","timber");
    for (const z of [-1,1]) add(name+(z<0?"-back":"-front"),box([.84,.075,.085]),
      [sign*2.86,-.14,z*1.28],gold,"signal");
  }
  add("axle",{kind:"cylinder",radius:.18,length:2.42},[-2.6,0,0],"#ffc885","steel");
  add("boards",box([5.18,.13,1.81]),[2.59,.065,0],"#ca8e59","timber",deck);
  for (const sign of [-1,1]) {
    const name=sign===1?"near":"far";
    const z=sign*.956;
    add(name+"-girder",box([5.22,.21,.13]),[2.6,.03,z],steel,"steel",deck);
    add(name+"-rail",box([5.22,.11,.13]),[2.6,.86,z],"#86cbe3","steel",deck);
    for(let i=0;i<=4;i++) add(name+"-post"+i,box([.1,.85,.12]),[i*1.29,.44,z],steel,"steel",deck);
    for(let i=0;i<4;i++) add(name+"-brace"+i,box([1.46,.074,.083]),[(i+.5)*1.29,.45,z],
      "#acd6e6","steel",{...deck,rotation:[0,0,(i%2?1:-1)*.53]});
    add(name+"-lamp",box([.14,.14,.14]),[5.16,.91,z],gold,"signal",deck);
  }
  add("pivot",{kind:"note",text:"Fixed pivot"},[-2.6,0,1.28],gold,"signal");
  add("tip",{kind:"note",text:"Moving tip",anchor:{kind:"object",id:"leaf",point:[5.18,.1,.98]}},
    [0,0,0],"#91ffeb","signal");
  commands.push(
    {op:"camera",camera:{eye:[6.5,5.55,12.2],target:[0,.76,0]}},
    {op:"cue_capture",id:"down",label:"Closed",durationMs:100},
    {op:"transform",id:"leaf",rotation:[0,0,.74]},
    {op:"geometry",id:"channel",geometry:box([8.8,.68,4.15])},
    {op:"transform",id:"channel",position:[0,-1.31,0]},
    {op:"cue_capture",id:"up",label:"Open",durationMs:3400,tracks:[
      {id:"leaf",window:[.18,1],easing:[0,1]},
      {id:"channel",window:[0,.62],easing:[.15,.94]},
    ]},
  );
  return commands;
}

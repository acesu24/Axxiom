interface Projection {
  label:{
    offsetWidth:number;offsetHeight:number;matches(selector:string):boolean;
    style:{translate:string;setProperty(name:string,value:string):void};
    dataset:{callout?:string};
  };
  x:number;y:number;
}
export type Obstacle={x:number;y:number;w:number;h:number};
type Leader={x:number;y:number;dx:number;dy:number};
function intersect(a:Leader,b:Leader){
  const det=a.dx*b.dy-a.dy*b.dx;
  if(Math.abs(det)<1e-6)return false;
  const x=b.x-a.x,y=b.y-a.y;
  const t=(x*b.dy-y*b.dx)/det,u=(x*a.dy-y*a.dx)/det;
  return t>0 && t<1 && u>0 && u<1;
}

// Clip the finite leader against the padded text rectangle on both axes.
function crosses(line:Leader,box:Obstacle){
  let start=0,end=1;
  for(const axis of ["x","y"] as const){
    const low=box[axis]-3-line[axis];
    const high=low+(axis==="x"?box.w:box.h)+6;
    const delta=axis==="x"?line.dx:line.dy;
    if(delta===0){
      if(low>0 || high<0)return false;
      continue;
    }
    start=Math.max(start,Math.min(low/delta,high/delta));
    end=Math.min(end,Math.max(low/delta,high/delta));
    if(end<start)return false;
  }
  return true;
}

// Prefer empty space outward from the focus. Keep the pin at the projected
// anchor even when the text has to switch sides or move to a second row.
export function placeLabels(positions: Projection[], width: number, height: number, handles:{x:number,y:number}[]=[],ink:Obstacle[]=[]) {
  const placed: Array<{x:number;y:number;w:number;h:number}> = [];
  const leaders:Leader[]=[];
  for(const handle of handles)placed.push({x:handle.x-12,y:handle.y-12,w:24,h:24});
  const bottomPad = Math.min(48, Math.round(height * 0.08));
  const clampX = (v:number, max:number) => Math.round(Math.max(4,Math.min(v,max-4)));
  const clampY = (v:number, max:number) => Math.round(Math.max(4,Math.min(v,max-bottomPad)));
  const items=positions.map(({label,x,y})=>({label,x,y,w:label.offsetWidth,h:label.offsetHeight}));
  for (const {label,x,y,w,h} of items) {
    const note = !label.matches(".studio-dimension-label, .studio-drawing-label");
    const covers=(left:number,top:number)=>note && ink.some(p=>
      left<p.x+p.w+4 && left+w+4>p.x && top<p.y+p.h+4 && top+h+4>p.y);
    const penalty=(left:number,top:number)=>{
      if(!note)return 0;
      const box={x:left,y:top,w,h};
      const line={x,y,dx:(left+w/2>x?left:left+w)-x,dy:top+h-y};
      return (covers(left,top)?40:0)+(leaders.some(l=>crosses(l,box))?24:0)+
        (placed.some(p=>crosses(line,p))?24:0)+(leaders.some(l=>intersect(line,l))?16:0);
    };
    const reach=Math.min(84,width*.072);
    const sign=x<width*.5?-1:1;
    let best = {x:0,y:0,cost:Infinity};
    const sides=note?[sign,-sign]:[0];
    for (const side of sides) {
      for(const lift of (note?[.78,1.42,-.68,-1.35]:[0, .6,-.65])) {
        const left=clampX(side===0?x-w/2:side>0?x+reach:x-w-reach,width-w);
        const top=clampY(y-h-6-reach*lift,height-h);
        const hits=placed.filter(p=>left<p.x+p.w+8 && left+w+8>p.x && top<p.y+p.h+6 && top+h+6>p.y).length;
        const crowded=side!==0 && (side>0?left-x:x-left-w)<reach*.5;
        const cost=hits*150+penalty(left,top)+(crowded?12:0)+(side!==sign?2:0)+Math.abs(lift)+(lift<0?1:0);
        if (cost<best.cost) best={x:left,y:top,cost};
      }
    }
    // Crowded anchors can exhaust the nearby rows. Search vertically beside
    // the callout before accepting an overlap. The pin stays on the same point.
    if (best.cost >= 16) {
      const candidateXs = note
        ? [
            clampX(sign > 0 ? x + reach : x - w - reach, width - w),
            clampX(sign > 0 ? x - w - reach : x + reach, width - w),
            clampX(x - w / 2, width - w),
            clampX(x + reach * 1.9, width - w),
            clampX(x - w - reach * 1.9, width - w),
          ]
        : [
            clampX(x - w / 2, width - w),
            clampX(x + Math.max(24, w * 0.65), width - w),
            clampX(x - w - Math.max(24, w * 0.65), width - w),
            clampX(x + Math.max(48, w * 1.3), width - w),
            clampX(x - w - Math.max(48, w * 1.3), width - w),
          ];
      const stepY = Math.max(8, Math.round(h / 2));
      for (const left of new Set(candidateXs)) {
        for (let top = 4; top + h <= height - bottomPad; top += stepY) {
          if (placed.some(p => left < p.x + p.w + 8 && left + w + 8 > p.x && top < p.y + p.h + 6 && top + h + 6 > p.y)) continue;
          const distPenalty = Math.hypot(left + w / 2 - x, top + h / 2 - y) / Math.max(width, height, 1);
          const cost = penalty(left, top) + distPenalty * 4;
          if (cost < best.cost) best = { x: left, y: top, cost };
        }
      }
    }
    placed.push({...best,w,h});
    label.style.translate=best.x+"px "+best.y+"px";
    if (!note) continue;
    const dx=(best.x+w/2>x?best.x:best.x+w)-x;
    const dy=best.y+h-y;
    leaders.push({x,y,dx,dy});
    label.dataset.callout="";
    label.style.setProperty("--pin-x",x-best.x+"px");
    label.style.setProperty("--pin-y",y-best.y+"px");
    label.style.setProperty("--leader",Math.hypot(dx,dy)+"px");
    label.style.setProperty("--bearing",Math.atan2(dy,dx)+"rad");
  }
}

interface Projection { label: HTMLSpanElement; x: number; y: number }

// Prefer empty space outward from the focus. Keep the pin at the projected
// anchor even when the text has to switch sides or move to a second row.
export function placeLabels(positions: Projection[], width: number, height: number, handles:{x:number,y:number}[]=[]) {
  const placed: Array<{x:number;y:number;w:number;h:number}> = [];
  for(const handle of handles)placed.push({x:handle.x-12,y:handle.y-12,w:24,h:24});
  const clamp = (v:number, max:number) => Math.round(Math.max(4,Math.min(v,max-4)));
  const items=positions.map(({label,x,y})=>({label,x,y,w:label.offsetWidth,h:label.offsetHeight}));
  for (const {label,x,y,w,h} of items) {
    const note = !label.matches(".studio-dimension-label, .studio-drawing-label");
    const reach=Math.min(84,width*.072);
    const sign=x<width*.5?-1:1;
    let best = {x:0,y:0,cost:Infinity};
    const sides=note?[sign,-sign]:[0];
    for (const side of sides) {
      for(const lift of (note?[.78,1.42,-.68,-1.35]:[0, .6,-.65])) {
        const left=clamp(side===0?x-w/2:side>0?x+reach:x-w-reach,width-w);
        const top=clamp(y-h-6-reach*lift,height-h);
        const hits=placed.filter(p=>left<p.x+p.w+8 && left+w+8>p.x && top<p.y+p.h+6 && top+h+6>p.y).length;
        const crowded=side!==0 && (side>0?left-x:x-left-w)<reach*.5;
        const cost=hits*100+(crowded?12:0)+(side!==sign?2:0)+Math.abs(lift)+(lift<0?1:0);
        if (cost<best.cost) best={x:left,y:top,cost};
      }
    }
    // Crowded anchors can exhaust the nearby rows. Search vertically beside
    // the callout before accepting an overlap. The pin stays on the same point.
    if (note && best.cost>=100) {
      for (const side of sides) {
        const left = clamp(side>0 ? x+reach : x-w-reach,width-w);
        for (let top=4;top+h<=height-4;top+=Math.max(8,Math.round(h/2))) {
          if (placed.some(p=>left<p.x+p.w+8 && left+w+8>p.x && top<p.y+p.h+6 && top+h+6>p.y)) continue;
          const cost = Math.abs(top+h-y)/Math.max(height,1)+(side===sign?0:.2);
          if(cost<best.cost) best={x:left,y:top,cost};
        }
      }
    }
    placed.push({...best,w,h});
    label.style.translate=best.x+"px "+best.y+"px";
    if (!note) continue;
    const dx=(best.x+w/2>x?best.x:best.x+w)-x;
    const dy=best.y+h-y;
    label.dataset.callout="";
    label.style.setProperty("--pin-x",x-best.x+"px");
    label.style.setProperty("--pin-y",y-best.y+"px");
    label.style.setProperty("--leader",Math.hypot(dx,dy)+"px");
    label.style.setProperty("--bearing",Math.atan2(dy,dx)+"rad");
  }
}

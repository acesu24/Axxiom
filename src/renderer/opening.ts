import {beats} from "./opening-score";
import type {Horizon} from "./horizon";
import type {MysterySound} from "./sound";
import type {SpatialRenderer} from "./spatial";

function ease(t:number,from:number,to:number){
  const x=Math.max(0,Math.min(1,(t-from)/(to-from)));
  return x*x*(3-2*x);
}
function dip(t:number,at:number,hold:number){
  return ease(t,at,at+.035)*(1-ease(t,at+hold,at+hold+.095));
}

export function openAxiom(app:HTMLElement,world:SpatialRenderer|undefined,horizon:Horizon|undefined,
  sound:MysterySound,ready:()=>void){
  app.dataset.intro="black";
  world?.setSuspended(false);
  world?.setScene(null);
  world?.ignite(0);
  horizon?.open(0,0);
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const reduced=motion.matches;
  let score:ReturnType<MysterySound["opening"]>;
  try{score=sound.opening(reduced)}catch{/* Audio is optional on headless systems. */}
  const controller=new AbortController();
  const options={capture:true,signal:controller.signal};
  let frame=0,prelude=0;
  let epoch:number|undefined;
  let hiddenAt:number|undefined;
  const set=(name:string,value:number)=>app.style.setProperty("--intro-"+name,String(value));
  const end=()=>{
    if(controller.signal.aborted)return;
    controller.abort();
    cancelAnimationFrame(frame);
    if(hiddenAt!==undefined)score?.resume();
    score?.stop();
    world?.ignite(1);
    horizon?.open(1,1);
    delete app.dataset.intro;
    for(const key of ["globe","floor","light","title","slide","entry"])app.style.removeProperty("--intro-"+key);
    ready();
  };
  window.addEventListener("pagehide",end,options);
  window.addEventListener("pointerdown",e=>{
    if(app.dataset.intro==="black" || e.button!==0){
      e.stopImmediatePropagation();
      return;
    }
    end();
  },options);
  window.addEventListener("keydown",e=>{
    const ask=e.code==="Backquote" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="k");
    if(!ask)e.stopImmediatePropagation();
    if(e.repeat || e.isComposing)return;
    if(ask || e.key==="Escape" || e.key===" " || e.key==="Enter"){
      if(!ask)e.preventDefault();
      end();
    }
  },options);
  motion.addEventListener("change",end,options);
  let windowHidden=false;
  const foreground=()=>!windowHidden && !document.hidden && document.hasFocus();
  const syncPlayback=()=>{
    if(epoch===undefined)return;
    if(!foreground() && hiddenAt===undefined){
      hiddenAt=performance.now();
      score?.pause();
    }else if(foreground() && hiddenAt!==undefined){
      epoch+=performance.now()-hiddenAt;
      hiddenAt=undefined;
      score?.resume();
    }
  };
  document.addEventListener("visibilitychange",syncPlayback,options);
  const unsubscribe=(window.axiomLearner??window.axiom)?.onVisibility?.(visible=>{
    windowHidden=!visible;
    syncPlayback();
  });
  if(unsubscribe)controller.signal.addEventListener("abort",unsubscribe,{once:true});
  window.addEventListener("blur",syncPlayback,options);
  window.addEventListener("focus",syncPlayback,options);
  const tick=(now:number)=>{
    // Electron can paint the renderer before the window is shown.
    if(!foreground() || hiddenAt!==undefined){
      frame=requestAnimationFrame(tick);
      return;
    }
    if(epoch===undefined){
      epoch=now;
      try{prelude=score?.start()??0}catch{/* Do not wait for an unavailable audio output. */}
    }
    const t=(now-epoch)/1000-prelude;
    if(t>=(reduced?2.15:beats.end)){end();return}
    const entry=reduced?ease(t,1.75,2.15):ease(t,beats.entry,beats.end);
    const title=reduced?ease(t,.08,.3)*(1-entry):ease(t,beats.welcome,beats.welcome+.4)*(1-ease(t,beats.entry-.2,beats.entry+.35));
    const phase=reduced?(t<.08?"black":entry?"entry":"welcome")
      :t<beats.globe?"black":t<beats.flicker?"globe":t<beats.floor?"flicker":t<beats.rise?"floor"
      :t<beats.outage?"rise":t<beats.welcome?"outage":t<beats.entry?"welcome":"entry";
    if(app.dataset.intro!==phase)app.dataset.intro=phase;
    // A linear clock lets each model control the pace of individual particles.
    const ignition=reduced?1:Math.max(0,Math.min(1,(t-beats.globe)/((beats.impact-beats.globe)/.8)));
    const floor=reduced?1:ease(t,beats.floor,beats.floor+1.44);
    const rise=reduced?1:Math.min(1,Math.max(0,(t-beats.rise)/2.72));
    world?.ignite(ignition);
    horizon?.open(floor,rise);
    set("globe",reduced?1:ease(t,beats.globe,beats.globe+.14)*(1-.86*dip(t,beats.flicker,.085)-.42*dip(t,beats.flicker+.2,.049)));
    set("floor",reduced?1:ease(t,beats.floor,beats.floor+1.17));
    set("light",reduced?1:1-.94*dip(t,beats.outage,.15)-.32*dip(t,beats.outage+.27,.05));
    set("title",title);
    set("entry",entry);
    set("slide",reduced?0:1-entry);
    frame=requestAnimationFrame(tick);
  };
  // Let Electron present a black frame and compile the idle shaders first.
  frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(tick)});
}

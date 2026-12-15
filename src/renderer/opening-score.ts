import welcome from "./welcome.wav?inline";
import activation from "./activation.wav?inline";

// The original sequence resumes at the relay flicker after assembly.
export const beats={globe:.55,impact:3.35,flicker:4.18,floor:4.71,rise:5.79,outage:8.54,welcome:9,entry:10.69,end:11.69};

// All cues share the renderer's epoch. A separate bus makes an interrupted
// opening disposable without cutting off ordinary controls or the ambient bed.
export function openingScore(ctx:AudioContext, destination:AudioNode, reduced:boolean){
  const bus=ctx.createGain();
  bus.connect(destination);
  const voices:AudioScheduledSourceNode[]=[];
  const decode=(clip:string)=>ctx.decodeAudioData(
    Uint8Array.from(atob(clip.split(",")[1]),c=>c.charCodeAt(0)).buffer
  ).catch(()=>undefined);
  const voice=decode(welcome);
  const prelude=reduced?0:3.35;
  const announcement=reduced?undefined:decode(activation);
  const noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.55),ctx.sampleRate);
  const samples=noise.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  let disposed=false;
  const start=()=>{
    if(disposed || ctx.state!=="running")return 0;
    const epoch=ctx.currentTime+prelude;
    function cue(source:AudioScheduledSourceNode,signal:AudioNode,at:number,duration:number,volume:number,attack:number){
      const t=epoch+at;
      const env=ctx.createGain();
      env.gain.setValueAtTime(0,t);
      env.gain.linearRampToValueAtTime(volume,t+attack);
      env.gain.exponentialRampToValueAtTime(.0001,t+duration);
      signal.connect(env).connect(bus);
      voices.push(source);
      source.start(t);
      source.stop(t+duration+.01);
    }
    function tone(at:number,a:number,b:number,duration:number,volume:number,attack=.015,type:OscillatorType="sine"){
      const osc=ctx.createOscillator();
      osc.type=type;
      osc.frequency.setValueAtTime(a,epoch+at);
      osc.frequency.exponentialRampToValueAtTime(b,epoch+at+duration);
      cue(osc,osc,at,duration,volume,attack);
    }
    function air(at:number,hz:number,length:number,gain:number,attack=.002){
      const source=ctx.createBufferSource();
      source.buffer=noise;
      const filter=ctx.createBiquadFilter();
      filter.type="bandpass";
      filter.frequency.value=hz;
      source.connect(filter);
      cue(source,filter,at,length,gain,attack);
    }
    function relay(at:number,level:number){
      air(at,2400,.085,.20*level);
      air(at+.041,690,.13,.23*level);
      tone(at,196,36,.29,.115*level,.004,"triangle");
      tone(at+.012,1970,395,.145,.031*level);
    }
    if(!reduced){
      // Heel impact, sole and short reflections on the lab floor.
      for(const [i,offset] of [.12,.69,1.22].entries()){
        const at=offset-prelude;
        const weight=[.52,.77,1][i];
        for(const [delay,gain] of [[0,weight],[.087,.19*weight],[.163,.08*weight]]){
          tone(at+delay,155-i*8,49,.24,.22*gain,.003,"triangle");
          air(at+delay,920+i*90,.103,.34*gain);
          air(at+delay+.062,355,.19,.48*gain,.012);
          air(at+delay+.084,2350,.14,.09*gain,.017);
        }
      }
      tone(1.62-prelude,880,880,.21,.042);
      tone(1.71-prelude,1318,1318,.26,.031);
      const gather=beats.impact-beats.globe;
      tone(beats.globe,48,110,gather,.12,gather-.12);
      tone(beats.globe+.08,220,440,gather-.08,.045,gather-.21);
      // Increasingly close glass ticks, then a short intake and a bass strike.
      for(let i=0;i<12;i++){
        const u=i/12;
        tone(beats.globe+.12+(gather-.23)*(1-(1-u)**2),440*2**u,470*2**u,.23,.023+.012*u,.006);
      }
      air(beats.impact-.53,1480,.53,.21,.46);
      tone(beats.impact,139,37,.81,.32,.009);
      tone(beats.impact,78,48,.94,.18,.028);
      air(beats.impact,490,.45,.31);
      tone(beats.impact+.018,587.33,587.33,.88,.055);
      relay(beats.flicker,.72);
      air(beats.flicker+.19,3600,.12,.10);
      tone(beats.floor,112,46,1.6,.16);
      air(beats.floor,430,.50,.14,.14);
      for(const [i,hz] of [146.83,220,293.66,440,587.33].entries())
        tone(beats.rise+i*.32,hz*.99,hz,2.48-i*.24,.043,.32);
      air(beats.outage-.44,1200,.46,.12,.39);
      relay(beats.outage,1);
      tone(beats.outage+.29,73.42,73.42,1.75,.10,.09);
      for(const [i,hz] of [587.33,880,1174.66].entries())
        tone(beats.entry+i*.09,hz,hz,1.1,.032);
    }
    function speak(clip:typeof voice,at:number,speed:number){
      void clip.then(buffer=>{
        if(!buffer || disposed)return;
        const source=ctx.createBufferSource();
        source.buffer=buffer;
        source.playbackRate.value=speed;
        const level=ctx.createGain();
        level.gain.value=.77;
        source.connect(level).connect(bus);
        voices.push(source);
        source.start(epoch+at);
      });
    }
    if(announcement)speak(announcement,1.85-prelude,1);
    speak(voice,(reduced ? .18 : beats.welcome)-.06,.96);
    return prelude;
  };
  return {start,
    pause(){if(!disposed && ctx.state==="running")void ctx.suspend().catch(()=>{});},
    resume(){if(!disposed && ctx.state!=="closed")void ctx.resume().catch(()=>{});},
    stop(){
    disposed=true;
    if(ctx.state==="closed")return;
    const now=ctx.currentTime;
    bus.gain.setTargetAtTime(0,now,.008);
    for(const voice of voices)voice.stop(now+.05);
    window.setTimeout(()=>bus.disconnect(),100);
  }};
}

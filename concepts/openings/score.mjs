export function score(ctx,id,offset){
  const master=ctx.createGain()
  master.connect(ctx.destination)
  const epoch=ctx.currentTime-offset
  const delay=ctx.createDelay()
  const wet=ctx.createGain()
  const echo=ctx.createGain()
  const hp=ctx.createBiquadFilter()
  hp.frequency.value=id===2?2400:1450
  delay.delayTime.value=[.32,.20,.375][id]
  wet.gain.value=[.23,.099,.41][id]
  echo.gain.value=.37
  delay.connect(hp).connect(wet).connect(master)
  hp.connect(echo).connect(delay)
  function send(src,start,len,attack,level){
    const env=ctx.createGain(), t=Math.max(ctx.currentTime,epoch+start)
    env.gain.setValueAtTime(0,t)
    env.gain.linearRampToValueAtTime(level,t+attack)
    env.gain.exponentialRampToValueAtTime(.0001,t+len)
    src.connect(env);env.connect(master);env.connect(delay)
    return t
  }
  function note(start,freq,dur,vol,attack=.009,end=freq,type='sine'){
    if(start+dur<=offset)return
    if(start<offset){
      const gap=offset-start
      freq*=Math.pow(end/freq,gap/dur)
      vol=gap<attack?vol:vol*Math.pow(.0001/vol,(gap-attack)/(dur-attack))
      dur-=gap
      attack=Math.min(dur/2,Math.max(.006,attack-gap))
      start=offset
    }
    const o=ctx.createOscillator()
    const t=send(o,start,dur,attack,vol)
    o.type=type
    o.frequency.setValueAtTime(freq,t)
    o.frequency.exponentialRampToValueAtTime(end,t+dur)
    o.start(t);o.stop(t+dur)
  }
  function rush(start,dur,hz,level,attack){
    if(start<offset)return
    const b=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*dur),ctx.sampleRate)
    const data=b.getChannelData(0)
    let s=917
    for(let i=0;i<data.length;i++){s=Math.imul(1664525,s)+1013904223|0;data[i]=s/2147483648}
    const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
    src.buffer=b
    filter.type='bandpass'
    filter.frequency.value=hz
    src.connect(filter)
    const t=send(filter,start,dur,attack,level)
    src.start(t);src.stop(t+dur)
  }
  if(id===0){
    note(0,42,7.5,.142,2.83,56)
    rush(.02,4.9,320,.24,2.8)
    rush(2.34,1.9,1420,.096,.94)
    for(let i=0;i<13;i++){
      const t=.28+i*.383-i*i*.008
      note(t,[110,164.81,220,329.63][i%4],.83,.062)
      note(t,84,.18,.076,.005,43)
    }
    for(const f of [55,110,164.81,220,277.18,415.30])note(4.73,f,3.22,.096,1.02)
    rush(4.45,2.4,580,.13,.92)
    note(5.6,880,2.15,.042)
  }else if(id===1){
    rush(.03,1.18,3200,.067,.4)
    for(let j=0;j<8;j++){
      const t=2.15+j*.258
      rush(t,.14,1750,.12,.003)
      note(t,[329.63,369.99,493.88,554.37,659.25,739.99,987.77,1108.73][j],.48,.05,.006)
      note(t,196-j*9,.185,.072,.004,90,'triangle')
    }
    rush(4.96,.5,370,.32,.009)
    note(4.95,126,.7,.18,.002,48)
    for(const [i,f] of [164.81,246.94,329.63,415.30,493.88].entries()){
      note(5.23+i*.1,f,2.18,.066,.04)
      note(5.23+i*.1,f*2.003,1.47,.019)
    }
  }else{
    for(let i=0;i<15;i++){
      const f=[293.66,440,587.33,659.25,880,587.33,440][i%7]
      note(i*.375,f,1.9,.061,.078)
      note(i*.375,f*2.01,.8,.021,.024)
    }
    note(0,146.83,6.3,.1,1.5,73.42)
    for(const f of [73.42,146.83,220,277.18,329.63])note(3.05,f,4.93,.086,2.84)
    note(5.88,1174.66,1.84,.038)
  }
  return ()=>{
    master.gain.setTargetAtTime(0,ctx.currentTime,.026)
    setTimeout(()=>{master.disconnect();echo.disconnect()},160)
  }
}

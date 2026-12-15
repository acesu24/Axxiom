import {stage,ramp} from './stage.mjs'
import {bridge} from './bridge.mjs'
import {arch} from './arch.mjs'
import {resonance} from './resonance.mjs'
import {score} from './score.mjs'

const $=s=>document.querySelector(s)
const [image,ink]=document.querySelectorAll('canvas')
const ctx=ink.getContext('2d')
const buttons=[...document.querySelectorAll("nav button")]
const shots=[bridge(),arch(),resonance()]
const range=$('input')
const figure=$('figure')
const posters=[1.12,3.38,5.76]
let draw
try{draw=stage(image)}catch(e){
  figure.textContent='This player needs WebGL 2. Open in Chrome or Edge with graphics acceleration enabled.'
  throw e
}
function render(i,t,width=1440){
  const h=width*9/16
  draw(shots[i],t,width,h)
  if(ink.width!==width){ink.width=width;ink.height=h}
  ctx.clearRect(0,0,width,h)
  const lift=ramp(t,5.27,6.87)
  if(!lift)return
  ctx.save()
  ctx.scale(width/1440,width/1440)
  ctx.globalAlpha=lift
  if(i===0){
    const fade=ctx.createLinearGradient(0,455,0,810)
    fade.addColorStop(0,'rgba(3,13,29,0)')
    fade.addColorStop(1,'rgba(3,13,29,.93)')
    ctx.fillStyle=fade;ctx.fillRect(0,455,1440,355)
  }
  ctx.translate(720,[689,420,687][i]+(1-lift)*16)
  ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.fillStyle=i===1?'#122d49':'#f2ffff'
  ctx.font=i===1?'60px Georgia,serif':'400 54px "Segoe UI",Arial,sans-serif'
  ctx.shadowColor=i===1?'transparent':'#041022'
  ctx.shadowBlur=12*width/1440
  const spacing=(i===1?67:75)+(1-lift)*16
  Array.from('AXIOM').forEach((l,j)=>ctx.fillText(l,spacing*(j-2),0))
  ctx.restore()
}
function still(i,t,width){
  render(i,t,width)
  const c=document.createElement('canvas')
  c.width=image.width;c.height=image.height
  const out=c.getContext('2d')
  out.drawImage(image,0,0);out.drawImage(ink,0,0)
  return c.toDataURL('image/jpeg',.94)
}
window.frame=still
window.studioMix=async i=>{
  const ctx=new OfflineAudioContext(1,8*44100,44100)
  score(ctx,i,0)
  const mix=await ctx.startRendering()
  const samples=mix.getChannelData(0)
  let pcm=new Int16Array(samples.length),peak=0
  for(let n=0;n<pcm.length;n++){
    const sample=samples[n]*Math.min(1,(pcm.length-n)/2205)
    peak=Math.max(peak,Math.abs(sample))
    pcm[n]=Math.round(sample*32767)
  }
  let raw=''
  const data=new Uint8Array(pcm.buffer)
  for(let j=0;j<data.length;j+=8192)raw+=String.fromCharCode(...data.subarray(j,j+8192))
  return {raw:btoa(raw),peak}
}
let id=0,elapsed=0,start=0,playing=false,muted=false,chain=false,audio,stop,frame=0
function display(){
  range.value=elapsed
  $('output').value=elapsed.toFixed(1)+' / 8 s'
  $('#play').textContent=playing?'Ⅱ Pause':elapsed>=8?'↺ Replay':'▶ Play'
  buttons.forEach((b,i)=>b.setAttribute('aria-current',String(i===id)))
}
function hush(){stop?.();stop=null}
function music(){
  hush()
  if(!playing||muted||!window.AudioContext)return
  audio??=new AudioContext()
  void audio.resume()
  stop=score(audio,id,elapsed)
}
function pause(){
  cancelAnimationFrame(frame)
  playing=false
  hush()
  display()
}
function run(){
  elapsed=Math.min(8,(performance.now()-start)/1000)
  render(id,elapsed)
  display()
  if(elapsed>=8){
    if(chain&&id<2){choose(id+1,true);return}
    pause();chain=false
  }else frame=requestAnimationFrame(run)
}
function play(){
  if(elapsed>=8)elapsed=0
  playing=true
  music()
  start=performance.now()-elapsed*1000
  run()
}
function choose(i,sequence=false){
  pause()
  chain=sequence
  id=i;elapsed=0;play()
}
function seek(n){
  const wasPlaying=playing
  pause()
  elapsed=Math.min(8,Math.max(0,n))
  if(wasPlaying&&elapsed<8)play()
  else {render(id,elapsed);display()}
}
function toggle(){if(playing)pause();else play()}
function full(){if(document.fullscreenElement)document.exitFullscreen();else figure.requestFullscreen()}
$('#play').onclick=toggle
$('#all').onclick=()=>choose(0,true)
$('#sound').onclick=()=>{muted=!muted;$('#sound').textContent=muted?'Muted':'Sound on';music()}
$('#full').onclick=full
range.oninput=()=>seek(Number(range.value))
figure.onclick=toggle
figure.ondblclick=full
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return
  const k=e.key.toLowerCase()
  if(['a','b','c'].includes(k))choose(k.charCodeAt(0)-97)
  if(k===' '){e.preventDefault();toggle()}
  if(k==='f')full()
  if(k==='arrowleft'||k==='arrowright'){e.preventDefault();seek(elapsed+(k==='arrowleft'?-.5:.5))}
})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)pause()})
buttons.forEach((b,i)=>{
  b.querySelector('img').src=still(i,posters[i],400)
  b.onclick=()=>choose(i)
})
render(0,0)
display()

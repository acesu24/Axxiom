import assert from "node:assert/strict";
import {mkdir,mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import electron from "electron";
import {_electron} from "playwright";

const evidence=resolve("test-results/opening");
await mkdir(evidence,{recursive:true});
const profile=await mkdtemp(join(tmpdir(),"axiom-intro-"));
const app=await _electron.launch({executablePath:electron,args:[".","--axiom-windowed","--axiom-mock","--force-device-scale-factor=1"],
  env:{...process.env,AXIOM_DATA_DIR:profile}});
try{
  const page=await app.firstWindow();
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.text().includes("Shader Error"))errors.push(m.text())});
  const shoot=async name=>{
    const shot=await app.evaluate(async({BrowserWindow})=>{
      const win=BrowserWindow.getAllWindows()[0];
      const image=await win.webContents.capturePage();
      const rgba=image.toBitmap();
      let high=0;
      for(let i=0;i<rgba.length;i+=4)high=Math.max(high,rgba[i],rgba[i+1],rgba[i+2]);
      return {high,audible:win.webContents.isCurrentlyAudible(),data:image.toPNG().toString("base64")};
    });
    await writeFile(join(evidence,name+".png"),Buffer.from(shot.data,"base64"));
    return {high:shot.high,audible:shot.audible};
  };
  await page.locator("#app[data-renderer]").waitFor();
  const black=await shoot("black");
  assert.equal(black.high,0);
  const history=page.evaluate(()=>new Promise(resolve=>{
    const app=document.querySelector("#app");
    const events=[];
    function sample(){
      const phase=app.dataset.intro;
      const style=getComputedStyle(app);
      events.push({phase,globe:Number(style.getPropertyValue("--intro-globe")),floor:Number(style.getPropertyValue("--intro-floor")),
        light:Number(style.opacity),ui:Number(getComputedStyle(document.querySelector(".controls")).opacity),
        x:document.querySelector(".wordmark").getBoundingClientRect().left,
        y:document.querySelector(".controls").getBoundingClientRect().bottom});
      if(phase)requestAnimationFrame(sample);else resolve(events);
    }
    sample();
  }));
  const wait=phase=>page.locator('#app[data-intro="'+phase+'"]').waitFor({timeout:15000});
  const frames={};
  for(const [phase,delay] of [["globe",870],["floor",510],["rise",1280],["welcome",520],["entry",120]]){
    await wait(phase);
    await page.waitForTimeout(delay);
    // Start observing the next phase while Electron encodes this frame.
    frames[phase]=shoot(phase);
  }
  const events=await history;
  for(const phase of Object.keys(frames))frames[phase]=await frames[phase];
  console.log("Startup",events.length,frames);
  assert.deepEqual([...new Set(events.map(e=>e.phase).filter(Boolean))],
    ["black","globe","flicker","floor","rise","outage","welcome","entry"]);
  assert.ok(events.some(e=>e.phase==="flicker" && e.globe<.6));
  assert.ok(events.some(e=>e.phase==="outage" && e.light<.5));
  assert.ok(events.some(e=>e.phase==="entry" && e.ui>.1 && e.ui<.9));
  assert.ok(events.at(-1).x>events[0].x+60 && events.at(-1).y<events[0].y-48);
  assert.ok(events.every(e=>!e.phase || e.phase==="entry" || e.ui===0));
  assert.ok(frames.welcome.audible);
  assert.equal(await page.locator("#opening-title").textContent(),"Welcome to Axiom");
  await shoot("ready");
  if(process.env.AXIOM_CAPTURE_SCORE==="1"){
    // Tap this isolated test page's master bus only. No microphone or system capture.
    await page.addInitScript(()=>{
      const connect=AudioNode.prototype.connect;
      AudioNode.prototype.connect=function(dest,...args){
        if(dest===this.context.destination && !window.samples){
          const ctx=this.context;
          const samples=window.samples=[];
          window.rate=ctx.sampleRate;
          const node=ctx.createScriptProcessor(2048,1,1);
          node.onaudioprocess=e=>samples.push(...e.inputBuffer.getChannelData(0));
          connect.call(this,node);
          connect.call(node,dest);
        }
        return connect.call(this,dest,...args);
      };
    });
    await page.reload();
    await page.locator("#app:not([data-intro])").waitFor();
    const recorded=await page.evaluate(()=>{
      const pcm=new Int16Array(samples.length);
      let peak=0;
      for(let i=0;i<samples.length;i++){
        peak=Math.max(peak,Math.abs(samples[i]));
        pcm[i]=Math.round(samples[i]*32767);
      }
      let data="";
      const bytes=new Uint8Array(pcm.buffer);
      for(let j=0;j<bytes.length;j+=8192)data+=String.fromCharCode(...bytes.subarray(j,j+8192));
      return {data:btoa(data),peak,rate};
    });
    const pcm=Buffer.from(recorded.data,"base64");
    console.log("Score seconds, peak",pcm.length/2/recorded.rate,recorded.peak);
    assert.ok(recorded.peak>.05 && recorded.peak<1);
    const header=Buffer.alloc(44);
    header.write("RIFF");header.writeUInt32LE(pcm.length+36,4);header.write("WAVEfmt ",8);
    header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);
    header.writeUInt32LE(recorded.rate,24);header.writeUInt32LE(2*recorded.rate,28);
    header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write("data",36);
    header.writeUInt32LE(pcm.length,40);
    await writeFile(join(evidence,"score.wav"),Buffer.concat([header,pcm]));
  }
  const model=page.locator("#set-model");
  assert.equal(await model.inputValue(),"axiom");
  await page.click("#open-settings");
  await model.selectOption("ayala");
  await page.click("#replay-opening");
  await wait("black");
  await page.mouse.click(80,80);
  await page.keyboard.press("a");
  await wait("globe");
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].hide());
  await new Promise(resolve=>setTimeout(resolve,4000));
  await app.evaluate(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows()[0];
    win.show();
    win.focus();
  });
  await wait("globe");
  await page.keyboard.press("Escape");
  await page.locator("#app:not([data-intro])").waitFor();
  await page.waitForTimeout(800);
  await shoot("ayala");
  await page.locator("#toggle-sound").click();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(800,720));
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.reload();
  await wait("welcome");
  assert.equal(await model.inputValue(),"ayala");
  await page.waitForTimeout(610);
  assert.equal((await shoot("compact")).audible,false);
  await page.keyboard.press("Backquote");
  await page.locator("#app:not([data-intro])").waitFor();
  assert.ok(await page.locator("#question").evaluate(el=>el===document.activeElement));
  await page.keyboard.press("Escape");
  await page.click("#open-settings");
  await model.selectOption("axiom");
  await page.click("#close-settings");
  assert.equal(await model.inputValue(),"axiom");
  assert.deepEqual(errors,[]);
  console.log("Opening, sound, muted compact view, reduced motion and keyboard skip passed.");
}finally{
  await app.close();
  await rm(profile,{recursive:true,force:true});
}

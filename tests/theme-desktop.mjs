import assert from "node:assert/strict";
import {mkdir,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import electron from "electron";
import {_electron} from "playwright";

const evidence=resolve("test-results/themes");
await mkdir(evidence,{recursive:true});
const profile=await mkdtemp(join(tmpdir(),"axiom-themes-"));
import {StudioSession} from "../build/node/src/runtime/studio-session.js";
const session=new StudioSession(join(profile,"live-scene.json"));
const commands=[
  {op:"add",object:{id:"beam",label:"Steel beam",finish:"steel",color:"#69dfea",geometry:{kind:"box",size:[7,.55,1]}}},
  ...[-2.8,2.8].map((x,i)=>({op:"add",object:{id:"support"+i,label:"Support "+i,position:[x,-.78,0],finish:"concrete",color:"#98aac2",geometry:{kind:"box",size:[.6,1,1.35]}}})),
  {op:"add",object:{id:"load",label:"P",position:[0,2.45,0],color:"#ffad58",geometry:{kind:"arrow",vector:[0,-2.1,0]}}},
  {op:"camera",camera:{eye:[4,3,10],target:[0,.45,0]}}
];
assert.ok((await session.apply({baseRevision:0,commands})).ok);
assert.equal(session.snapshot().objects.length,4);
await session.close();
const app=await _electron.launch({executablePath:electron,args:[".","--axiom-live","--axiom-windowed","--force-device-scale-factor=1"],
  env:{...process.env,AXIOM_DATA_DIR:profile}});
try{
  const page=await app.firstWindow();
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.text().includes("Shader Error"))errors.push(m.text())});
  await page.waitForSelector("#app[data-renderer]",{state:"attached"});
  await page.keyboard.press("Escape");
  await page.waitForSelector('#app[data-mode="study"]');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1080,700));
  for(const id of ["cyan","rose","ember","pearl","lime","twilight","obsidian","aurora","emerald","blueprint"]){
    await page.click("#open-settings");
    await page.locator('[data-theme-id="'+id+'"]').click();
    if(id==="rose")await page.screenshot({path:join(evidence,"menu.png")});
    await page.click("#close-settings");
    await page.waitForTimeout(460);
    assert.equal(await page.locator("html").getAttribute("data-theme"),id);
    await page.screenshot({path:join(evidence,"study-"+id+".png")});
  }
  await page.click("#open-settings");
  await page.click("#settings-home");
  await page.waitForSelector('#app[data-mode="idle"]');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(800,650));
  for(const id of ["rose","ember","pearl","lime","twilight"]){
    for(const name of ["axiom","ayala"]){
      await page.click("#open-settings");
      await page.selectOption("#set-model",name);
      await page.locator('[data-theme-id="'+id+'"]').click();
      await page.click("#close-settings");
      await page.waitForTimeout(400);
      await page.screenshot({path:join(evidence,name+"-"+id+".png")});
    }
  }
  await page.reload();
  await page.waitForSelector('html[data-theme="twilight"]',{state:"attached"});
  assert.equal(await page.inputValue("#set-model"),"ayala");
  assert.deepEqual(errors,[]);
  console.log("Beam, both particle models and persistence passed.");
}finally{
  await app.close();
  await rm(profile,{recursive:true,force:true});
}

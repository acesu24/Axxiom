import assert from "node:assert/strict";
import {mkdtemp,rm,mkdir,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import electron from "electron";
import {_electron} from "playwright";

const live=process.argv.includes("--live");
const profile=await mkdtemp(join(tmpdir(),"axiom-live-test-"));
const evidence=resolve("test-results/live");
await mkdir(evidence,{recursive:true});
let app;
async function launch(){
  app=await _electron.launch({executablePath:electron,args:[".","--axiom-live","--axiom-windowed","--force-device-scale-factor=1"],
    env:{...process.env,AXIOM_DATA_DIR:profile,...(!live && {AXIOM_AGY_PATH:join(profile,"agy.exe")})}});
  const page=await app.firstWindow();
  await page.getByText("AGY · Live",{exact:true}).waitFor();
  return page;
}
async function submit(page,text){
  await page.keyboard.press("Backquote");
  await page.locator("#question").fill(text);
  await page.keyboard.press("Enter");
}
const load=page=>page.evaluate(()=>window.axiomLearner.load());
try{
  let page=await launch();
  if(!live){
    await assert.rejects(()=>page.evaluate(()=>window.axiomLearner.ask(" ")));
  }
  await submit(page,"Show a head-to-tail force triangle for 6 kN east and 8 kN up. Use one scene unit per kN. Label the components and the resultant.");
  if(!live){
    await page.locator("#app[data-status=error]").waitFor({timeout:12000});
    assert.equal((await load(page)).scene.revision,0);
    await page.evaluate(()=>{window.location.href="https://example.invalid/"});
    await page.waitForTimeout(250);
    assert.equal(page.url(),"axiom://app/");
    console.log("Missing executable reported, scene unchanged.");
    await app.close();
    const {blankStudio,applyStudioCommands}=await import("../build/node/src/shared/studio-engine.js");
    const {studioRequestSchema}=await import("../build/node/src/shared/studio.js");
    const scene=applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands:[
      {op:"add",object:{id:"panel",label:"Panel",geometry:{kind:"box",size:[1,1,1]}}},
      {op:"model",model:{inputs:[{name:"W",value:1,min:1,max:3,unit:"m"}],formulas:[],
        bindings:[{id:"panel",path:"geometry.size.0",expression:"W"}]}},
      {op:"explore",explore:{name:"W",label:"Width (m)",step:0.25}},
      {op:"inspect",targets:["panel"]},
    ]}));
    await writeFile(join(profile,"live-scene.json"),JSON.stringify(scene));
    page=await launch();
    await submit(page,"Change width to 2.5 m");
    await page.locator("#study-reply").filter({hasText:"W = 2.5 m"}).waitFor({timeout:12000});
    const saved=await load(page);
    assert.equal(saved.scene.objects[0].geometry.size[0],2.5);
    assert.equal(saved.diagnostics.at(-1).stage,"local-control");
    console.log("Local control without CLI",saved.diagnostics.at(-1).ms,"ms");
  }else{
    let ids;
    for(const n of [1,2]){
      if(n===2)await submit(page,"Reverse only the vertical component. Keep the same arrows and show the new angle below east.");
      const deadline=Date.now()+240000;
      for(;;){
        const {state}=await load(page);
        if(state.failure || (!state.pending && state.sequence>=2*n))break;
        assert.ok(Date.now()<deadline,"Timed out waiting for AGY");
        await page.waitForTimeout(500);
      }
      const {state,scene}=await load(page);
      assert.ok(!state.failure,state.failure);
      assert.equal(scene.revision,n);
      const arrows=scene.objects.filter(o=>o.geometry.kind==="arrow");
      console.log(n,state.reply.text,arrows.map(o=>[o.id,o.geometry.vector]));
      assert.ok(arrows.length>=3);
      const vectors=arrows.map(o=>o.geometry.vector);
      for(const [dx,dy] of [[6,0],[0,n===1?8:-8],[6,n===1?8:-8]])
        assert.ok(vectors.some(([x,y,z])=>x===dx && y===dy && z===0),"Unexpected component or scale");
      if(ids)assert.deepEqual(arrows.map(o=>o.id).sort(),ids);
      ids=arrows.map(o=>o.id).sort();
      await page.locator("#study-reply").filter({hasText:state.reply.text}).waitFor();
      await page.waitForTimeout(4000);
      await page.screenshot({path:join(evidence,"turn"+n+".png")});
    }
    await submit(page,"Draw a third diagram.");
    await page.locator("#stop").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#app[data-status=idle]").waitFor();
    assert.equal((await load(page)).state.pending,null);
    await app.close();
    page=await launch();
    assert.equal((await load(page)).scene.revision,2);
    console.log("Cancellation and restart passed.");
  }
}finally{
  await app?.close();
  await rm(profile,{recursive:true,force:true,maxRetries:3});
}

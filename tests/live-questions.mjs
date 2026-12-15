import assert from "node:assert/strict";
import {mkdtemp,rm,mkdir,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import electron from "electron";
import {_electron} from "playwright";

const questions=["can you show me what happens in weirs","show me how resultant work",
  "Why does a tangent tell me the slope of a curve?",
  "Why does water push harder at the bottom of a tank?",
  "Why is a deeper beam harder to bend?"];
const dir=resolve(process.env.AXIOM_QUESTIONS_DIR??"test-results/questions");
await mkdir(dir,{recursive:true});
const selected=process.argv.slice(2);
for(const [index,question] of questions.entries()){
  const name="question-"+(index+1);
  if(selected.length && !selected.includes(name))continue;
  const profile=await mkdtemp(join(tmpdir(),"axiom-natural-"));
  let app;
  try{
    app=await _electron.launch({executablePath:electron,args:[".","--axiom-live","--axiom-windowed","--force-device-scale-factor=1"],
      env:{...process.env,AXIOM_DATA_DIR:profile}});
    const page=await app.firstWindow();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.getByText("AGY · Live",{exact:true}).waitFor();
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1280,720));
    const read=()=>page.evaluate(()=>window.axiomLearner.load());
    assert.equal((await read()).scene.revision,0);
    await page.keyboard.press("Backquote");
    await page.locator("#question").fill(question);
    await page.keyboard.press("Enter");
    const start=Date.now();
    let count=0;
    console.log(name,"submitted",question);
    for(;;){
      const {state,diagnostics}=await read();
      for(const item of diagnostics.slice(count)) console.log(name,item);
      count=diagnostics.length;
      if(!state.pending && state.sequence>=2)break;
      assert.ok(Date.now()-start<380000,"Turn timeout");
      await page.waitForTimeout(500);
    }
    const result=await read();
    const {scene,state}=result;
    console.log(name,state.failure??state.reply?.text,scene.objects.map(o=>o.id));
    await writeFile(join(dir,name+".json"),JSON.stringify(result,null,2));
    await page.waitForTimeout(5000);
    await page.screenshot({path:join(dir,name+".png")});
    assert.equal(state.failure,undefined);
    assert.equal(scene.revision,1);
    assert.ok(scene.objects.some(o=>o.geometry.kind!=="note"));
    assert.equal(result.diagnostics.at(-1)?.stage,"presented");
    await page.locator("#study-reply").filter({hasText:state.reply.text}).waitFor();
    assert.deepEqual(errors,[]);
  }catch(e){
    console.error(name,e.message);
    process.exitCode=1;
  }finally{
    await app?.close();
    await rm(profile,{recursive:true,force:true,maxRetries:3});
  }
}

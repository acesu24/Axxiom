// Replay the local coach's recorded command batches through the real learner.
import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import {mkdir,mkdtemp,rm,readFile,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {createServer} from "node:net";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import electron from "electron";
import {_electron} from "playwright";
import {first} from "./cele-first.mjs";

const root=fileURLToPath(new URL("..",import.meta.url));
const load=async file=>JSON.parse(await readFile(resolve(root,"docs/benchmarks/cele-01",file+".json"),"utf8"));
const cases=await load("draw");
const initial=process.argv.includes("--initial");
const pinMode=process.argv.includes("--surface")?"surface":process.argv.includes("--fixed")?"fixed":null;
const contextMode=process.argv.includes("--context");
const chain=contextMode||pinMode||process.argv.includes("--chain")?await import("./cele-chain.mjs"):null;
const diagram=!!chain||process.argv.includes("--diagram");
const narrow=process.argv.includes("--narrow");
const follow=initial?null:(await import("./cele-follow.mjs")).follow;
const asks=initial?[]:await load("follow");
const folder=resolve(root,"test-results","cele-01",contextMode?"context"+(narrow?"-narrow":""):pinMode?pinMode+(narrow?"-narrow":""):chain?(narrow?"chain-narrow":"chain"):diagram?(narrow?"diagram-narrow":"diagram"):initial?"first":"replay");
await mkdir(folder,{recursive:true});
const profile=await mkdtemp(resolve(tmpdir(),"axiom-cele-"));
const token=randomBytes(32).toString("base64url");
const socket=createServer();
await new Promise((yes,no)=>socket.once("error",no).listen(0,"127.0.0.1",yes));
const {port}=socket.address();
await new Promise(done=>socket.close(done));
const client=new Client({name:"cele-01-replay",version:"1"});
const errors=[],records=[];
let app;
async function call(name,args={}) {
  const result=await client.callTool({name,arguments:args});
  assert.ok(!result.isError && result.structuredContent,JSON.stringify(result.content).slice(0,600));
  return result.structuredContent;
}
async function until(name,ready) {
  const end=Date.now()+25000;
  do {
    const state=await call(name);
    if(ready(state))return state;
    await delay(120);
  } while(Date.now()<end);
  throw Error(name+" timeout");
}

try {
  app=await _electron.launch({cwd:root,executablePath:electron,
    args:[".","--axiom-operator","--axiom-windowed","--force-device-scale-factor=1"],
    env:{...process.env,AXIOM_OPERATOR_PORT:String(port),AXIOM_OPERATOR_TOKEN:token,AXIOM_DATA_DIR:profile}});
  const page=await app.firstWindow();
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error" && /shader|webglprogram/i.test(m.text())) errors.push(m.text())});
  await page.locator('#app[data-mode="idle"]').waitFor();
  await page.emulateMedia({reducedMotion:"reduce"});
  await app.evaluate(({BrowserWindow},width)=>BrowserWindow.getAllWindows()[0].setContentSize(width,900),narrow?900:1500);
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+port+"/mcp"),
    {requestInit:{headers:{Authorization:"Bearer "+token}}}));
  if(diagram) {
    await delay(450);
    await page.screenshot({path:resolve(folder,"idle.png")});
  }
  for(const {id,question} of cases) {
    if(chain&&id!=="MSTE2")continue;
    let prior;
    for(const stage of chain?["first","next",...Object.keys(chain.questions)]:initial?["first"]:["first","next"]) {
      const name=id+"-"+stage;
      const prompt=stage==="first"?question:chain?.questions[stage]??asks.find(q=>q.id===id).question;
      await page.keyboard.press("Backquote");
      await page.locator("#question").fill(prompt);
      await page.locator("#question").press("Enter");
      const {pending}=await until("coach_read",s=>s.pending?.question===prompt);
      const current=await call("scene_inspect");
      const plan=stage==="first"? first(id) : stage==="next"? follow(id,current,prior):chain.extend(stage,current,prior);
      const {commands,text,expected}=plan;
      if (diagram) {
        const inspection=commands.at(-1);
        assert.equal(inspection.op,"inspect");
        inspection.diagram=true;
        if(pinMode && stage==="equal"){
          commands.splice(-1,0,{op:"camera",camera:{eye:[8,5,3],target:[0,1.2,0]}});
          inspection.pins=[{id:"volumeLabel",surface:pinMode==="surface"},{id:"tip"}];
        }
        if (id==="PSAD1") {
          inspection.targets=["plate","head","upper","lower"];
          inspection.overlayArrows=["upper","lower"];
        }
      }
      if(stage!=="first")assert.ok(!commands.some(c=>c.op==="clear"));
      const response={turnId:pending.id,baseRevision:current.revision,commands,text};
      let receipt;
      if(contextMode){
        const readContext=async()=> (await call("coach_read",{includeContext:true})).context;
        const context=await readContext();
        assert.equal(context.recent.length,records.length);
        assert.equal(context.revision,current.revision);
        if(stage==="first"){
          commands.splice(-1,0,{op:"lesson",lesson:{
            goal:"Show how cone dimensions change while volume stays fixed.",
            assumptions:["No material is added or removed."],focus:[{id:"pile",role:"Stockpile"}],hold:["volume"],
          }});
        }else{
          assert.ok(Math.abs(context.lesson.hold[0].value-4*Math.PI)<1e-7);
          assert.equal(context.recent.at(-1).question,records.at(-1).prompt);
        }
        if(stage==="section"){
          const bad={...response,commands:[{op:"set",name:"fixed",value:10},commands.at(-1)]};
          const rejected=await call("coach_preview",bad);
          assert.equal(rejected.status,"invalid");
          assert.equal(rejected.verification.check,"volume");
          assert.equal((await call("coach_respond",bad)).receipt.ok,false);
          assert.deepEqual(await readContext(),context);
          assert.deepEqual(await call("scene_inspect"),current);
        }
        if(stage==="equal"){
          commands.find(c=>c.op==="model").model.checks=[
            {name:"sumParts",left:[{quantity:"top"},{quantity:"bottom"}],right:{quantity:"volume"}},
            {name:"equalParts",left:[{quantity:"top"}],right:{quantity:"bottom"}},
          ];
          commands.splice(-1,0,{op:"lesson",lesson:{...context.lesson,
            goal:"Preserve the total volume and an equal split as radius changes.",
            focus:[...context.lesson.focus,{id:"cap",role:"Upper cone"}],
            hold:["volume","share"],checks:["sumParts","equalParts"]}});
        }
        if(stage==="restore"){
          const original=context.recent.flatMap(t=>t.changes).find(q=>q.name==="r").from;
          assert.equal(original,2);
          commands.find(c=>c.op==="set"&&c.name==="r").value=original;
          assert.deepEqual(context.lesson.checks,["sumParts","equalParts"]);
        }
        const draft=await call("coach_preview",response);
        assert.equal(draft.status,"ready",draft.message);
        assert.deepEqual(await readContext(),context);
        ({receipt}=await call("coach_present",{previewId:draft.previewId}));
        assert.equal((await readContext()).recent.length,records.length+1);
      }else ({receipt}=await call("coach_respond",response));
      assert.ok(receipt.ok,name+": "+receipt.message);
      await page.locator("#study-reply").waitFor({state:"visible"});
      await page.waitForFunction(t=>document.querySelector("#study-reply")?.textContent===t,text);
      const scene=await call("scene_inspect");
      assert.equal(scene.revision,current.revision+1);
      const readback=await until("scene_observe",s=>s.view?.revision===scene.revision && s.view.views[0].inspection);
      prior=readback;
      const view=readback.view.views[0];
      const numbers=Object.fromEntries(readback.quantities.map(q=>[q.name,q.value]));
      const wrong=Object.keys(expected).filter(k=>!(Math.abs(expected[k]-numbers[k])<1e-7));
      const hiddenNotes=scene.objects.filter(o=>o.visible && o.geometry.kind==="note" &&
        !view.objects.some(v=>v.id===o.id && v.state==="visible")).map(o=>o.id);
      const lost=stage!=="first"?current.objects.filter(o=>!scene.objects.some(x=>x.id===o.id)).map(o=>o.id):[];
      const issues={wrong,hiddenNotes,lost,remaining:view.inspection.remaining,warnings:view.warnings??[]};
      const png=await page.screenshot({path:resolve(folder,name+".png"),animations:"disabled"});
      const record={id,stage,prompt,expected,issues,text,commands,scene,readback,
        imageSha256:createHash("sha256").update(png).digest("hex")};
      records.push(record);
      if(pinMode && stage==="equal")console.log("Pin report",view.inspection.pins);
      await writeFile(resolve(folder,name+".json"),JSON.stringify(record,null,2));
      console.log(name,JSON.stringify({numbers,issues}));
    }
  }
  assert.deepEqual(errors,[]);
  assert.equal(records.length,initial||chain?6:12);
  if(chain)chain.audit(records);
  if(pinMode){
    const view=records[4].readback.view.views[0];
    const [base,tip]=view.inspection.pins;
    assert.equal(base.blocker,"cap");
    assert.equal(base.state,pinMode==="surface"?"moved":"blocked");
    assert.equal(tip.state,"clear");
    assert.equal(records[5].readback.view.views[0].inspection.pins,undefined);
  }
  await writeFile(resolve(folder,"index.json"),JSON.stringify(records.map(({id,stage,issues,imageSha256})=>
    ({id,stage,issues,imageSha256})),null,2));
  if(records.some(r=>Object.values(r.issues).some(items=>items.length))) process.exitCode=1;
} finally {
  try {await client.close()} finally {await app?.close();await rm(profile,{recursive:true,force:true})}
}

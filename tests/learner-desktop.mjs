import { readFile } from "node:fs/promises";
import { bridgeMotion } from "./bridge-motion.mjs";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import electronPath from "electron";
import { _electron } from "playwright";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const evidence = resolve(process.env.AXIOM_EVIDENCE_DIR ?? resolve(root, "test-results", "learner"));
const profile = await mkdtemp(resolve(tmpdir(), "axiom-learner-"));
const errors = [];
let desktop;
let client;

async function launch() {
  const socket = createServer();
  await new Promise((ready, fail) => socket.once("error", fail).listen(0, "127.0.0.1", ready));
  const { port } = socket.address();
  await new Promise((done, fail) => socket.close(error => error ? fail(error) : done()));
  const token = randomBytes(32).toString("base64url");
  desktop = await _electron.launch({
    cwd: root,
    executablePath: electronPath,
    args: [".", "--axiom-operator", "--axiom-windowed", "--force-device-scale-factor=1"],
    env: { ...process.env, AXIOM_DATA_DIR: profile, AXIOM_OPERATOR_PORT: String(port), AXIOM_OPERATOR_TOKEN: token },
  });
  const page = await desktop.firstWindow();
  page.on("console", msg => { if (msg.type()==="error" && /shader|WebGLProgram/i.test(msg.text())) errors.push(msg.text()); });
  page.on("pageerror", error => errors.push(error.message));
  await page.locator("#app[data-status]").waitFor();
  client = new Client({ name: "axiom-learner-desktop-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
    requestInit: { headers: { Authorization: "Bearer " + token } },
  }));
  return page;
}

async function close() {
  try {
    await client?.close();
  } finally {
    client = undefined;
    const instance = desktop;
    desktop = undefined;
    await instance?.close();
  }
}

const call = (name, args = {}) => client.callTool({ name, arguments: args });

async function read(name) {
  const result = await call(name);
  assert.notEqual(result.isError, true, JSON.stringify(result.content));
  assert.ok(result.structuredContent, name + " returned no structured content");
  return result.structuredContent;
}

async function waitUntil(readState, matches, message) {
  const deadline = Date.now() + 10_000;
  let state;
  do {
    state = await readState();
    if (matches(state)) return state;
    await sleep(75);
  } while (Date.now() < deadline);
  assert.fail(message + ": " + JSON.stringify(state));
}

async function ask(page, question) {
  await page.keyboard.press("Backquote");
  await page.locator('#console[data-open="true"]').waitFor();
  const input = page.locator("#question");
  assert.equal(await input.evaluate(node => document.activeElement === node), true);
  await input.fill(question);
  await input.press("Enter");
  await page.locator('#console[data-open="false"][inert]').waitFor({ state: "attached" });
  const state = await waitUntil(() => read("coach_read"), view => view.pending?.question === question,
    "Coach did not receive the submitted question");
  return state.pending.id;
}

async function reply(page, turnId, baseRevision, commands, text, options = {}) {
  const result = await call("coach_respond", { turnId, baseRevision, commands, text, ...options });
  assert.notEqual(result.isError, true, JSON.stringify(result.content));
  assert.equal(result.structuredContent?.receipt.ok, true, JSON.stringify(result.structuredContent));
  const caption = page.locator("#study-reply");
  await caption.waitFor({ state: "visible" });
  await page.waitForFunction(expected => document.querySelector("#study-reply")?.textContent.includes(expected), text);
  return result.structuredContent.receipt.scene;
}

async function rejectsReply(turnId, baseRevision, commands = [{ op: "clear" }]) {
  const result = await call("coach_respond", { turnId, baseRevision, commands, text: "This reply must stay out of view." });
  assert.ok(result.isError === true || result.structuredContent?.receipt.ok === false, JSON.stringify(result));
}

const noteInView = (report, id) => report.view?.views[0]?.objects.some(object => object.id === id && object.state === "visible");
const closeCamera = (actual, expected) => Math.hypot(...actual.map((coordinate, i) => coordinate - expected[i])) < .035;

async function exerciseFields(page){
  const fixture=async name=>JSON.parse(await readFile(resolve(root,"docs/benchmarks/field-"+name+".json"),"utf8"));
  const size=async(w,h)=>desktop.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[w,h]);
  const shot=async name=>{await sleep(350);await page.screenshot({path:resolve(evidence,"field-"+name+".png")})};
  await page.emulateMedia({reducedMotion:"reduce"});
  await size(800,720);
  await shot("idle-small");
  await size(1500,900);
  await shot("idle");
  const turnId=await ask(page,"Show me where the stress is greatest as this beam bends.");
  const commands=await fixture("beam");
  const text="Drag the section along the beam. Amber indicates compression and cyan indicates tension. The section at right is enlarged four times.";
  const initial=await reply(page,turnId,0,commands,text);
  const fields=async revision=>(await waitUntil(()=>read("scene_observe"),s=>s.view?.revision===revision,"Field report")).fields;
  const stats=await fields(initial.revision);
  assert.equal(stats.find(f=>f.id==="front").factor,140);
  assert.ok(Math.abs(stats.find(f=>f.id==="section").high-8)<1e-9);
  await shot("beam");
  const slider=page.getByRole("slider",{name:"From midspan"});
  const dot=page.getByRole("button",{name:"Drag From midspan"});
  await dot.hover();
  await page.mouse.down();
  const last=await page.locator(".drag-guide polyline[points]").evaluate(el=>{
    const b=el.ownerSVGElement.getBoundingClientRect(),p=Array.from(el.points).at(-1);
    return [b.x+p.x,b.y+p.y];
  });
  await page.mouse.move(...last,{steps:6});
  await page.mouse.up();
  const end=await fields(initial.revision+1);
  assert.equal(end.find(f=>f.id==="section").high,0);
  await slider.press("PageDown");
  await fields(initial.revision+2);
  await slider.press("PageDown");
  await fields(initial.revision+3);
  await page.getByRole("slider",{name:"Uniform load"}).press("End");
  const max=await fields(initial.revision+4);
  assert.ok(Math.abs(max.find(f=>f.id==="front").high-12)<1e-9);
  await size(800,720);
  await shot("small");
  await size(1500,900);
  const channel=await reply(page,await ask(page,"Can I see the speed distribution between parallel plates?"),initial.revision+4,
    await fixture("channel"),"In fully developed laminar flow, speed is zero at the plates. The centre moves 1.5 times as fast as the mean.");
  const speed=await fields(channel.revision);
  assert.equal(speed[0].high,1.6);
  assert.equal(speed[0].low,0);
  const rect=await page.locator("#study-world").boundingBox();
  await page.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5);
  await page.locator(".field-tip").waitFor({timeout:4000});
  const probe=await page.locator(".field-tip").textContent();
  assert.match(probe,/Axial speed ≈ 1\.[56].* m\/s/);
  console.log("Probe",probe);
  await shot("probe");
  await page.mouse.move(20,20);
  await page.getByRole("slider",{name:"Centre speed"}).press("End");
  assert.equal((await fields(channel.revision+1))[0].high,2);
  await shot("channel");
  await page.emulateMedia({reducedMotion:"no-preference"});
  // Sample the opaque centre of the channel, outside all labels and controls.
  const crop=async()=>{
    const clip={x:Math.round(rect.x+rect.width*.4),y:Math.round(rect.y+rect.height*.45),
      width:Math.round(rect.width*.2),height:Math.round(rect.height*.12)};
    return desktop.evaluate(async({BrowserWindow},clip)=>{
      const image=await BrowserWindow.getAllWindows()[0].webContents.capturePage(clip);
      if(image.isEmpty())throw new Error("No channel frame");
      return image.toBitmap().toString("base64");
    },clip);
  };
  await sleep(350);
  const moving=await crop();
  await sleep(350);
  assert.notEqual(moving===await crop(),true,"The vector markers did not move.");
  await page.emulateMedia({reducedMotion:"reduce"});
  await sleep(500);
  const still=await crop();
  await sleep(300);
  assert.equal(still===await crop(),true,"Reduced motion must stop vector pulses.");
  assert.deepEqual(errors,[]);
  console.log("Field replay passed.");
}

async function exerciseDiagrams(page){
  const fixture=async name=>JSON.parse(await readFile(resolve(root,"docs/benchmarks/"+name+"-live.json"),"utf8"));
  const size=async(w,h)=>desktop.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[w,h]);
  const shot=async name=>{await sleep(400);await page.screenshot({path:resolve(evidence,"diagram-"+name+".png")})};
  await page.emulateMedia({reducedMotion:"reduce"});
  await size(800,720);
  await shot("idle-small");
  await size(1500,900);
  await shot("idle");
  const turnId=await ask(page,"What happens to shear and moment as I move the load?");
  const commands=await fixture("beam");
  const preview=(await call("coach_preview",{turnId,baseRevision:0,commands,
    text:"Drag the load along the simply supported beam. Hover over either diagram to compare values at the same station."})).structuredContent;
  console.log("Preview",preview.status,preview.message);
  assert.equal(preview.status,"ready",preview.message);
  const initial=(await call("coach_present",{previewId:preview.previewId})).structuredContent.receipt.scene;
  assert.equal(preview.view.views[0].inspection.raster.coverage.filter(c=>c.pixels>5).length,2);
  const dot=page.getByRole("button",{name:"Drag Load position"});
  await dot.waitFor({timeout:5000});
  await shot("beam");
  const canvas=await page.locator("#study-world").boundingBox();
  const b=await dot.boundingBox();
  await page.mouse.move(b.x+b.width/2,canvas.y+canvas.height*.56);
  const probe=page.locator(".probe-values");
  await probe.waitFor({timeout:4000});
  console.log(await probe.textContent());
  assert.match(await probe.textContent(),/10.8 → -7.2/);
  assert.match(await probe.textContent(),/43.2/);
  await shot("probe");
  await dot.hover();
  await page.mouse.down();
  await page.mouse.move(canvas.x+canvas.width/2,b.y+b.height/2,{steps:6});
  await page.mouse.up();
  const saved=await waitUntil(()=>read("scene_inspect"),s=>s.revision===initial.revision+1,"Moved load");
  assert.equal(saved.model.inputs[2].value,5);
  await page.getByRole("slider",{name:"Load",exact:true}).press("End");
  const updated=await waitUntil(()=>read("scene_inspect"),s=>s.revision===saved.revision+1,"Increased load");
  const current=await read("scene_observe");
  assert.equal(current.quantities.find(q=>q.name==="beamPeak").value,50);
  await size(800,720);
  await shot("small");
  await size(1500,900);
  const tank=await reply(page,await ask(page,"How does water depth affect pressure?"),updated.revision,await fixture("pressure"),
    "Pressure increases linearly with depth. Total thrust on a one-metre-wide vertical strip grows with depth squared.");
  await shot("tank");
  await page.getByRole("slider",{name:"Water depth"}).press("End");
  const full=await waitUntil(()=>read("scene_inspect"),s=>s.revision===tank.revision+1,"Water raised");
  assert.ok(Math.abs(full.objects.find(o=>o.id==="resultant").geometry.points.at(-1)[1]-122.625)<1e-9);
  await shot("full");
  const stress=await reply(page,await ask(page,"Show the bending stress through a rectangular beam."),full.revision,await fixture("stress"),
    "Linear elastic bending of a 0.30 × 0.60 m section. Amber shows compression, cyan shows tension. Stress vanishes at the neutral axis.");
  await shot("stress");
  await page.getByRole("slider",{name:"Bending moment"}).press("End");
  const maxStress=await waitUntil(()=>read("scene_inspect"),s=>s.revision===stress.revision+1,"Maximum stress");
  assert.equal(maxStress.objects.find(o=>o.id==="stress").geometry.points[0][1],6);
  await page.getByRole("slider",{name:"Bending moment"}).press("Home");
  const reduced=await waitUntil(()=>read("scene_inspect"),s=>s.revision===maxStress.revision+1,"Moment reduced");
  assert.ok(Math.abs(reduced.objects.find(o=>o.id==="stress").geometry.points[0][1]-1)<1e-9);
  assert.deepEqual(errors,[]);
  console.log("Live diagrams passed.");
}

async function exerciseMulti(page){
  const fixture=async name=>JSON.parse(await readFile(resolve(root,"docs/benchmarks/"+name+".json"),"utf8"));
  const size=async(w,h)=>desktop.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[w,h]);
  const shot=async name=>{await sleep(350);await page.screenshot({path:resolve(evidence,"multi-"+name+".png")})};
  await page.emulateMedia({reducedMotion:"reduce"});
  await size(800,720);
  await shot("idle-small");
  await size(1500,900);
  await shot("idle");
  const turnId=await ask(page,"Can I change the deck angle and water level myself?");
  const bridge=(await fixture("bridge-inputs")).filter(c=>!/(?:-lamp|-(?:back|front))$/.test(c.object?.id??""));
  const commands=[...bridge,...await fixture("multi")];
  const preview=(await call("coach_preview",{turnId,baseRevision:0,commands,
    text:"Lift the cyan deck tip, then raise the water with the amber ring. Watch the clearance."})).structuredContent;
  assert.ok(["ready","review"].includes(preview.status),preview.message);
  const surface=preview.view.views[0];
  console.log("Preview",preview.status,preview.message,JSON.stringify(surface.inspection.remaining),JSON.stringify(surface.warnings));
  const handles=[{name:"angle",id:"leaf"},{name:"water",id:"levelTag"}];
  assert.deepEqual(surface.handles,handles);
  assert.equal(preview.status,"ready",preview.message);
  const initial=(await call("coach_present",{previewId:preview.previewId})).structuredContent.receipt.scene;
  const check=async(revision,angle,water)=>{
    const scene=await waitUntil(()=>read("scene_inspect"),s=>s.revision===revision,"Expected saved adjustment");
    assert.deepEqual(scene.model.inputs.map(i=>i.value),[angle,water]);
    assert.deepEqual(scene.timeline,initial.timeline);
    const gap=(5.18*Math.sin(angle*Math.PI/180)-water).toFixed(2)+" m";
    assert.ok(scene.objects.find(o=>o.id==="tip").geometry.text.endsWith(gap));
    await page.locator('[data-object-id="tip"]').filter({hasText:gap}).waitFor({timeout:5000});
    await waitUntil(()=>read("scene_observe"),s=>s.view?.revision===revision && s.view.views[0].handles?.length===2,"Expected both handles");
    console.log(revision,angle,water,gap);
    return scene;
  };
  const drag=async(label,index)=>{
    const dot=page.getByRole("button",{name:"Drag "+label});
    await dot.hover({timeout:5000});
    await page.mouse.down();
    const dest=await page.locator(".drag-guide polyline[points]").evaluate((el,index)=>{
      const b=el.ownerSVGElement.getBoundingClientRect();
      const p=Array.from(el.points).at(index);
      return [b.x+p.x,b.y+p.y];
    },index);
    await page.mouse.move(...dest,{steps:6});
  };
  const r=initial.revision;
  await check(r,24,-.85);
  await shot("start");
  await drag("Deck angle",18);
  await page.mouse.up();
  await check(r+1,43,-.85);
  await drag("Water level",-1);
  await shot("water");
  assert.equal((await read("scene_inspect")).revision,r+1);
  await page.mouse.up();
  await check(r+2,43,-.1);
  const ctx=(await call("coach_read",{includeContext:true})).structuredContent.context;
  assert.equal(ctx.adjustments.length,2);
  assert.ok(ctx.adjustments[0].changes.some(q=>q.name==="angle" && q.from===24 && q.to===43));
  assert.ok(ctx.adjustment.changes.some(q=>q.name==="water" && q.from===-.85 && q.to===-.1));
  await size(800,720);
  await shot("small");
  await drag("Deck angle",0);
  await page.mouse.up();
  await check(r+3,0,-.1);
  await page.getByRole("slider",{name:"Water level"}).press("Home");
  const final=await check(r+4,0,-1.5);
  await close();
  page=await launch();
  await page.getByRole("button",{name:"Drag Water level"}).waitFor({timeout:5000});
  assert.equal(await page.locator(".drag-handle:visible").count(),2);
  assert.deepEqual(await read("scene_inspect"),final);
  assert.deepEqual(errors,[]);
  console.log("Multiple exploration controls passed.");
}

async function exerciseHandles(page){
  const fixture=async name=>JSON.parse(await readFile(resolve(root,"docs/benchmarks/"+name+".json"),"utf8"));
  const [pipe,bridge]=await fixture("handles");
  const size=async(w,h)=>desktop.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[w,h]);
  const shot=async name=>{await sleep(300);await page.screenshot({path:resolve(evidence,"handle-"+name+".png")})};
  const dot=page.locator(".drag-handle");
  const press=async()=>{
    await dot.waitFor({timeout:4000});
    await dot.hover({timeout:4000});
    await page.mouse.down();
    return page.locator(".drag-guide polyline").evaluate(el=>{
      const box=el.ownerSVGElement.getBoundingClientRect();
      return Array.from(el.points,p=>[p.x+box.x,p.y+box.y]);
    });
  };
  const move=async point=>page.mouse.move(...point,{steps:5});
  await page.emulateMedia({reducedMotion:"reduce"});
  await size(800,720);
  await shot("idle-small");
  await size(1500,900);
  await shot("idle");
  const commands=[...await fixture("equations"),...await fixture("detail"),pipe];
  const turnId=await ask(page,"Can I drag the upper edge of this outlet?");
  const preview=(await call("coach_preview",{turnId,baseRevision:0,commands,
    text:"Drag the glowing ring upward. Watch the flow slow as the outlet widens."})).structuredContent;
  assert.equal(preview.status,"ready",preview.message);
  assert.equal(preview.view.views[0].handle,"diameter");
  const initial=(await call("coach_present",{previewId:preview.previewId})).structuredContent.receipt.scene;
  await dot.waitFor({timeout:4000});
  await shot("pipe");
  const ring=await dot.boundingBox();
  const label=await page.locator('.studio-dimension-label[data-object-id="diameter"]').boundingBox();
  assert.ok(label.y+label.height<=ring.y || label.y>=ring.y+ring.height,"Diameter label covers handle");
  let path=await press();
  assert.ok(path.length>=2);
  await move(path.at(-1));
  await page.locator(".study-detail").getByText("Current 1.131 m²").waitFor({timeout:4000});
  assert.deepEqual(await read("scene_inspect"),initial);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.locator(".study-detail").getByText("Current 0.283 m²").waitFor({timeout:4000});
  assert.deepEqual(await read("scene_inspect"),initial);
  path=await press();
  await move(path.at(-1));
  await page.mouse.up();
  const wide=await waitUntil(()=>read("scene_inspect"),s=>s.revision===initial.revision+1,"Expected pipe edit");
  assert.equal(wide.model.inputs[0].value,1.2);
  await dot.press("ArrowDown");
  const keyed=await waitUntil(()=>read("scene_inspect"),s=>s.revision===wide.revision+1,"Expected arrow edit");
  assert.equal(keyed.model.inputs[0].value,1.19);
  const deck=await reply(page,await ask(page,"Let me lift the bridge by grabbing the end."),keyed.revision,
    [...await fixture("bridge-inputs"),bridge],"Drag the glowing deck tip around the hinge.");
  await page.getByRole("button",{name:"Drag Deck angle"}).waitFor({timeout:4000});
  await shot("bridge");
  path=await press();
  assert.ok(path.length>20);
  assert.ok(Math.abs(path[12][0]-(path[0][0]+path.at(-1)[0])/2)>3);
  await move(path[18]);
  await shot("lift");
  await page.mouse.up();
  const raised=await waitUntil(()=>read("scene_inspect"),s=>s.revision===deck.revision+1,"Expected bridge edit");
  const angle=raised.model.inputs[0].value;
  assert.ok(angle>=40 && angle<=46,"angle "+angle);
  assert.equal(raised.model.inputs[1].value,-.85);
  const clearance=(5.18*Math.sin(angle*Math.PI/180)+.85).toFixed(2);
  assert.ok(raised.objects.find(o=>o.id==="tip").geometry.text.endsWith(clearance+" m"));
  assert.deepEqual(raised.timeline,deck.timeline);
  await size(800,720);
  await shot("small");
  path=await press();
  await move(path[0]);
  await page.mouse.up();
  const lowered=await waitUntil(()=>read("scene_inspect"),s=>s.revision===raised.revision+1,"Expected lowered deck");
  assert.equal(lowered.model.inputs[0].value,0);
  assert.deepEqual(errors,[]);
  console.log("Spatial drag passed",angle);
}

async function exerciseExplore(page){
  const fixture=async name=>JSON.parse(await readFile(resolve(root,"docs/benchmarks/"+name+".json"),"utf8"));
  const size=async(w,h)=>desktop.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[w,h]);
  const shot=async name=>{await sleep(350);await page.screenshot({path:resolve(evidence,"explore-"+name+".png")})};
  await page.emulateMedia({reducedMotion:"reduce"});
  await size(800,720);
  await shot("idle-small");
  await size(1500,900);
  await shot("idle");
  const commands=[...await fixture("equations"),...await fixture("detail"),...await fixture("explore")];
  const turnId=await ask(page,"Let me vary the diameter and see what happens to the area.");
  const preview=(await call("coach_preview",{turnId,baseRevision:0,commands,
    text:"Drag the diameter. The cyan outline marks the original opening."})).structuredContent;
  assert.equal(preview.status,"ready",preview.message);
  const presented=await call("coach_present",{previewId:preview.previewId});
  const scene=presented.structuredContent.receipt.scene;
  const slider=page.getByRole("slider",{name:"Outlet diameter"});
  await slider.waitFor({timeout:5000});
  const bounds=await slider.boundingBox();
  const y=bounds.y+bounds.height/2;
  await page.mouse.move(bounds.x+8,y);
  await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width/2,y,{steps:8});
  await page.waitForFunction(()=>document.querySelector(".study-detail")?.textContent.includes("Current 0.636"),null,{timeout:4000});
  assert.match(await page.locator("#study-stage math").textContent(),/0\.636/);
  assert.match(await page.locator('[data-object-id="speed"]').textContent(),/0\.629/);
  assert.deepEqual(await read("scene_inspect"),scene);
  await shot("drag");
  await page.mouse.up();
  const saved=await waitUntil(()=>read("scene_inspect"),s=>s.revision===scene.revision+1,"Expected one edit");
  assert.equal(saved.model.inputs[0].value,.9);
  assert.deepEqual(saved.timeline,scene.timeline);
  assert.deepEqual(saved.inspection,scene.inspection);
  const context=(await call("coach_read",{includeContext:true})).structuredContent.context;
  assert.deepEqual(context.adjustment.changes.find(q=>q.name==="D"),{name:"D",unit:"m",from:.6,to:.9});
  assert.ok(context.adjustment.changes.some(q=>q.name==="V" && q.to<q.from));
  const invalid=await page.evaluate(baseRevision=>window.axiomLearner.adjust({baseRevision,name:"Q",value:.2}),saved.revision);
  assert.equal(invalid.ok,false);
  await size(800,720);
  await slider.press("End");
  await waitUntil(()=>read("scene_inspect"),s=>s.model.inputs[0].value===1.2,"Keyboard maximum");
  await slider.press("ArrowLeft");
  const adjusted=await waitUntil(()=>read("scene_inspect"),s=>s.model.inputs[0].value<1.2,"Keyboard adjustment");
  assert.match(await page.locator("#study-stage math").textContent(),/^A/);
  await slider.press("Home");
  const small=await waitUntil(()=>read("scene_inspect"),s=>s.model.inputs[0].value===.6,"Keyboard minimum");
  assert.equal(small.revision,adjusted.revision+1);
  await shot("small");
  const next=await ask(page,"What did my adjustment change?");
  assert.equal(await slider.isDisabled(),true);
  const attempt=await page.evaluate(baseRevision=>window.axiomLearner.adjust({baseRevision,name:"D",value:1}),small.revision);
  assert.equal(attempt.ok,false);
  await reply(page,next,small.revision,[],"The diameter is now 0.6 metres.");
  await close();
  page=await launch();
  await page.getByRole("slider",{name:"Outlet diameter"}).waitFor({timeout:5000});
  assert.deepEqual(await read("scene_inspect"),small);
  assert.deepEqual(errors,[]);
  console.log("Exploration passed.");
}

async function exerciseDetail(page){
  const fixture=async name=>JSON.parse(await readFile(resolve(root,"docs/benchmarks/"+name+".json"),"utf8"));
  const size=async(w,h)=>desktop.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[w,h]);
  const shot=async name=>{await sleep(300);await page.screenshot({path:resolve(evidence,"detail-"+name+".png")})};
  await page.emulateMedia({reducedMotion:"reduce"});
  await size(800,720);
  await shot("idle-small");
  await size(1500,900);
  await shot("idle");
  const initial=await reply(page,await ask(page,"Show the pipe outlet."),0,await fixture("equations"),"Watch the outlet area.");
  const commands=await fixture("detail");
  const turnId=await ask(page,"Halve its diameter. Can I see both sizes up close?");
  const preview=(await call("coach_preview",{turnId,baseRevision:initial.revision,commands,
    text:"Amber shows the smaller opening. It has one quarter of the original area."})).structuredContent;
  assert.equal(preview.status,"ready",preview.message);
  assert.equal(preview.view.views[0].detail.id,"section");
  const result=await call("coach_present",{previewId:preview.previewId});
  assert.equal(result.structuredContent.receipt.ok,true);
  const scene=result.structuredContent.receipt.scene;
  const panel=page.locator("#study-stage .study-detail");
  const check=async(mode,zoom)=>waitUntil(()=>read("scene_observe"),s=>{
    const d=s.view?.views[0]?.detail;
    return d?.mode===mode && d.zoom===zoom;
  },"Missing detail report");
  await check("overlay",1);
  assert.match(await panel.textContent(),/Original 1.131.*Current 0.283/);
  await shot("overlay");
  await panel.getByText("Split").click();
  await check("split",1);
  await shot("split");
  await panel.getByRole("button",{name:"Zoom in detail"}).click();
  await check("split",1.25);
  await panel.getByRole("button",{name:"Zoom out detail"}).click();
  await check("split",1);
  assert.deepEqual(await read("scene_inspect"),scene);
  await size(800,720);
  await panel.getByText("Overlay").click();
  await check("overlay",1);
  const changed=await reply(page,await ask(page,"What if the diameter is 0.9 metres?"),scene.revision,
    [{op:"set",name:"D",value:.9},commands.at(-1)],"The original outline stays fixed as the outlet widens.");
  await panel.getByText(/Current 0.636/).waitFor();
  assert.match(await panel.textContent(),/Original 1.131/);
  await shot("small");
  await reply(page,await ask(page,"Return to the full view."),changed.revision,[{op:"detail",detail:null}],"Back to the full pipe.");
  await panel.waitFor({state:"detached"});
  assert.deepEqual(errors,[]);
  console.log("Detail comparison passed.");
}

async function exerciseLight(page){
  await page.emulateMedia({reducedMotion:"reduce"});
  const scene=await reply(page,await ask(page,"Show a still water sample."),0,[
    {op:"clear"},
    {op:"camera",camera:{eye:[0,1,7],target:[0,0,0]}},
    {op:"add",object:{id:"fluid",label:"Water",finish:"water",color:"#52bdff",geometry:{kind:"box",size:[4,2,2]}}},
    {op:"add",object:{id:"pressure",label:"Pressure",position:[0,1.5,0],geometry:{kind:"note",text:"$p=\\rho g h$"}}}
  ],"Light changes while the water level stays fixed.");
  await page.locator(".studio-note-label .katex").first().waitFor();
  const rect=await page.locator("#study-world").boundingBox();
  // Only the opaque centre, away from text and the moving horizon.
  const clip={x:Math.round(rect.x+rect.width*.5)-40,y:Math.round(rect.y+rect.height*.5)-28,width:80,height:56};
  const capture=()=>page.screenshot({clip});
  await sleep(600);
  const fixed=await capture();
  await page.emulateMedia({reducedMotion:"no-preference"});
  await sleep(500);
  const first=await capture();
  await sleep(650);
  assert.ok(!first.equals(await capture()),"Settled material should keep moving");
  await page.emulateMedia({reducedMotion:"reduce"});
  await sleep(600);
  assert.ok(fixed.equals(await capture()),"Reduced motion must restore the same static frame");
  assert.deepEqual(await read("scene_inspect"),scene);
  assert.deepEqual(errors,[]);
  console.log("Settled light, label math, reduced motion and scene identity passed.");
}

async function exerciseFlow(page){
  await page.emulateMedia({reducedMotion:"reduce"});
  const commands=[
    {op:"clear"},
    {op:"camera",camera:{eye:[4,3,7],target:[0,0,0]}},
    {op:"add",object:{id:"prism",label:"Prism",finish:"water",geometry:{kind:"box",size:[3,.05,2]}}},
    {op:"add",object:{id:"level",label:"Top",geometry:{kind:"note",text:"Top surface"},position:[0,.025,0]}},
    {op:"cue_capture",id:"base",label:"Base",durationMs:900},
    {op:"geometry",id:"prism",geometry:{kind:"box",size:[3,2,2]}},
    {op:"transform",id:"level",position:[0,1,0]},
    {op:"cue_capture",id:"full",label:"Volume",durationMs:1050},
    {op:"geometry",id:"prism",geometry:{kind:"box",size:[3,.05,2]}},
    {op:"transform",id:"level",position:[0,.025,0]},
    {op:"model",model:{inputs:["b","d","h"].map((name,i)=>({name,value:i?2:3,min:1,max:4,unit:"m"})),
      formulas:[{name:"A",expression:"b*d",unit:"m²"},{name:"V",expression:"A*h",unit:"m³"}],
      bindings:[],steps:[
        {title:"Find the footprint",quantity:"A",cue:"base",targets:["prism"],why:"The base spans the width and depth."},
        {title:"Sweep the base through the height",quantity:"V",cue:"full",targets:["prism"],
          why:"Every layer has the same area $A$. Stack the layers through height $h$.",unitsCheck:"m² × m → m³"}
      ]}}
  ];
  const scene=await reply(page,await ask(page,"Build volume from area."),0,commands,"Watch the base become a volume.");
  await page.emulateMedia({reducedMotion:"no-preference"});
  const label=page.locator('#study-stage [data-object-id="level"]');
  await label.waitFor();
  const y=async()=>Math.round((await label.boundingBox()).y);
  await sleep(400);
  const base=await y();
  const next=page.getByRole("button",{name:"Next equation"});
  await next.click();
  const samples=new Set();
  for(let i=0;i<14;i++){samples.add(await y());await sleep(90)}
  assert.ok(samples.size>=3,"Expected intermediate geometry, saw "+[...samples]);
  assert.ok(Math.abs(await y()-base)>12);
  await page.screenshot({path:resolve(evidence,"volume.png")});
  await page.keyboard.press("ArrowLeft");
  await sleep(180);
  await page.keyboard.press("ArrowRight");
  await sleep(1300);
  assert.ok(Math.abs(await y()-base)>12);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.keyboard.press("ArrowLeft");
  await sleep(200);
  assert.ok(Math.abs(await y()-base)<=1);
  assert.deepEqual(await read("scene_inspect"),scene);
  assert.deepEqual(errors,[]);
  console.log("Interpolated derivation, rapid reversal, reduced motion and unchanged scene passed",samples.size);
}

async function exerciseEquations(page){
  const commands=JSON.parse(await readFile(resolve(root,"docs/benchmarks/equations.json"),"utf8"));
  await page.emulateMedia({reducedMotion:"reduce"});
  await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1500,900));
  const turnId=await ask(page,"Why does flow speed change in a narrower pipe?");
  const preview=await call("coach_preview",{turnId,baseRevision:0,commands,
    text:String.raw`Follow the highlighted outlet. At constant $Q$, the mean speed $v=\frac{Q}{A}$ rises as the area shrinks.`});
  assert.equal(preview.structuredContent?.status,"ready",preview.structuredContent?.message);
  assert.equal(preview.structuredContent.view.views[0].step,0);
  const published=await call("coach_present",{previewId:preview.structuredContent.previewId});
  assert.equal(published.structuredContent?.receipt.ok,true);
  const initial=published.structuredContent.receipt.scene;
  const panel=page.locator("#study-stage .derivation");
  const math=panel.locator("math");
  const check=async(step,value,width)=>{
    await page.waitForFunction(value=>document.querySelector("#study-stage math")?.textContent.includes(value),value,{timeout:4000});
    const viewport=await page.locator("#study-world").boundingBox();
    const side=await panel.boundingBox();
    assert.equal(await page.evaluate(()=>innerWidth),width);
    assert.ok(side.x>=viewport.x+viewport.width-1 && side.x+side.width<=width+1,"Equation must sit beside the canvas");
    const state=await waitUntil(()=>read("scene_observe"),s=>s.view?.views[0]?.step===step &&
      s.view.views[0].width===Math.round(viewport.width),"Expected the active formula step");
    assert.equal(await math.locator("mfrac").count(),1);
    const size=await math.evaluate(el=>[el.getBoundingClientRect().width,el.parentElement.clientWidth,el.parentElement.scrollHeight,el.parentElement.clientHeight,el.parentElement.scrollWidth,getComputedStyle(el.parentElement).maxHeight,el.getBoundingClientRect().height,getComputedStyle(el).display]);
    if(size[0]>size[1]+1 || size[2]>size[3]+1)await page.screenshot({path:resolve(evidence,"equation-overflow.png")});
    assert.ok(size[0]<=size[1]+1 && size[2]<=size[3]+1,JSON.stringify(size));
    assert.deepEqual(state.view.views[0].warnings??[],[]);
    assert.deepEqual(state.view.views[0].inspection.remaining,[]);
    const context=(await call("coach_read",{includeContext:true})).structuredContent.context;
    assert.equal(context.equation,step===0?"A":"V");
    console.log(width,step,value,context.equation);
  };
  await check(0,"1.131",1500);
  await page.locator("#study-reply .katex mfrac").waitFor({state:"attached",timeout:5000});
  assert.equal(await page.locator("#study-reply .katex").count(),2);
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await math.locator("msup").count(),1);
  await page.screenshot({path:resolve(evidence,"area-step.png")});
  await page.keyboard.press("ArrowRight");
  await check(1,"0.354",1500);
  await panel.getByText("Values",{exact:true}).click();
  assert.match(await math.textContent(),/0\.4/);
  await page.screenshot({path:resolve(evidence,"speed-step.png")});
  const narrowed=await reply(page,await ask(page,"Halve the outlet diameter. Keep the same discharge."),initial.revision,
    [{op:"set",name:"D",value:.6},commands.at(-1)],"The area falls to one quarter. The same volume passes through each second, so mean speed quadruples.");
  await check(1,"1.415",1500);
  await page.screenshot({path:resolve(evidence,"speed-fast.png")});
  await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(800,720));
  await check(1,"1.415",800);
  await panel.getByRole("button",{name:"Previous equation"}).click();
  await check(0,"0.283",800);
  await page.screenshot({path:resolve(evidence,"area-narrow.png")});
  await panel.getByRole("button",{name:"Next equation"}).click();
  await check(1,"1.415",800);
  assert.deepEqual(await read("scene_inspect"),narrowed);
  await reply(page,await ask(page,"Remove the equations."),narrowed.revision,[{op:"model",model:null}],"The last geometry stays in place.");
  await panel.waitFor({state:"hidden"});
  const unsafe=String.raw`Keep $\href{https://example.invalid}{x}$ and $\badCommand{x}$ literal. <img src=x>`;
  await reply(page,await ask(page,"Keep the text literal."),narrowed.revision+1,[],unsafe);
  assert.equal(await page.locator("#study-reply a, #study-reply img, #study-reply .katex").count(),0);
  assert.deepEqual(errors,[]);
  console.log("Equation steps passed.");
}

// Replay captured live outputs in isolation to check layout and real slider edits.
async function exerciseQuestions(page){
  const {prepareInteractive}=await import("../build/node/src/runtime/interactive-draft.js");
  await page.emulateMedia({reducedMotion:"reduce"});
  const captures=process.env.AXIOM_QUESTIONS_DIR??"test-results/questions";
  const requested=process.argv.filter(a=>/^question-\d+$/.test(a));
  for(const name of requested.length?requested:["question-1","question-2"]){
    const {scene,state}=JSON.parse(await readFile(resolve(root,captures,name+".json"),"utf8"));
    assert.equal(scene.revision,1,"Use a completed live capture for "+name);
    const commands=[{op:"clear"},{op:"camera",camera:scene.camera},
      ...scene.objects.map(object=>({op:"add",object})),
      ...scene.model?[{op:"model",model:scene.model}]:[],
      ...scene.explore?[{op:"explore",explore:scene.explore}]:[],
      {op:"inspect",...scene.inspection}];
    for(const width of [1280,800]){
      await desktop.evaluate(({BrowserWindow},w)=>BrowserWindow.getAllWindows()[0].setContentSize(w,720),width);
      await sleep(350);
      const turnId=await ask(page,"Replay "+name);
      const current=await read("scene_inspect");
      const prepared=prepareInteractive(current,commands);
      const preview=await call("coach_preview",{turnId,baseRevision:current.revision,commands:prepared,text:state.reply.text,recovery:{fit:true}});
      const result=preview.structuredContent;
      assert.equal(result?.status,"ready",JSON.stringify(result?.attempts??preview.content).slice(0,500));
      const receipt=(await call("coach_present",{previewId:result.previewId})).structuredContent.receipt;
      assert.ok(receipt.ok);
      const caption=page.locator("#study-reply");
      await caption.filter({hasText:state.reply.text}).waitFor();
      await sleep(650);
      await page.screenshot({path:resolve(evidence,name+"-"+width+".png")});
      if(!scene.explore)continue;
      const panel=await page.locator(".exploration-panel").boundingBox();
      assert.ok(panel.y+panel.height<=(await caption.boundingBox()).y,"Controls overlap the caption");
      const sliders=page.locator(".exploration input");
      for(let i=0;i<await sliders.count();i++){
        const before=await read("scene_inspect");
        const slider=sliders.nth(i);
        await slider.press(await slider.evaluate(e=>e.value===e.max)?"ArrowLeft":"ArrowRight");
        const after=await waitUntil(()=>read("scene_inspect"),s=>s.revision>before.revision,"Slider did not commit");
        assert.notDeepEqual(after.model.inputs,before.model.inputs);
        assert.notDeepEqual(after.objects,before.objects);
        if(await sliders.count()===1){
          const end=async key=>{
            const revision=(await read("scene_inspect")).revision;
            const reached=await slider.evaluate((el,key)=>el.value===(key==="Home"?el.min:el.max),key);
            await slider.press(key);
            const next=await waitUntil(()=>read("scene_inspect"),s=>reached || s.revision>revision,"Limit did not commit");
            await sleep(350);
            await page.screenshot({path:resolve(evidence,name+"-"+width+"-"+key+".png")});
            return next.objects;
          };
          const low=await end("Home"),high=await end("End");
          assert.notDeepEqual(low,high,"Control limits produced identical drawings");
          for(const item of low.filter(o=>o.geometry.kind==="profile" && o.finish==="water" &&
            scene.model.bindings.some(b=>b.id===o.id && b.path.startsWith("geometry.outline."))))
            assert.notDeepEqual(item.geometry,high.find(o=>o.id===item.id).geometry,"Bound profile did not respond");
        }
      }
      console.log(name,width,"layout passed and controls changed geometry or labels");
    }
  }
  assert.deepEqual(errors,[]);
}

async function exerciseComposition(page){
  await page.emulateMedia({reducedMotion:"reduce"});
  const size=async(w,h)=>desktop.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[w,h]);
  const shot=async name=>{await sleep(400);await page.screenshot({path:resolve(evidence,"compose-"+name+".png")})};
  const tool=async(name,args)=>{
    const r=await call(name,args);
    assert.ok(!r.isError,JSON.stringify(r.content).slice(0,500));
    return r.structuredContent;
  };
  await size(800,720);
  await shot("idle-small");
  await size(1500,900);
  await shot("idle");
  const commands=JSON.parse(await readFile(resolve(root,"docs/benchmarks/beam-live.json"),"utf8"));
  const inspect=commands.pop();
  const plots=["shear","moment"];
  const overlap=plots.map(id=>({op:"transform",id,position:[-5,-1.18,0]}));
  // Establish the faulty scene explicitly in the isolated profile for before/after evidence.
  const before=await reply(page,await ask(page,"Show the test fixture."),0,
    [...commands,{op:"set",name:"P",value:20},{op:"set",name:"a",value:5},...overlap,inspect],"Both plots occupy the same space.");
  await shot("before");
  for(const [w,h] of [[1500,900],[800,720]]){
    await size(w,h);
    await sleep(250);
    const prior=await read("scene_inspect");
    const turnId=await ask(page,"Can I see both diagrams clearly at "+w+" pixels?");
    const compose={plots,caption:"Read shear and moment {{layout}} the beam. Peak moment is {{beamPeak}} at {{beamPeakX}}."};
    const draft={turnId,baseRevision:prior.revision,text:"Inspect the diagrams.",commands:[...overlap,inspect],recovery:{compose}};
    const result=await tool("coach_preview",draft);
    console.log(w,result.attempts,result.composition);
    assert.equal(result.attempts[0].status,"review");
    assert.match(result.attempts[0].reason,/overlaps/);
    assert.equal(result.status,"ready",result.message);
    assert.match(result.composition.text,/50 kN·m at 5 m/);
    assert.deepEqual(result.composition.edits.map(e=>e.op),["transform","transform","camera"]);
    assert.deepEqual(await read("scene_inspect"),prior);
    assert.deepEqual(result.view.views[0].warnings??[],[]);
    const {receipt}=await tool("coach_present",{previewId:result.previewId});
    assert.ok(receipt.ok);
    const stationary=s=>s.objects.filter(o=>!plots.includes(o.id));
    assert.deepEqual(stationary(receipt.scene),stationary(before));
    assert.deepEqual(receipt.scene.model,before.model);
    assert.equal(receipt.scene.revision,prior.revision+1);
    await page.locator("#study-reply").filter({hasText:result.composition.text}).waitFor({timeout:4000});
    await shot("after-"+w);
    assert.equal((await tool("coach_present",{previewId:result.previewId})).receipt.ok,false);
  }
  const prior=await read("scene_inspect");
  const turnId=await ask(page,"Can I see both columns?");
  const columns=["central","other"].map((id,i)=>({op:"add",object:{id,label:id,
    geometry:{kind:"box",size:[2,2,1]},position:[8*i,0,0]}}));
  const draft={turnId,baseRevision:prior.revision,text:"Both columns are visible.",
    commands:[{op:"clear"},...columns,{op:"camera",camera:{eye:[0,0,6],target:[0,0,0]}},
      {op:"inspect",targets:["central"]}]};
  const unsafe=await tool("coach_preview",{...draft,recovery:{compose:{plots:["central"]}}});
  assert.equal(unsafe.status,"invalid");
  assert.match(unsafe.message,/ungrouped plots/);
  const frame=await tool("coach_preview",{...draft,recovery:{compose:{plots:[]}}});
  assert.equal(frame.status,"ready",JSON.stringify(frame.attempts));
  assert.deepEqual(frame.attempts.map(a=>a.strategy),["original","frame"]);
  assert.deepEqual(frame.composition.edits.map(e=>e.op),["camera"]);
  assert.deepEqual(await read("scene_inspect"),prior);
  const {receipt}=await tool("coach_present",{previewId:frame.previewId});
  assert.deepEqual(receipt.scene.objects.map(o=>o.position),columns.map(c=>c.object.position));
  assert.deepEqual(errors,[]);
  console.log("Composition replay passed.");
}

async function exercisePreview(page){
  await page.emulateMedia({reducedMotion:"reduce"});
  const tool=async(name,args)=>{
    const response=await call(name,args);
    assert.ok(!response.isError,JSON.stringify(response.content).slice(0,300));
    return response.structuredContent;
  };
  const box=(id,size,z)=>({op:"add",object:{id,label:id,geometry:{kind:"box",size},position:[0,0,z]}});
  for(const width of [1500,900]){
    await desktop.evaluate(({BrowserWindow},w)=>BrowserWindow.getAllWindows()[0].setContentSize(w,900),width);
    await sleep(240);
    const before=await read("scene_inspect");
    const turnId=await ask(page,"Where is the bearing behind this panel?");
    const commands=[{op:"clear"},box("bearing",[1,.7,1],-1.5),box("panel",[2,2,.3],1.5),
      {op:"add",object:{id:"tag",label:"Label",geometry:{kind:"note",text:"Bearing",anchor:{kind:"object",id:"bearing",point:[0,.35,0]}}}},
      {op:"camera",camera:{eye:[0,0,8],target:[0,0,0]}},
      {op:"inspect",targets:["bearing"]}];
    const draft={turnId,baseRevision:before.revision,commands,text:"The bearing is behind the panel. Look along the side to see the separation."};
    const preview=()=>tool("coach_preview",draft);
    const blocked=await preview();
    console.log(width,blocked.status,blocked.message);
    assert.equal(blocked.status,"review");
    assert.ok(blocked.view.views[0].inspection.remaining.some(i=>i.blocker==="panel"));
    assert.equal(blocked.previewId,undefined);
    assert.deepEqual(await read("scene_inspect"),before);
    assert.equal((await read("coach_read")).pending.id,turnId);
    assert.equal(await page.locator(".study-stage").count(),1);
    if(!before.revision)assert.equal(await page.locator("#study-stage").isVisible(),false);
    assert.equal(blocked.next.tool,"coach_preview");
    assert.match(blocked.next.action,/panel/);
    assert.equal(blocked.attempts.length,1);
    draft.recovery={fit:true,orbit:true};
    commands.at(-1).allowOrbit=false;
    const locked=await preview();
    assert.equal(locked.status,"review");
    assert.equal(locked.attempts.length,1);
    assert.match(locked.next.action,/Keep the requested direction/);
    delete commands.at(-1).allowOrbit;
    if(width===1500){
      const prior=await preview();
      assert.equal(prior.status,"ready");
      await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1100,900));
      await sleep(200);
      assert.equal((await tool("coach_present",{previewId:prior.previewId})).receipt.ok,false);
      await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1500,900));
      await sleep(250);
    }
    const fixed=await preview();
    console.log(width,fixed.status,fixed.message);
    assert.equal(fixed.status,"ready");
    assert.equal(fixed.next.tool,"coach_present");
    assert.deepEqual(fixed.attempts.map(a=>[a.strategy,a.status]),[["original","review"],["orbit","ready"]]);
    assert.match(fixed.attempts[0].reason,/panel/);
    const target=fixed.view.views[0];
    assert.equal(target.inspection.action,"orbited");
    assert.equal(target.width,width);
    assert.deepEqual(await read("scene_inspect"),before);
    assert.equal((await read("coach_read")).pending.id,turnId);
    const present=()=>tool("coach_present",{previewId:fixed.previewId});
    const {receipt}=await present();
    assert.ok(receipt.ok,receipt.message);
    assert.equal(receipt.scene.revision,before.revision+1);
    assert.equal(receipt.scene.inspection.allowOrbit,true);
    assert.deepEqual(receipt.scene.camera,commands.at(-2).camera);
    assert.equal((await present()).receipt.ok,false);
    const actual=await waitUntil(()=>read("scene_observe"),r=>r.view?.revision===receipt.scene.revision &&
      r.view.views[0].inspection,"Published scene never reported");
    assert.deepEqual(actual.view.views[0].inspection.remaining,[]);
    assert.deepEqual(actual.view.views[0].camera,target.camera);
    await page.locator("#study-reply").waitFor({state:"visible"});
    assert.equal(await page.locator("#study-reply").textContent(),draft.text);
    await page.screenshot({path:resolve(evidence,"preview-"+width+".png")});
  }
  const original=await read("scene_inspect");
  const request={turnId:await ask(page,"Can you show me the part inside the casing?"),
    baseRevision:original.revision,recovery:{orbit:true,fit:true},text:"Inspect the part."};
  const enclosed=await tool("coach_preview",{...request,commands:[
    {op:"clear"},box("part",[1,1,1],0),box("casing",[4,4,4],0),
    {op:"camera",camera:{eye:[0,0,9],target:[0,0,0]}},{op:"inspect",targets:["part"]},
  ]});
  assert.equal(enclosed.status,"review");
  assert.deepEqual(enclosed.attempts.map(a=>a.strategy),["original","orbit"]);
  assert.match(enclosed.next.action,/section/);
  assert.equal(enclosed.previewId,undefined);
  const invalid=await tool("coach_preview",{...request,commands:[
    {op:"clear"},{op:"inspect",targets:["missing"]},
  ]});
  assert.equal(invalid.next.tool,"scene_verify");
  assert.equal(invalid.attempts.length,1);
  assert.deepEqual(await read("scene_inspect"),original);
  await page.keyboard.press("Escape");
  await waitUntil(()=>read("coach_read"),s=>!s.pending,"Cancel the unresolved preview");
  const {first}=await import("./cele-first.mjs");
  const loader=first("MSTE1");
  const fit=await tool("coach_preview",{...request,turnId:await ask(page,"Show five equal loader passes."),
    commands:loader.commands,text:loader.text,recovery:{fit:true}});
  console.log("Loader",fit.status,fit.attempts);
  assert.equal(fit.status,"ready");
  assert.deepEqual(fit.attempts.map(a=>a.strategy),["original","fit"]);
  assert.ok(fit.view.views[0].inspection.zoom>1);
  await page.keyboard.press("Escape");
  await waitUntil(()=>read("coach_read"),s=>!s.pending,"Cancel the ready preview");
  assert.equal((await tool("coach_present",{previewId:fit.previewId})).receipt.ok,false);
  assert.deepEqual(await read("scene_inspect"),original);
  assert.deepEqual(errors,[]);
  console.log("Private preview and presentation passed.");
}

async function exerciseInputs(page) {
  const commands=JSON.parse(await readFile(resolve(root,"docs/benchmarks/bridge-inputs.json"),"utf8"));
  const prompt="Open the drawbridge, hold it while the water rises, then lower it partway. How does the tip gap change?";
  await page.emulateMedia({reducedMotion:"no-preference"});
  await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1500,900));
  const turn=await ask(page,prompt);
  const wrong=structuredClone(commands);
  wrong.find(c=>c.op==="model").model.formulas.find(f=>f.name==="gap").expression="rise-water+angle*(24-angle)/100";
  const dryRun=async commands=>{
    const response=await call("scene_verify",{baseRevision:0,commands});
    assert.ok(!response.isError,JSON.stringify(response.content).slice(0,300));
    return response.structuredContent;
  };
  const failure=await dryRun(wrong);
  assert.equal(failure.ok,false);
  assert.equal(failure.check,"gapLine");
  assert.equal(failure.cue,"end");
  assert.ok(failure.fraction>0 && failure.fraction<1);
  await rejectsReply(turn,0,wrong);
  const passed=await dryRun(commands);
  assert.ok(passed.ok && passed.samples>=19);
  assert.equal((await read("scene_inspect")).revision,0);
  assert.equal((await read("coach_read")).pending.id,turn);
  console.log("Verified before commit",failure,passed);
  const scene=await reply(page,turn,0,commands,
    "The vertical gap is 5.18 sin θ minus the water level relative to the pivot. Watch the gap shrink even while the deck holds at 42°.");
  assert.equal(scene.timeline[1].inputTracks.length,2);
  for (const width of [1500,900]){
    await desktop.evaluate(({BrowserWindow},w)=>BrowserWindow.getAllWindows()[0].setContentSize(w,900),width);
    await sleep(350);
    await page.keyboard.press("r");
    await page.keyboard.press("k");
    await page.locator('#study-stage[data-playing="paused"]').waitFor({state:"attached"});
    for(let i=0;i<10;i++)await page.keyboard.press("ArrowLeft");
    for(let i=0;i<=10;i++){
      if(i)await page.keyboard.press("ArrowRight");
      if(![0,2,5,7,10].includes(i))continue;
      const [angle,level]=({0:[0,-1.3],2:[0,-1],5:[42,-1],7:[42,-.5],10:[24,-.85]})[i];
      for(const [id,expected] of [["pivot",angle.toFixed(1)+"°"],["levelTag",level.toFixed(2)+" m"],
        ["tip",(5.18*Math.sin(angle*Math.PI/180)-level).toFixed(2)+" m"]]){
        const note=page.locator('.studio-note-label[data-object-id="'+id+'"]');
        await note.waitFor({state:"visible",timeout:3000});
        await page.waitForFunction(([id,text])=>document.querySelector('.studio-note-label[data-object-id="'+id+'"]')?.textContent.endsWith(text),[id,expected],{timeout:3000});
      }
      await page.screenshot({path:resolve(evidence,"inputs-"+width+"-"+i+".png")});
    }
    await page.keyboard.press("Escape");
    await page.locator("#study-reply").waitFor({state:"visible"});
    assert.deepEqual(await read("scene_inspect"),scene);
  }
  assert.deepEqual(errors,[]);
  console.log("Coupled input replay passed at both widths.");
}

async function exerciseLearner(page) {
  await page.locator("#world").waitFor({ state: "visible" });
  assert.equal((await read("scene_inspect")).objects.length, 0);
  assert.equal((await read("coach_read")).pending, null);
  assert.equal(await page.evaluate(() => typeof window.require), "undefined");
  const tools = (await client.listTools()).tools.map(item => item.name);
  for (const name of ["coach_read", "coach_respond", "scene_observe", "scene_inspect"]) assert.ok(tools.includes(name));
  assert.ok(!tools.includes("scene_apply") && !tools.includes("scene_history"));
  await page.screenshot({ path: resolve(evidence, "learner-startup.png"), animations: "disabled" });

  const plate = { kind: "box", size: [2, 0.18, 1.35] };
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => {
    const stage = document.querySelector("#study-stage");
    new MutationObserver(() => {
      if (stage.dataset.playing) window.sawPlayback = true;
    }).observe(stage, { attributes: true, attributeFilter: ["data-playing"] });
    const observed = window.swarmPhases = [];
    window.timings = [];
    let start;
    let frames = 0;
    function sample(now) {
      if (stage.dataset.swarm) {
        start ??= now;
        frames++;
        requestAnimationFrame(sample);
      } else if (start !== undefined) {
        window.timings.push({ frames, duration: now-start, width: innerWidth, height: innerHeight });
        frames = 0;
        start = undefined;
      }
    }
    new MutationObserver(records => {
      if (stage.dataset.swarm === "release") requestAnimationFrame(sample);
      for (const {oldValue} of records) {
        if (oldValue && observed.at(-1) !== oldValue) observed.push(oldValue);
      }
    }).observe(stage, { attributes: true, attributeFilter: ["data-swarm"], attributeOldValue: true });
  });
  const takePhases = () => page.evaluate(() => window.swarmPhases.splice(0));
  const sequence = ["waiting", "release", "weave", "resolve"];
  assert.equal(await page.locator("#horizon").isVisible(), true);
  const before = await page.locator("#horizon").screenshot();
  await page.mouse.move(55, 135);
  await sleep(360);
  assert.ok(!before.equals(await page.locator("#horizon").screenshot()), "Horizon should respond in perspective");
  const first = await ask(page, "Can you show a small plate and the point where an upright starts?");
  await sleep(1050);
  await page.screenshot({path:resolve(evidence,"globe-charge.png")});
  const caption = "The upright meets the plate at this point.";
  const built = await reply(page, first, 0, [
    { op: "title", title: "Plate with an upright" },
    { op: "add", object: { id: "plate", label: "Plate", geometry: plate } },
    { op: "add", object: {
      id: "upright", label: "Upright", position: [0.3, 0.58, 0],
      geometry: { kind: "box", size: [0.16, 1, 0.16] },
    } },
    { op: "add", object: {
      id: "connection", label: "Connection",
      geometry: { kind: "note", text: "Upright meets plate", anchor: { kind: "object", id: "plate", point: [0.3, 0.15, 0.1] } },
    } },
    { op: "camera", camera: { eye: [3, 2.8, 4.4], target: [0, 0.38, 0] } },
  ], caption);
  assert.equal(built.revision, 1);
  assert.deepEqual(await takePhases(), sequence);
  await page.locator('#app[data-mode="study"]').waitFor();
  await page.locator("#study-world").waitFor({ state: "visible" });
  await page.locator('#study-labels .studio-note-label[data-object-id="connection"]').waitFor({ state: "visible" });
  await waitUntil(() => read("scene_observe"), report => report.revision === 1 && noteInView(report, "connection"),
    "Coach could not observe the attached note in the original learner window");

  const cancelled = await ask(page, "Hide the plate.");
  await page.keyboard.press("Escape");
  await waitUntil(() => read("coach_read"), state => state.pending === null, "Escape did not cancel the pending question");
  await rejectsReply(cancelled, built.revision);
  assert.deepEqual(await read("scene_inspect"), built);

  const replaced = await ask(page, "Move the plate somewhere else.");
  const current = await ask(page, "Keep the same plate. Show the upright from the side.");
  assert.notEqual(replaced, current);
  await rejectsReply(replaced, built.revision);
  await rejectsReply(current, 0);
  assert.equal((await read("coach_read")).pending?.id, current);
  assert.deepEqual(await read("scene_inspect"), built);

  const sideCamera = { eye: [4.6, 0.7, 0.25], target: [0, 0.35, 0] };
  const side = await reply(page, current, built.revision, [
    { op: "camera", camera: sideCamera },
  ], "From the side, the upright is still anchored to the same plate.");
  assert.equal(side.revision, 2);
  assert.deepEqual(side.objects, built.objects);
  const drawn = await waitUntil(() => read("scene_observe"), report => report.view?.revision === side.revision
    && noteInView(report, "connection") && closeCamera(report.view.views[0].camera.eye, sideCamera.eye)
    && closeCamera(report.view.views[0].camera.target, sideCamera.target), "Side view was not rendered or settled");
  assert.deepEqual(await takePhases(), []);
  assert.equal(drawn.camera.target[1], sideCamera.target[1]);
  await rejectsReply(current, side.revision);
  assert.deepEqual(await read("scene_inspect"), side);
  await page.screenshot({ path: resolve(evidence, "learner-side.png"), animations: "disabled" });

  const wordsOnly = await ask(page, "Keep this view. Which object is the lower one?");
  const textResult = await reply(page, wordsOnly, side.revision, [], "The lower object is the rectangular plate.");
  assert.deepEqual(textResult, side);

  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(800, 650));
  await waitUntil(() => read("scene_observe"), report => report.view?.revision === side.revision
    && report.view.views[0].width <= 850 && noteInView(report, "connection"), "Narrow viewport did not redraw");
  const viewport = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    caption: document.querySelector("#study-reply")?.getBoundingClientRect().toJSON(),
  }));
  assert.equal(viewport.width, viewport.scrollWidth);
  assert.ok(viewport.caption.width > 0 && viewport.caption.left >= 0 && viewport.caption.right <= viewport.width);
  await page.screenshot({ path: resolve(evidence, "learner-narrow.png"), animations: "disabled" });

  const pipe = await ask(page, "Show me a hollow pipe.");
  const cutaway = await reply(page, pipe, side.revision, [
    { op: "clear" },
    { op: "add", object: { id: "tube", label: "Pipe", geometry: {
      kind: "tube", outerRadius: .7, innerRadius: .42, length: 3,
    } } },
    { op: "cue_capture", id: "closed", label: "Whole pipe", durationMs: 100 },
    { op: "cut", id: "tube", cut: { axis: "y", offset: 0, keep: "negative" } },
    { op: "cue_capture", id: "open", label: "Section", durationMs: 1400 },
  ], "A section through the pipe.", {flight: {
    path: [[-.6,-.5],[0,.6],[.7,-.2],[0,0]], durationMs: 2100, spread: .14,
  }});
  assert.equal(await page.evaluate(() => window.sawPlayback), true);
  assert.equal(await page.locator("[data-playing]").count(),0);
  assert.deepEqual(await takePhases(), sequence);
  await page.screenshot({ path: resolve(evidence, "learner-pipe.png") });
  console.log("Swarm timing", await page.evaluate(() => window.timings));
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1500, 900));
  await waitUntil(() => read("scene_observe"), report => report.view?.views[0].width > 1000, "Resize before bridge");
  const passage = (outlet) => ({
    kind: "sweep", stations: [
      { center: [-3,.75,0], radius: .85, bore: .70 },
      { center: [-1.4,.65,0], radius: .85, bore: .70 },
      { center: [.15,-.1,0], radius: .75, bore: .60 },
      { center: [1.65,-.66,0], radius: outlet + .23, bore: outlet + .08 },
      { center: [3,-.66,0], radius: outlet + .15, bore: outlet },
    ],
  });
  const whole = await reply(page, await ask(page,"Show a curved passage."),cutaway.revision,[
    {op:"clear"},
    {op:"add",object:{id:"passage",label:"Passage",finish:"steel",geometry:passage(.52)}},
    {op:"camera",camera:{eye:[4,2,10],target:[0,0,0]}},
  ],"The wall follows a curved centerline.");
  const observePassage = revision => waitUntil(() => read("scene_observe"), report =>
    report.view?.revision === revision && report.view.views[0].objects.find(o => o.id === "passage")?.framing,
    "Expected the projected passage bounds");
  const initial = await observePassage(whole.revision);
  assert.ok(initial.view.views[0].objects[0].framing.widthPx > 300);
  await page.screenshot({path:resolve(evidence,"passage-whole.png")});
  assert.deepEqual(await takePhases(), sequence);
  // Use readback from this viewport to enlarge a small subject before explaining the cut.
  const view = initial.view.views[0];
  const distance = view.objects[0].framing.widthPx < .52 * view.width ? 8 : 10;
  const follow = await ask(page,"Slice it along its length and shrink the outlet to half its diameter.");
  await page.locator("#app[data-waiting-globe]").waitFor({timeout:3000});
  await sleep(650);
  await page.screenshot({path:resolve(evidence,"followup-charge.png")});
  const sliced = await reply(page,follow,whole.revision,[
    {op:"camera",camera:{eye:[1.7,1.3,distance],target:[0,0,0]}},
    {op:"cut",id:"passage",cut:{axis:"z",offset:0,keep:"negative"}},
    {op:"cue_capture",id:"before",label:"Original outlet",durationMs:100},
    {op:"geometry",id:"passage",geometry:passage(.26)},
    {op:"cue_capture",id:"after",label:"Narrow outlet",durationMs:1400},
    ...[[-3,.75,.7],[3,-.66,.26]].map(([x,y,r],i)=>({op:"add",object:{
      id:"bore"+i,label:i ? "Outlet" : "Inlet",geometry:{kind:"note",
      text:(i ? "Outlet" : "Inlet")+"  Ø "+(2*r).toFixed(2)+" m",
      anchor:{kind:"object",id:"passage",point:[x,y+r,0]}}
    }})),
  ],"The outlet diameter halves from 1.04 m to 0.52 m. The inlet stays fixed.");
  const inspected = await observePassage(sliced.revision);
  assert.equal(inspected.view.views[0].objects.find(o=>o.id==="passage").framing.clipped,false);
  assert.deepEqual((await read("scene_inspect")).objects[0].geometry,passage(.26));
  await page.screenshot({path:resolve(evidence,"passage-cut.png")});
  assert.deepEqual(await takePhases(), []);
  const roof = await reply(page,await ask(page,"Show a folded roof with unequal corners."),sliced.revision,[
    {op:"clear"},
    {op:"add",object:{id:"fold",label:"Folded plate",geometry:{
      kind:"mesh",vertices:[[-3,0,1],[0,1.6,1],[3,-.5,1],[-3,.6,-1],[0,1.6,-1],[3,0,-1]],
      faces:[[0,1,3],[3,1,4],[1,2,4],[4,2,5]],
    }}},
    {op:"camera",camera:{eye:[4,4,9],target:[0,.5,0]}},
  ],"Four triangular panels meet along shared edges.");
  await page.screenshot({path:resolve(evidence,"folded-roof.png")});
  assert.deepEqual(await takePhases(), sequence);
  const opening = await ask(page, "Can you show a bridge opening as the water rises?");
  const moving = reply(page, opening, roof.revision, bridgeMotion(),
    "The deck rotates about the left pivot. Watch the free end trace an arc as the water rises.");
  const bridge = await moving;
  assert.equal(bridge.timeline[1].tracks.length,2);
  await page.screenshot({path:resolve(evidence,"bridge-open.png")});
  await page.keyboard.press("r");
  await page.keyboard.press("k");
  await page.locator('#study-stage[data-playing="paused"]').waitFor({state:"attached"});
  for (let i=0;i<10;i++) await page.keyboard.press("ArrowLeft");
  await sleep(150);
  await page.screenshot({path:resolve(evidence,"bridge-start.png")});
  for (let i=0;i<6;i++) await page.keyboard.press("ArrowRight");
  await sleep(150);
  await page.screenshot({path:resolve(evidence,"bridge-moving.png")});
  await page.keyboard.press("k");
  await page.keyboard.press("Escape");
  await page.locator("#study-reply").waitFor({state:"visible"});
  assert.deepEqual(await read("scene_inspect"),bridge);
  assert.deepEqual(await takePhases(), sequence);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.emulateMedia({ reducedMotion:"no-preference" });
  const continuity = JSON.parse(await readFile(resolve(root,"docs/benchmarks/continuity.json"),"utf8"));
  const wide = await reply(page,await ask(page,"Show constant discharge through a narrowing pipe."),bridge.revision,
    continuity,"Steady incompressible flow at 0.40 m³/s. The plot shows mean speed against discharge.");
  await page.screenshot({path:resolve(evidence,"continuity-wide.png")});
  assert.deepEqual(await takePhases(),sequence);
  const firstWater = await page.locator("#study-world").screenshot();
  await sleep(240);
  assert.ok(!firstWater.equals(await page.locator("#study-world").screenshot()),"Flow markers must move");
  const narrow = await reply(page,await ask(page,"Halve the outlet diameter."),wide.revision,
    [{op:"set",name:"D",value:.6}],"Half the diameter gives a quarter of the area. At fixed discharge the mean speed quadruples.");
  const checked = await waitUntil(() => read("scene_observe"), report =>
    report.view?.revision === narrow.revision && noteInView(report,"speed"), "Speed not drawn");
  assert.ok(Math.abs(checked.quantities.find(q => q.name === "V").value - .4/(Math.PI*.09)) < 1e-9);
  await page.screenshot({path:resolve(evidence,"continuity-narrow.png")});
  assert.deepEqual(await takePhases(),[]);
  const shapes = JSON.parse(await readFile(resolve(root,"docs/benchmarks/procedural.json"),"utf8"));
  const illustrated = await reply(page,await ask(page,"Compare more geometric constructions."),narrow.revision,
    shapes,"Top row · twisted loft, sliced revolution, Boolean difference. Below · sampled surface and particle field.");
  const report = await waitUntil(() => read("scene_observe"), r => r.view?.revision === illustrated.revision,
    "Generated shapes did not render");
  assert.equal(report.view.views[0].objects.filter(o=>o.framing && !o.framing.clipped).length,5);
  await page.screenshot({path:resolve(evidence,"procedural.png")});
  assert.deepEqual(await takePhases(), sequence);
  await page.emulateMedia({ reducedMotion:"reduce" });
  // A front view deliberately hides the rear bearing. Keep both physical
  // objects intact and allow a change in viewpoint only on the second turn.
  const targets = ["screen","bearing"];
  const front = await reply(page,await ask(page,"Can I see both supports from the front?"),illustrated.revision,[
    {op:"clear"},
    {op:"add",object:{id:"screen",label:"Front support",finish:"concrete",position:[0,0,1.55],
      geometry:{kind:"box",size:[2.4,2,.55]}}},
    {op:"add",object:{id:"bearing",label:"Rear bearing",finish:"steel",color:"#ffaf55",position:[0,0,-1.55],
      geometry:{kind:"cylinder",radius:.82,length:1}}},
    {op:"camera",camera:{eye:[0,0,8],target:[0,0,0]}},
    {op:"inspect",targets},
  ],"In this front view the two supports line up.");
  async function inspection(revision) {
    const report = await waitUntil(()=>read("scene_observe"),r=>r.view?.revision===revision &&
      r.view.views[0].inspection, "No inspection at the rendered revision");
    return report.view.views[0];
  }
  const blocked = await inspection(front.revision);
  const problem = blocked.inspection.remaining.find(f=>f.id==="bearing" && f.issue==="blocked");
  assert.equal(problem?.blocker,"screen");
  assert.equal(blocked.inspection.action,"unchanged");
  assert.equal(blocked.inspection.raster.coverage.find(item=>item.id==="bearing").pixels,0);
  assert.ok(blocked.inspection.raster.coverage.find(item=>item.id==="screen").pixels>100);
  await page.screenshot({path:resolve(evidence,"inspection-front.png")});
  const sideView = await reply(page,await ask(page,"Move around so I can see behind it."),front.revision,
    [{op:"inspect",targets:[problem.blocker,problem.id],allowOrbit:true}],
    "The amber bearing sits behind the front support. Only the viewing angle changed.");
  const corrected = await inspection(sideView.revision);
  assert.equal(corrected.inspection.action,"orbited");
  assert.deepEqual(corrected.inspection.remaining,[]);
  assert.ok(corrected.inspection.samples.every(s=>s.tested>0 && s.clear===s.tested));
  assert.ok(corrected.inspection.raster.coverage.every(item=>item.pixels>100));
  console.log("Inspection before and after",JSON.stringify([blocked.inspection,corrected.inspection]));
  assert.deepEqual(sideView.objects,front.objects);
  assert.deepEqual(sideView.camera,front.camera);
  assert.notDeepEqual(corrected.camera,front.camera);
  await page.screenshot({path:resolve(evidence,"inspection-repaired.png")});
  const detail = await reply(page,await ask(page,"Keep both in a close-up."),sideView.revision,[
    {op:"camera",camera:{eye:[2.2,0,.1],target:[0,0,0]}},{op:"inspect",targets},
  ],"The full outlines are in view.");
  const fitted = await inspection(detail.revision);
  assert.equal(fitted.inspection.action,"reframed");
  assert.ok(fitted.inspection.before.some(i=>["clipped","outside"].includes(i.issue)));
  assert.deepEqual(fitted.inspection.remaining,[]);
  await page.screenshot({path:resolve(evidence,"inspection-fit.png")});
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(800,650));
  const resized = await waitUntil(()=>read("scene_observe"), r=>r.view?.revision===detail.revision &&
    r.view.views[0].width<=850 && r.view.views[0].inspection, "Expected fresh narrow inspection");
  const narrowView = resized.view.views[0];
  assert.deepEqual(narrowView.inspection.remaining,[]);
  assert.notDeepEqual(narrowView.camera,fitted.camera);
  await page.screenshot({path:resolve(evidence,"inspection-narrow.png")});
  const canvas = await page.locator("#study-world").boundingBox();
  await page.mouse.move(canvas.x+canvas.width/2,canvas.y+canvas.height/2);
  await page.mouse.wheel(0,160);
  const manual = await waitUntil(()=>read("scene_observe"),r=>r.view?.views[0].inspection?.action==="manual",
    "User zoom should take precedence");
  assert.notDeepEqual(manual.view.views[0].camera,narrowView.camera);
  assert.deepEqual(await read("scene_inspect"),detail);

  const crowded = await reply(page,await ask(page,"Stress test note placement"),detail.revision,[
    {op:"clear"},
    {op:"add",object:{id:"hub",label:"Hub",geometry:{kind:"box",size:[1,1,1]}}},
    ...Array.from({length:11},(_,i)=>({op:"add",object:{id:"note"+i,label:"Note "+i,
      geometry:{kind:"note",text:"Test label "+i,anchor:{kind:"object",id:"hub",point:[0,0,0]}}}})),
    {op:"inspect",targets:["hub"]},
  ],"Several notes share one anchor.");
  const labels = await inspection(crowded.revision);
  assert.equal(labels.objects.filter(item=>item.id.startsWith("note") && item.state==="visible").length,11);
  assert.ok(!labels.warnings?.some(w=>w.issue.startsWith("label-")));
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1500,900));
  const restore = await ask(page, "Bring back the plate.");
  const restored = await reply(page, restore, crowded.revision, [
    { op: "clear" },
    ...side.objects.map(object => ({ op: "add", object })),
    { op: "camera", camera: side.camera },
  ], "The plate is back.");
  assert.deepEqual(await takePhases(), []);
  await close();
  page = await launch();
  await page.locator('#app[data-mode="study"]').waitFor();
  await page.locator("#study-world").waitFor({ state: "visible" });
  assert.deepEqual(await read("scene_inspect"), restored);
  assert.equal((await read("coach_read")).pending, null);
  await waitUntil(() => read("scene_observe"), report => report.view?.revision === restored.revision
    && noteInView(report, "connection"), "Saved scene did not render after restart");
  await page.screenshot({ path: resolve(evidence, "learner-resumed.png"), animations: "disabled" });

  await close();
  desktop = await _electron.launch({
    cwd: root,
    executablePath: electronPath,
    args: [".", "--axiom-studio", "--force-device-scale-factor=1"],
    env: { ...process.env, AXIOM_DATA_DIR: profile },
  });
  page = await desktop.firstWindow();
  page.on("pageerror", error => errors.push(error.message));
  await page.locator("#studio-canvas").waitFor();
  assert.deepEqual(await page.evaluate(() => window.studio.load()), restored);
  assert.deepEqual(errors, []);
  console.log("Learner desktop passed: original launch, prompt, viewport readback, interruption, stale rejection, text-only reply, resize, restart, and shared workbench scene. Provider: deterministic MCP test client; Electron on " + process.platform + ".");
}

try {
  await mkdir(evidence, { recursive: true });
  const page = await launch();
  await page.locator('#app[data-mode="idle"]').waitFor();
  if(await page.locator("#app[data-intro]").count())await page.keyboard.press("Escape");
  if(process.argv.includes("--questions")) await exerciseQuestions(page);
  else if(process.argv.includes("--light")) await exerciseLight(page);
  else if(process.argv.includes("--compose")) await exerciseComposition(page);
  else if(process.argv.includes("--fields")) await exerciseFields(page);
  else if(process.argv.includes("--diagrams")) await exerciseDiagrams(page);
  else if(process.argv.includes("--multi")) await exerciseMulti(page);
  else if(process.argv.includes("--handles")) await exerciseHandles(page);
  else if(process.argv.includes("--explore")) await exerciseExplore(page);
  else if(process.argv.includes("--detail")) await exerciseDetail(page);
  else if(process.argv.includes("--equations")) await exerciseEquations(page);
  else if(process.argv.includes("--flow")) await exerciseFlow(page);
  else if(process.argv.includes("--inputs")) await exerciseInputs(page);
  else if(process.argv.includes("--preview")) await exercisePreview(page);
  else await exerciseLearner(page);
} finally {
  try {
    await close();
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
}

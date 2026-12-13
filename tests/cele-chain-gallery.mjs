import assert from "node:assert/strict";
import {readFileSync as read,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {audit} from "./cele-chain.mjs";
const root="test-results/cele-01/";
const titles=["Original pile","Spread","Section","Half height","Equal volume","Restore radius"];
function load(folder){
  const dir=root+folder+"/";
  const records=JSON.parse(read(dir+"index.json")).map(({id,stage,imageSha256})=>{
    const path=dir+id+"-"+stage;
    const record=JSON.parse(read(path+".json"));
    const png=read(path+".png");
    assert.equal(createHash("sha256").update(png).digest("hex"),imageSha256);
    assert.ok(Object.values(record.issues).every(list=>!list.length));
    return {...record,image:png.toString("base64")};
  });
  audit(records);
  return records;
}
const wide=load("chain"),narrow=load("chain-narrow");
const escape=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const slides=wide.map((record,i)=>{
  assert.deepEqual(record.scene,narrow[i].scene);
  assert.equal(record.prompt,narrow[i].prompt);
  return `<section ${i?"hidden":""}><article><small>${i?"FOLLOW-UP 0"+i:"STARTING QUESTION"}</small>
    <h2>${escape(record.prompt)}</h2><p>${escape(record.text)}</p>
    <small>REVISION ${record.scene.revision} &nbsp; / &nbsp; 4π m³ TOTAL</small></article>
    <button class="view" aria-label="Enlarge ${titles[i]}">${[record,narrow[i]].map(r=>`<img alt="${titles[i]}" src="data:image/png;base64,${r.image}">`).join("")}</button></section>`;
});
writeFileSync(root+"lesson.html",`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AXIOM · One pile, five follow-ups</title><style>
*{box-sizing:border-box}body{max-width:1620px;margin:3vw auto;padding:0 4vw;background:#06121c;color:#f2f9fa;font:16px/1.55 system-ui}
small{font:600 12px monospace;letter-spacing:.09em;color:#89e1df}h1{font-size:clamp(27px,3.4vw,56px);letter-spacing:-.045em;margin:6px 0 20px}h2{font-size:clamp(18px,1.65vw,29px);line-height:1.3}
p,footer{color:#bdd1dc}nav,header{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}header{justify-content:space-between;align-items:center}
button{font:inherit;padding:9px 14px;color:inherit;background:#102431;border:1px solid #29515c;border-radius:6px;cursor:pointer}
button[aria-pressed=true],button:hover{color:#031620;background:#83dedb}section:not([hidden]){display:grid;grid-template-columns:1fr 2.3fr;gap:3vw;align-items:center;margin:24px 0}
.view{background:transparent;padding:0;cursor:zoom-in;overflow:hidden}img{display:block;width:100%}
body:not(.narrow) .view img:last-child,.narrow .view img:first-child{display:none}
.narrow .view{max-width:65vh;margin:auto}footer{border-top:1px solid #27505b;padding:14px 0;font-size:14px}
dialog{padding:0;max-width:98vw;background:none;border:0;cursor:zoom-out}dialog img{max-height:94vh;object-fit:contain}dialog::backdrop{background:#000d}
@media(max-width:900px){section:not([hidden]){grid-template-columns:1fr}button{font-size:14px;padding:7px}}
</style><header><small>AXIOM &nbsp; / &nbsp; MSTE &nbsp; / &nbsp; 12 DEC 2026</small><button id="size">Show narrow window</button></header>
<h1>One pile, five follow-ups</h1><nav>${titles.map((t,i)=>`<button aria-pressed="${i===0}">${i} · ${t}</button>`).join("")}</nav>
<main aria-live="polite">${slides.join("")}</main>
<footer>Use the arrow keys to step through the lesson. Select a capture to enlarge it. These are real learner views from two scripted local coach runs at 1500 × 900 and 900 × 900. Reduced motion was enabled. Displayed volumes are rounded separately.</footer>
<dialog><img alt=""></dialog><script>
const tabs=document.querySelectorAll("nav button"),slides=document.querySelectorAll("section"),d=document.querySelector("dialog"),size=document.querySelector("#size");
let current=0;
tabs.forEach((b,i)=>b.onclick=()=>{current=i;tabs.forEach((t,j)=>{t.setAttribute("aria-pressed",i===j);slides[j].hidden=i!==j})});
size.onclick=()=>size.textContent=document.body.classList.toggle("narrow")?"Show wide window":"Show narrow window";
document.onkeydown=e=>{if(!d.open&&["ArrowLeft","ArrowRight"].includes(e.key))tabs[current+(e.key==="ArrowRight"?1:-1)]?.click()};
document.querySelectorAll(".view").forEach(b=>b.onclick=()=>{const img=[...b.children].find(i=>i.offsetWidth);d.firstChild.src=img.src;d.firstChild.alt=img.alt;d.showModal()});
d.onclick=()=>d.close();
</script></html>`);

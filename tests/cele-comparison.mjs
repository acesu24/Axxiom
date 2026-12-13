import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const folder="test-results/cele-01/";
const runs=["replay","diagram","diagram-narrow"];
const cases=["MSTE1-first","MSTE1-next","PSAD1-first","PSAD1-next"];
const titles=["Five equal intervals","Thirty seconds of waiting","Clockwise moment","Reduced lever arm"];
const captions=[
  "The camera pulls back and uses a longer lens so the blocks obscure less of each other.",
  "The amber interval still represents 30 seconds. Each blue interval represents 66 seconds.",
  "The coach included the small arrowhead among the inspection targets. AXIOM fitted the complete diagram around it.",
  "The lower force deliberately crosses the plate. AXIOM keeps the partial obstruction in the report."
];
const scores=runs.map(run=>{
  const rows=JSON.parse(readFileSync(folder+run+"/index.json"));
  assert.equal(rows.length,12);
  return rows.filter(row=>Object.values(row.issues).every(list=>!list.length)).length;
});
function render(run,id,index) {
  const path=folder+run+"/"+id;
  const png=readFileSync(path+".png");
  const record=JSON.parse(readFileSync(path+".json"));
  assert.equal(createHash("sha256").update(png).digest("hex"),record.imageSha256);
  const view=record.readback.view.views[0], check=view.inspection;
  const detail=id==="PSAD1-first" ? "Arrowhead height · "+view.objects.find(o=>o.id==="head").framing.heightPx+" px" :
    check.samples.map(s=>s.clear+"/"+s.tested+" clear").join(" · ");
  return `<figure><figcaption>${["Original","Diagram mode","Narrow window"][index]} · Viewport ${view.width} × ${view.height}</figcaption>
  <button aria-label="Enlarge ${id} ${run}"><img alt="${id} ${run}" src="data:image/png;base64,${png.toString("base64")}"></button>
  <div>${detail}</div></figure>`;
}
writeFileSync(folder+"comparison.html",`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AXIOM · Diagram review</title><style>
body{margin:4vw auto;background:#06131c;color:#effaff;font:16px/1.5 system-ui;width:92%;max-width:1650px}
h1{font-size:clamp(34px,4vw,62px);letter-spacing:-.05em;margin:14px 0;line-height:1.1}
small,figcaption,figure div{color:#86e1de;font:600 13px monospace;line-height:1.5}
section{margin:34px 0;border-top:1px solid #28424c}article{display:grid;grid-template-columns:5fr 5fr 3fr;gap:15px}
figure{margin:0}p{color:#b5cbd5;max-width:85ch}h2{margin-bottom:0}
img{display:block;width:100%}button{width:100%;margin:8px 0;padding:0;cursor:zoom-in;background:none;border:1px solid #34545e}
dialog{border:0;padding:0;background:none;cursor:zoom-out;max-width:98vw}dialog img{max-height:94vh;object-fit:contain}dialog::backdrop{background:#010a10f2}
@media(max-width:900px){article{grid-template-columns:1fr}}
</style><small>AXIOM   /   CELE   /   12 DEC 2026</small>
<h1>Same lesson, clearer view</h1>
<p>Views without flags went from ${scores[0]}/12 to ${scores[1]}/12 at desktop width. The narrow window scored ${scores[2]}/12. These four cases account for the original flags. Select any image for full resolution.</p>
${cases.map((id,i)=>`<section><h2>0${i+1} &nbsp; ${titles[i]}</h2><p>${captions[i]}</p><article>${runs.map((run,j)=>render(run,id,j)).join("")}</article></section>`).join("")}
<p>Clear counts refer to sampled rays on each target. The samples cannot establish full visibility or student understanding. These Windows Electron captures use a scripted local coach and reduced motion.</p>
<dialog><img alt=""></dialog><script>
const d=document.querySelector("dialog");for(const b of document.querySelectorAll("button"))b.onclick=()=>{d.firstChild.src=b.firstChild.src;d.firstChild.alt=b.firstChild.alt;d.showModal()};d.onclick=()=>d.close();
</script></html>`);

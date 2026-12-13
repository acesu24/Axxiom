import "./cele-check.mjs";
import {readFileSync,writeFileSync} from "node:fs";
const dir="test-results/cele-01/replay/";
const titles=["Loader","Stockpile","Channel","Rainfall","Couple","Elastic tie"];
const cases=JSON.parse(readFileSync("docs/benchmarks/cele-01/draw.json"));
const escape=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
function panel(id,stage){
  const file=dir+id+"-"+stage;
  const {prompt,text,issues}=JSON.parse(readFileSync(file+".json"));
  const flags=[...issues.remaining,...issues.warnings].map(v=>v.issue==="partial"?v.id+" partly obscured by "+v.blocker:v.id+" · "+v.issue);
  return `<article><small>${stage==="first"?"01   /   FIRST QUESTION":"02   /   FOLLOW-UP"}</small>
  <h2>${escape(prompt)}</h2><button class="zoom" aria-label="Enlarge ${id} ${stage}"><img alt="${escape(prompt)}" src="data:image/png;base64,${readFileSync(file+".png").toString("base64")}"></button>
  <p>${escape(text)}</p><div class="${flags.length?"warning":""}">${flags.length?"Review · "+escape(flags.join(" · ")):"No inspection flags"}</div></article>`;
}
writeFileSync(dir+"index.html",`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AXIOM · CELE study 01</title><style>
*{box-sizing:border-box}body{margin:auto;background:#06121b;color:#eef7fa;font:16px/1.5 system-ui;max-width:1800px;padding:3vw}
small,article div{font:600 12px monospace;letter-spacing:.09em;color:#88e9e2}
h1{font-size:clamp(28px,3.2vw,52px);letter-spacing:-.04em;line-height:1.12;margin:14px 0}
p,footer{color:#b9cbd6}nav{display:flex;gap:7px;flex-wrap:wrap;margin:28px 0}
button{font:inherit;background:#10252f;color:inherit;border:1px solid #2c4955;padding:9px 14px;border-radius:6px;cursor:pointer}
button:hover,button[aria-pressed=true]{color:#04131b;background:#8ee1db}
section:not([hidden]){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2vw}
article{display:grid;grid-template-rows:auto minmax(5.4em,auto) auto 1fr auto}
h2{font-size:18px;line-height:1.35;font-weight:550;margin:10px 0}
img{display:block;width:100%}.zoom{padding:0;overflow:hidden;cursor:zoom-in;align-self:start}
.warning{color:#ffc276}footer{border-top:1px solid #264453;margin-top:30px;padding:18px 0;font-size:14px}
dialog{border:0;background:#06121b;padding:0;cursor:zoom-out;max-width:98vw}dialog img{max-height:94vh;object-fit:contain}dialog::backdrop{background:#02080eef}
@media(max-width:900px){section:not([hidden]){grid-template-columns:1fr;gap:36px}article{display:block}button{font-size:14px;padding:7px}}
</style><small>AXIOM   /   CELE STUDY 01   /   12 DEC 2026</small>
<h1>What changes when a student asks again?</h1>
<p>6 scenes revised in place · 12 numerical and geometry checks passed · 4 views flagged for review</p>
<nav>${cases.map(({id},i)=>`<button aria-pressed="${i===0}">${id.slice(0,-1)} · ${titles[i]}</button>`).join("")}</nav>
${cases.map(({id},i)=>`<section ${i?"hidden":""}>${panel(id,"first")}${panel(id,"next")}</section>`).join("")}
<footer>Select an image to enlarge it. Click again or press Escape to return. These are desktop replay captures at 1500 × 900 with reduced motion. Codex wrote the practice questions and coached the scenes. Follow-ups were drawn after the initial captures. Live AGY and student comprehension remain untested.</footer>
<dialog aria-label="Full resolution view"><img alt=""></dialog>
<script>
const buttons=document.querySelectorAll("nav button"), sections=document.querySelectorAll("section"), dialog=document.querySelector("dialog");
buttons.forEach((button,i)=>button.onclick=()=>buttons.forEach((b,j)=>{b.setAttribute("aria-pressed",i===j);sections[j].hidden=i!==j}));
document.querySelectorAll(".zoom").forEach(b=>b.onclick=()=>{dialog.firstChild.src=b.firstChild.src;dialog.firstChild.alt=b.firstChild.alt;dialog.showModal()});
dialog.onclick=()=>dialog.close();
</script></html>`);

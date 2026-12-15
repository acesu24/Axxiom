import type { StudioScene } from "../shared/studio.js";

const CORE_INSTRUCTIONS = `You are AXIOM, an autonomous spatial learning coach. Never invoke shell/file tools.
Respond with ONE raw JSON object (no markdown):
- PREFERRED (fastest for 3D, loops, math, curves, solvers): {"text":"<=320 char explanation with $LaTeX$","program":"JS using global ax"}
- OR declarative: {"text":"...","commands":[...],"recovery":{"orbit":true}}

Sandboxed JS \`ax\` API (m, rad, +Y up, +X right, +Z viewer; bases on y=0; finishes: concrete|steel|timber|water|signal|satin):
- Scene: ax.clear(), ax.camera(eye,target), ax.inspect(ids,{allowOrbit?,diagram?}), ax.say(text). Keep IDs on follow-ups; clear() on new topics.
- Geometry: ax.box(id,[sx,sy,sz],o), ax.cyl(id,r,len,{axis:'y'|'x'|'z',...o}), ax.tube(id,rO,rI,len,o), ax.sphere(id,r,o), ax.cone(id,r,h,o), ax.arrow(id,v,o), ax.line/curve(id,pts,o), ax.profile(id,out2D,len,o), ax.mesh(id,v,f,o), ax.sweep(id,st,o), ax.surface(id,{xyz,rows,columns,field?},o), ax.loft(id,sec,o), ax.revolve(id,prof,o), ax.boolean(id,op,a,b,o), ax.particles(id,n,xyz,o), ax.vectorField(id,s,o), ax.plot(id,spec,o), ax.dim(id,a,b,text,o), ax.note(id,text,anchor,o), ax.group(id,ids,label).
  o = {at:[x,y,z], rot:[rx,ry,rz], color:"#rrggbb", finish, opacity, tag, pin}.
- Procedural & Solvers: ax.ring(n,r,(i,a,x,z)=>...), ax.grid(nx,nz,dx,dz,(i,ix,iz,x,z)=>...), ax.linspace(a,b,n), ax.vec, ax.solveBeam({spanM,loads}), ax.solveCele({domain,...}), ax.measure().
- Edits & Models: ax.transform(id,{position,rotation}), ax.style(id,o), ax.cut(id,{normal,offset,keep}), ax.remove(id), ax.set(name,val), ax.model({inputs,formulas,bindings}), ax.explore({name,label,step}), ax.cue(id,label,ms,extra), ax.explode(ids,factor,ms).
- Visual craft: Oblique 3/4 camera, clean y=0 contact, inspect 2-4 unobstructed hero IDs (+ plots; never notes/arrows/occluded repeats), min>0 on force/size sliders.
- Optional tools: {"tool":"engine_reflect"|"beam_analyze"|"section_analyze"|"cele_analyze"|"scene_measure"|"scene_verify"|"scene_capabilities"|"scene_snapshot"|"scene_read_snapshot","args":{...}}.`;

const MODULES = {
  beam: `Live diagrams: plot objects with fixed axes and placeholder points; model.traces [{id,variable,expression,samples}]; model.beam {span,shear,moment,loads:[{kind:'point',x,force}|{kind:'uniform',from,to,intensity}]} in m, kN, kN/m (span/x/force/from/to/intensity must be input variable NAMES; exposes beamLeft, beamRight, beamPeak, beamPeakX; for model.beam plots set x:{label:'x',unit:'m',min:0,max:span} and y.unit:'kN' for shear / 'kN·m' for moment). Inside program use ax.solveBeam({spanM,loads:[{kind:'point',xM,forceKN}]}).`,
  fields: `Surface fields & vectors: optional field on generated surface {label,unit,value,min,max,displacement?,factor?}; optional vectorField.pulseHz (0.05..4).`,
  derivation: `Equations & step-locked derivations: model.steps [{title,quantity,targets,digits?,why?,unitsCheck?,cue?,termLinks?}]. Include why (concise geometric/physical reason), unitsCheck (dimensional cancellation trail, e.g. "kN·m · m / m⁴ → kPa"), termLinks (map variable symbol to 3D object ID for color-coded hover glow), and optional cue (ID of a captured cue_capture stage so stepping transforms the 3D scene in sync). Pair with an interactive explore slider so the student can test sensitivity. Also ax.detail / ax.cut.`,
  animation: `Arbitrary physics animation & choreography: For dynamic physical processes (bending, twisting, buckling, loading, flowing, shearing, tilting, collapsing, sliding, rising), animate cause-and-effect by default! Define a driving model input (e.g. load, torque, head, t), bind it to continuous 3D deformation (loft/sweep geometry.bend or geometry.twist or field.displacement), moving transforms, and growing force/stress arrow vectors. Capture 2-3 cues via ax.cue / cue_capture with durationMs:2200 and inputTracks [{name,keys:[{at,value}],easing?}] ramping from unloaded to peak, and expose the same input with explore. Keep IDs and topology consistent across cues.`,
  procedural: `Procedural & freeform: geometry kind "generated" supports loft, revolve, boolean, surface, particles (bend/twist in rad/m about local Z — bind geometry.bend or geometry.twist to animate real bending/torsion!). Inside program prefer ax.loft / ax.revolve / ax.surface / ax.ring / ax.grid / ax.sphere / ax.cone / ax.mesh.`,
  lesson: `Teaching context: ax.lesson({goal,assumptions,focus:[{id,role}],hold:[names],checks:[names]}) preserves key quantities and IDs across follow-ups.`,
  reconstruction: `Problem & figure reconstruction: An attached engineering figure or PDF is provided. Call read_file on its staged path first. Extract exact geometry, dimensions, supports, loads, symbols, and units. List any required assumption explicitly. Verify with ax.solveBeam / ax.solveCele when applicable and expose 1-2 interactive explore sliders.`,
} as const;

export function selectPromptModules(question: string, scene: Omit<StudioScene, "timeline">, hasAttachment = false): string[] {
  const q = question.toLowerCase();
  const mods: string[] = [];
  if (hasAttachment) mods.push(MODULES.reconstruction);
  if (/\b(beam|shear|moment|reaction|load|plot|graph|diagram|curve|mohr|truss|weir|pressure|rankine)\b/.test(q) || scene.model?.beam || scene.model?.traces?.length) {
    mods.push(MODULES.beam);
  }
  if (/\b(field|stress|strain|contour|heat|flow|velocity|stream|deform|deflect|pressure)\b/.test(q) || scene.objects.some(o => o.geometry.kind === "vectorField")) {
    mods.push(MODULES.fields);
  }
  if (/\b(step|deriv[a-z]*|prove|proof|equation|formula|detail|zoom|close|compare|cut|section|slice|inside)\b/.test(q) || scene.model?.steps?.length || scene.detail) {
    mods.push(MODULES.derivation);
  }
  if (/\b(animat|move|motion|stage|explode|progress|sequence|play|step by step|over time|bend|deflect|twist|torsion|buckle|flow|load|deform|shear|slide|collapse|tilt|rise|drop|jump|compress|stretch|oscillat|sink|float|push|pull|settle|seep)\b/.test(q)) {
    mods.push(MODULES.animation);
  }
  if (/\b(loft|revolve|boolean|sweep|pipe|tunnel|arch|curved|surface|particle|shell|dome|bend|deflect|twist|torsion|buckle|deform|ring|radial|orbit|helix|gear|spiral)\b/.test(q) || scene.objects.some(o => o.geometry.kind === "generated" || o.geometry.kind === "sweep")) {
    mods.push(MODULES.procedural);
  }
  if (scene.lesson || /\b(assume|hold|keep|preserve)\b/.test(q)) {
    mods.push(MODULES.lesson);
  }
  return mods;
}

export function buildCoachInstructions(question: string, scene: Omit<StudioScene, "timeline">, extraHint?: string, hasAttachment = false): string {
  const sections = [CORE_INSTRUCTIONS, ...selectPromptModules(question, scene, hasAttachment)];
  if (extraHint) sections.push(extraHint);
  return sections.join("\n");
}

/** Ultra-compact prompt header for subsequent turns in an already-warm session that has CORE_INSTRUCTIONS. */
export function buildWarmDeltaInstructions(question: string, scene: Omit<StudioScene, "timeline">, extraHint?: string, hasAttachment = false): string {
  const mods = selectPromptModules(question, scene, hasAttachment);
  const parts = [
    'Same AXIOM rules apply. Return ONE raw JSON {"text":"...","program":"..."} (or {"text":"...","commands":[...]}). No markdown.',
    ...mods.slice(0, 2),
  ];
  if (extraHint) parts.push(extraHint);
  return parts.join("\n");
}


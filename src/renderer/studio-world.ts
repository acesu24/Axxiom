import {engineeringText} from "./engineering-text";
import type { Finish } from "../shared/studio";
import { particlePosition } from "../shared/procedural";
import { visiblePixels } from "./visibility-mask";
import { pinInspector } from "../shared/anchor-visibility";
import { framingRisk, planView, verifyView } from "../shared/view-inspection";
import { Radiance } from "./radiance";
import { placeLabels,type Obstacle } from "./callouts";
import {Detail} from "./detail";
import {explorationControls,type StudioControl} from "../shared/studio";
import {handlePath,handlePoint,type Sample} from "../shared/spatial-handle";
import {fieldMesh,FieldView} from "./field-view";
import {PlotProbe} from "./plot-probe";
import {Equations} from "./equations";
import {sampleStudioTimeline} from "../shared/studio-timeline";
import { AXIOM_THEMES, type AxiomTheme } from "./themes";
import { lightColor, surface } from "./surface";
import {vectorGlyph} from "./vector-glyph";
import { sampleModel } from "./constellation";
import * as THREE from "three";
import { studioCurvePoints, studioPlotPoints, studioVectorArrows } from "../shared/studio-drawing";
import { createStudioGraph } from "../shared/studio-graph";
import type { StudioCamera, StudioGeometry, StudioObject, StudioScene } from "../shared/studio";
import { formatDistance, resolveDimension } from "../shared/studio-measurements";
import type { StudioViewport } from "../shared/studio-observation";

import { isCuttable, solidTriangles } from "../shared/studio-solids";

type Point = [number, number, number];
type ResolvedDimension = ReturnType<typeof resolveDimension>;
type Surface = THREE.MeshBasicMaterial | THREE.LineBasicMaterial | THREE.PointsMaterial;
type SurfaceRole = "pulse" | "field" | "fill" | "body" | "cap" | "edge" | "line" | "grid";

interface Hooks {
  select(id: string | null): void;
  orbit(camera: StudioCamera): void;
  unavailable(): void;
  onDraw?(view: StudioCamera): void;
}

interface RenderOptions {
  timeMs?: number;
  inspect?: boolean;
  holdCamera?:boolean;
  immediate?: boolean;
  interactive?: boolean;
}

interface SceneEntry {
  advance?: (seconds:number) => void;
  arrow: boolean;
  finish: Finish;
  group: THREE.Group;
  geometryKey: string;
  surfaces: Array<{ material: Surface; role: SurfaceRole }>;
  labels: Array<{ element: HTMLSpanElement; point: THREE.Vector3 }>;
}

const epsilon = 1e-8;
const up = new THREE.Vector3(0, 1, 0);
function scenePalette(theme:AxiomTheme){
  const selectedTone=new THREE.Color(theme.teal);
  return {theme,selectedTone,cutTone:new THREE.Color(theme.amber),paper:selectedTone.clone().lerp(new THREE.Color(0xffffff),.74)};
}
const axisNumber = new Intl.NumberFormat("en", { maximumSignificantDigits: 6, useGrouping: false });

function meshGeometry(vertices: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function addMesh(entry: SceneEntry, geometry: THREE.BufferGeometry, role: "body" | "cap"): THREE.Mesh {
  const material = surface(geometry, role === "cap", entry.finish, entry.arrow);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  entry.surfaces.push({ material, role });
  entry.group.add(mesh);
  return mesh;
}

function addEdges(entry: SceneEntry, mesh: THREE.Mesh): void {
  const material = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 25), material);
  edges.userData.decoration = true;
  entry.surfaces.push({ material, role: "edge" });
  mesh.add(edges);
}

function addArrow(entry: SceneEntry, value: Point): void {
  const vector = new THREE.Vector3(...value);
  const length = vector.length();
  if (length < epsilon) return;
  const glyph=vectorGlyph(length);
  const orientation = new THREE.Quaternion().setFromUnitVectors(up, vector.normalize());
  const shaft = addMesh(entry,glyph.shaft,"body");
  const tip = addMesh(entry,glyph.tip,"body");
  shaft.position.copy(vector).multiplyScalar(glyph.neck/2);
  tip.position.copy(vector).multiplyScalar(length);
  shaft.quaternion.copy(orientation);
  tip.quaternion.copy(orientation);
}

function addLine(entry: SceneEntry, points: THREE.Vector3[], disconnected = false, role: SurfaceRole = "line") {
  const material = new THREE.LineBasicMaterial();
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  entry.surfaces.push({ material, role });
  const line = disconnected ? new THREE.LineSegments(geometry, material) : new THREE.Line(geometry, material);
  if (role === "grid") line.userData.decoration = true;
  entry.group.add(line);
  return line;
}

function makeLabel(object: StudioObject, text: string): HTMLSpanElement {
  const label = document.createElement("span");
  label.className = "studio-note-label";
  label.dataset.objectId = object.id;
  engineeringText(label,text);
  return label;
}

function addDimension(entry: SceneEntry, object: StudioObject, dimension: ResolvedDimension): void {
  const from = new THREE.Vector3(...dimension.from);
  const to = new THREE.Vector3(...dimension.to);
  const length = dimension.distanceM;
  entry.group.userData.dimension=true;
  const marker = Math.min(.064, Math.max(.013, length * .012));
  if (length > 0) {
    const direction = to.clone().sub(from).normalize();
    const normal = Math.abs(direction.y) < .9 ? up : new THREE.Vector3(1, 0, 0);
    const tick = direction.clone().cross(normal).normalize().addScaledVector(direction,.45).multiplyScalar(marker*3);
    addLine(entry, [
      from, to,
      from.clone().sub(tick), from.clone().add(tick),
      to.clone().sub(tick), to.clone().add(tick),
    ], true);
    addMesh(entry, new THREE.OctahedronGeometry(marker), "body").position.copy(to);
  }
  addMesh(entry, new THREE.OctahedronGeometry(marker), "body").position.copy(from);
  const label = makeLabel(object, formatDistance(length));
  label.classList.add("studio-dimension-label");
  entry.labels.push({ element: label, point: from.clone().add(to).multiplyScalar(.5) });
}

function addDrawingLabel(entry: SceneEntry, object: StudioObject, text: string, point: Point) {
  const element = makeLabel(object, text);
  element.classList.add("studio-drawing-label");
  entry.labels.push({ element, point: new THREE.Vector3(...point) });
}

function addPlot(entry: SceneEntry, object: StudioObject, plot: Extract<StudioGeometry, { kind: "plot" }>) {
  const { width, height, x, y } = plot;
  const grid: THREE.Vector3[] = [];
  for (let step = 1; step <= 4; step++) {
    const px = width * step / 4;
    const py = height * step / 4;
    grid.push(new THREE.Vector3(px, 0, 0), new THREE.Vector3(px, height, 0),
      new THREE.Vector3(0, py, 0), new THREE.Vector3(width, py, 0));
  }
  addLine(entry, grid, true, "grid");
  addLine(entry, [new THREE.Vector3(0, height, 0), new THREE.Vector3(), new THREE.Vector3(width, 0, 0)], false, "edge");
  if (y.min < 0 && y.max > 0) {
    const zero = height * (-y.min) / (y.max - y.min);
    addLine(entry, [new THREE.Vector3(0, zero, 0), new THREE.Vector3(width, zero, 0)], false, "edge");
  }
  const curve=studioPlotPoints(plot).map(point=>new THREE.Vector3(...point));
  const trace=addLine(entry,curve);
  trace.userData.trace=plot.diagram;
  const phase={value:0};
  trace.material.userData.phase=phase;
  trace.material.customProgramCacheKey=()=>"axiom-plot-trace";
  trace.material.onBeforeCompile=shader=>{
    shader.uniforms.phase=phase;
    shader.uniforms.plotWidth={value:width};
    shader.vertexShader="varying float axisPosition;\nuniform float plotWidth;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\naxisPosition=position.x/plotWidth;");
    shader.fragmentShader="varying float axisPosition;\nuniform float phase;\n"+shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      "float light=exp(-90.*pow(abs(axisPosition+.4-1.8*fract(phase*.17)),2.));\n"+
      "outgoingLight+=vec3(.48,.64,.67)*light;\n#include <opaque_fragment>");
  };
  if(plot.diagram){
    // Split at zero crossings so signed areas never fold across the baseline.
    const zero=THREE.MathUtils.clamp(-y.min/(y.max-y.min),0,1)*height;
    const vertices:number[]=[];
    const strip=(a:THREE.Vector3,b:THREE.Vector3)=>{
      vertices.push(a.x,zero,0,a.x,a.y,0,b.x,b.y,0,a.x,zero,0,b.x,b.y,0,b.x,zero,0);
    };
    for(let i=1;i<curve.length;i++){
      const a=curve[i-1],b=curve[i];
      if(a.x===b.x)continue;
      if((a.y-zero)*(b.y-zero)<0){
        const mid=a.clone().lerp(b,(zero-a.y)/(b.y-a.y));
        strip(a,mid);
        strip(mid,b);
      }else strip(a,b);
    }
    if(vertices.length){
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
      const shades:number[]=[];
      for(let i=1;i<vertices.length;i+=3){
        const strength=.16+.84*Math.sqrt(Math.abs(vertices[i]-zero)/height);
        shades.push(strength,strength,strength);
      }
      geometry.setAttribute("color",new THREE.Float32BufferAttribute(shades,3));
      const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,vertexColors:true,transparent:true,depthWrite:false});
      const fill=new THREE.Mesh(geometry,material);
      fill.userData.decoration=true;
      entry.surfaces.push({material,role:"fill"});
      entry.group.add(fill);
    }
    const values=plot.points.map(p=>p[1]);
    const low=Math.min(...values),high=Math.max(...values);
    const extreme=Math.abs(low)>Math.abs(high)?low:high;
    const index=values.indexOf(extreme);
    const label=y.label+"  ·  "+axisNumber.format(low)+" to "+axisNumber.format(high)+" "+y.unit;
    addDrawingLabel(entry,object,label,[width*.21,height,0]);
    addDrawingLabel(entry,object,x.label+"  "+axisNumber.format(x.min)+" – "+axisNumber.format(x.max)+" "+x.unit,[width*.84,height,0]);
    const mark=new THREE.Mesh(new THREE.OctahedronGeometry(Math.min(.05,height*.018)),new THREE.MeshBasicMaterial());
    mark.position.copy(curve[index]);
    entry.surfaces.push({material:mark.material,role:"line"});
    entry.group.add(mark);
    return;
  }
  const describe = (axis: typeof x) => {
    const units = axis.unit ? ` (${axis.unit})` : "";
    return `${axis.label}${units} · ${axisNumber.format(axis.min)} to ${axisNumber.format(axis.max)}`;
  };
  addDrawingLabel(entry, object, describe(y), [width * .2, height, 0]);
  addDrawingLabel(entry, object, describe(x), [width / 2, -height * .27, 0]);
}

function addVectorField(entry: SceneEntry, object: StudioObject, field: Extract<StudioGeometry, { kind: "vectorField" }>) {
  const points: THREE.Vector3[] = [];
  let maxY = -Infinity;
  let minY = Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  const arrows = studioVectorArrows(field);
  if(field.pulseHz){
    const hz=field.pulseHz;
    const moving=arrows.filter(a=>Math.hypot(...a.vector)>epsilon);
    if(moving.length){
      const geometry=new THREE.BufferGeometry();
      const positions=new THREE.BufferAttribute(new Float32Array(moving.length*3),3);
      geometry.setAttribute("position",positions);
      const material=new THREE.PointsMaterial({size:6,sizeAttenuation:false});
      const points=new THREE.Points(geometry,material);
      points.userData.decoration=true;
      entry.surfaces.push({material,role:"pulse"});
      entry.group.add(points);
      entry.advance=seconds=>{
        moving.forEach(({position,vector},i)=>{
          const t=(seconds*hz+i*.381966+.3)%1;
          positions.setXYZ(i,position[0]+t*vector[0],position[1]+t*vector[1],position[2]+t*vector[2]);
        });
        positions.needsUpdate=true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      };
      entry.advance(0);
    }
  }
  for (const sample of arrows) {
    const origin = new THREE.Vector3(...sample.position);
    const displacement = new THREE.Vector3(...sample.vector);
    const tip = origin.clone().add(displacement);
    const length = displacement.length();
    minX = Math.min(minX, origin.x, tip.x);
    maxX = Math.max(maxX, origin.x, tip.x);
    maxY = Math.max(maxY, origin.y, tip.y);
    minY = Math.min(minY,origin.y,tip.y);
    minZ = Math.min(minZ, origin.z, tip.z);
    if (length === 0) {
      points.push(origin.clone().add(new THREE.Vector3(-.018, 0, 0)), origin.clone().add(new THREE.Vector3(.018, 0, 0)),
        origin.clone().add(new THREE.Vector3(0, -.018, 0)), origin.clone().add(new THREE.Vector3(0, .018, 0)));
      continue;
    }
    const tangent = displacement.normalize();
    const reference = Math.abs(tangent.z) < .9 ? new THREE.Vector3(0, 0, 1) : up;
    const head = Math.min(length * .24, field.pulseHz?.15:.28);
    const side = tangent.clone().cross(reference).normalize().multiplyScalar(head * .34);
    const base = tip.clone().addScaledVector(tangent, -head);
    const notch=tip.clone().addScaledVector(tangent,-head*.66);
    const left=base.clone().add(side),right=base.sub(side);
    points.push(origin,notch, left,tip,tip,right, right,notch,notch,left);
  }
  addLine(entry, points, true);
  addDrawingLabel(entry, object, `${axisNumber.format(field.scale)} m per ${field.unit || "unit"}`,
    [(minX + maxX) / 2, field.labelBelow?minY-.22:maxY+.14, minZ]);
}

function createEntry(object: StudioObject, geometryKey: string, dimension: ResolvedDimension | null): SceneEntry {
  const entry: SceneEntry = {
    arrow: object.geometry.kind === "arrow",
    finish: ["note","dimension"].includes(object.geometry.kind) ? "signal" : object.finish ?? "satin",
    group: new THREE.Group(), geometryKey, surfaces: [], labels: [],
  };
  entry.group.matrixAutoUpdate = false;
  entry.group.userData.id = object.id;
  const geometry = object.geometry;
  if (isCuttable(geometry)) {
    const { shell, section, values } = solidTriangles(geometry, object.cut);
    if (geometry.kind === "generated" && geometry.recipe.type === "particles") {
      const cloud = new THREE.BufferGeometry();
      cloud.setAttribute("position",new THREE.Float32BufferAttribute(shell,3));
      const material = new THREE.PointsMaterial({size:geometry.recipe.size,sizeAttenuation:true});
      entry.surfaces.push({material,role:"body"});
      entry.group.add(new THREE.Points(cloud,material));
      const drift = geometry.recipe.drift;
      if (drift && drift.speed !== 0 && !object.cut) {
        const axis = {x:0,y:1,z:2}[drift.axis];
        const positions = cloud.getAttribute("position");
        entry.advance = seconds => {
          for(let i=0;i<positions.count;i++) {
            positions.setComponent(i,axis,particlePosition(shell[3*i+axis],seconds,drift.from,drift.to,drift.speed));
          }
          positions.needsUpdate = true;
          cloud.computeBoundingBox();
          cloud.computeBoundingSphere();
        };
      }
    } else if(shell.length && values && geometry.kind==="generated" && geometry.field){
      const mesh=fieldMesh(meshGeometry(shell),values,geometry.field);
      entry.group.add(mesh);
      entry.surfaces.push({material:mesh.material,role:"field"});
      addEdges(entry,mesh);
    } else if (shell.length) addEdges(entry, addMesh(entry, meshGeometry(shell), "body"));
    if (section.length) addEdges(entry, addMesh(entry, meshGeometry(section), entry.finish === "water" ? "body" : "cap"));
  } else if (geometry.kind === "arrow") addArrow(entry, geometry.vector);
  else if (geometry.kind === "polyline") {
    addLine(entry, geometry.points.map((point) => new THREE.Vector3(...point)));
  } else if (geometry.kind === "curve") {
    addLine(entry, studioCurvePoints(geometry).map(point => new THREE.Vector3(...point)));
  } else if (geometry.kind === "plot") {
    addPlot(entry, object, geometry);
  } else if (geometry.kind === "vectorField") {
    addVectorField(entry, object, geometry);
  } else if (geometry.kind === "note") {
    addMesh(entry, new THREE.SphereGeometry(.066, 16, 10), "body");
    entry.labels.push({ element: makeLabel(object, geometry.text), point: new THREE.Vector3() });
  } else if (dimension) addDimension(entry, object, dimension);
  return entry;
}

function disposeEntry(entry: SceneEntry, retired?: Surface[]): void {
  entry.group.removeFromParent();
  entry.group.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points) child.geometry.dispose();
  });
  for (const { material } of entry.surfaces) {
    if (retired) retired.push(material);
    else material.dispose();
  }
  for (const { element } of entry.labels) element.remove();
}

function updateEntry(entry: SceneEntry, object: StudioObject, graph: ReturnType<typeof createStudioGraph>, selected: boolean, palette:ReturnType<typeof scenePalette>): void {
  const {theme,cutTone,selectedTone,paper}=palette;
  const { geometry } = object;
  if (geometry.kind === "dimension") {
    entry.group.matrix.identity();
  } else if (geometry.kind === "note" && geometry.anchor) {
    entry.group.matrix.makeTranslation(...graph.point(geometry.anchor.id, geometry.anchor.point));
  } else {
    entry.group.matrix.copy(graph.matrix(object.id));
  }
  entry.group.matrixWorldNeedsUpdate = true;
  const opacity = graph.opacity(object.id);
  entry.group.visible = graph.visible(object.id) && opacity > 0;
  const color = lightColor(object.color,entry.finish,theme);
  for (const { material, role } of entry.surfaces) {
    if(role==="field")material.color.set(0xffffff);
    else if(role==="pulse")material.color.copy(paper);
    else material.color.copy(color);
    if (role === "cap") material.color.lerp(cutTone, .72);
    if (role === "edge") material.color.lerp(selected ? selectedTone : paper, selected ? .84 : .23);
    if (role === "line") material.color.lerp(selected ? selectedTone : paper,selected ? .67 : .16);
    material.opacity = opacity * (role === "fill" ? .28 : role === "grid" ? .24 : role === "edge" ? selected ? 1 : .9 : 1);
    material.transparent = material.opacity < 1 || role === "edge";
    material.depthWrite = role !== "edge" && material.opacity >= 1;
    // Keep the original hit area for picking. A fixed-size DOM pin marks
    // the anchor without covering nearby geometry at high magnification.
    if (geometry.kind === "note") {
      material.depthWrite = false;
      material.colorWrite = false;
      material.opacity = 0;
    }
    if (role === "body" && selected) material.color.lerp(selectedTone,.62);
  }
  for (const { element } of entry.labels) {
    element.style.setProperty("--annotation-color", "#"+color.getHexString());
    element.style.opacity = String(opacity);
    element.dataset.selected = String(selected);
  }
}

export class StudioWorld {
  private readonly renderer: THREE.WebGLRenderer | undefined;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, .01, 4200);
  private readonly fog = new THREE.FogExp2(0x0b131b, .018);
  private readonly grid = new THREE.GridHelper(120, 120, "#355c62", "#243c4b");
  private readonly contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms:{clock:{value:0},dial:{value:new THREE.Vector3(.12,.82,.85)}},
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `varying vec2 uvPos; void main(){ uvPos = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        varying vec2 uvPos;
        uniform float clock;
        uniform vec3 dial;
        void main(){
          float r = length(uvPos);
          if (r > 1.) discard;
          float shadow = exp(-r*r*5.)*.36;
          float aa=max(.002,fwidth(r));
          float angle=atan(uvPos.y,uvPos.x);
          float sweep=pow(max(0.,cos(angle-clock*.42)),12.);
          float arc=1.-smoothstep(.0,aa*1.25,abs(r-.68));
          float marks=1.-smoothstep(0.,max(.02,aa*7.),abs(sin(angle*24.)));
          float ticks=marks*smoothstep(.68,.69,r)*(1.-smoothstep(.711,.72,r));
          float ring=(arc*.19+ticks*.23+exp(-abs(r-.68)*36.)*.035)*(.65+1.6*sweep);
          vec3 col=mix(vec3(.006,.018,.04),dial,ring/max(.001,shadow+ring));
          gl_FragColor=vec4(col,shadow+ring);
        }`,
    }),
  );
  private readonly shadowLight = new THREE.DirectionalLight(0xffffff, 1);
  private readonly shadowCatcher = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShadowMaterial({ opacity: .34, transparent: true, depthWrite: false }),
  );
  private readonly radiance = new Radiance();
  private readonly motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly ray = new THREE.Raycaster();
  private readonly projection = new THREE.Vector3();
  private readonly bounds = new THREE.Box3();
  // Keep GPU programs alive across a frame that replaces animated cut meshes.
  private readonly retired: Surface[] = [];
  private readonly entries = new Map<string, SceneEntry>();
  private readonly lookAt = new THREE.Vector3();
  private readonly goalTarget = new THREE.Vector3();
  private readonly goalEye = new THREE.Vector3();
  private readonly eyeOffset = new THREE.Vector3();
  private readonly goalOffset = new THREE.Vector3();
  private readonly cameraRotation = new THREE.Quaternion();
  private readonly cameraStep = new THREE.Quaternion();
  private readonly observer?: ResizeObserver;
  private cameraKey = "";
  private checkKey = "";
  private pinReport?: NonNullable<StudioViewport["inspection"]>["pins"];
  private plan?: ReturnType<typeof planView>;
  private manual = false;
  private checkEnabled = false;
  private width = 0;
  private height = 0;
  private frame = 0;
  private lastFrame = 0;
  private wheelTimer = 0;
  private pointer: { id: number; startX: number; startY: number; x: number; y: number; dragged: boolean } | null = null;
  private pendingSample: { scene: StudioScene; selectedId: string | null } | null = null;
  private appliedScene?: StudioScene;
  private drawnScene?: StudioScene;
  private drawnCamera?: StudioCamera;
  private phase = 0;
  private driftOnly = false;
  private immediate = false;
  private interactive = true;
  private disposed = false;
  private fields?:FieldView;
  private probe?:PlotProbe;
  private detail?:Detail;
  private equations?:Equations;
  private hoveredTarget:string|null=null;
  private onCueRequest?:(cueId:string)=>void;
  private selection:string|null=null;

  setCueHandler(handler?:(cueId:string)=>void){
    this.onCueRequest=handler;
  }

  private palette=scenePalette(AXIOM_THEMES.cyan);
  private readonly gridColors=this.grid.geometry.getAttribute("color").array.slice();

  setGraphics(quality: "performance" | "balanced" | "high", shadows: boolean, theme=AXIOM_THEMES.cyan) {
    if(theme!==this.palette.theme){
      this.palette=scenePalette(theme);
      this.contact.material.uniforms.dial.value.set(...theme.globeBright);
      this.fog.color.set(theme.bgMid);
      const lines=this.grid.geometry.getAttribute("color");
      const gridTone=new THREE.Color(theme.teal).multiplyScalar(.10);
      for(let i=0;i<lines.count;i++)lines.setXYZ(i,gridTone.r,gridTone.g,gridTone.b);
      if(theme.id==="cyan")lines.array.set(this.gridColors);
      lines.needsUpdate=true;
      this.priorColors.clear();
      if(this.appliedScene)this.applyScene(this.appliedScene,this.selection);
    }
    if (!this.renderer) return;
    const cap = quality === "performance" ? 1.0 : quality === "high" ? 2.0 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, cap));
    this.renderer.shadowMap.enabled = shadows;
    this.shadowLight.castShadow = shadows;
    this.shadowCatcher.visible = shadows && this.shadowCatcher.visible;
    this.renderer.shadowMap.needsUpdate = true;
    this.invalidate();
  }

  stepEquation(delta:number){
    return this.equations?.step(delta)??false;
  }

  private cueFrame=0;
  private cueOrigin?:StudioScene;
  private focusStart=0;
  private priorColors=new Map<string,THREE.Color[]>();

  transitionCue(scene:StudioScene,id:string,selectedId:string|null){
    const target=scene.timeline?.find(c=>c.id===id);
    const from=this.drawnScene;
    if(!target || !from || this.disposed)return false;
    this.cueOrigin=scene;
    const duration=Math.min(1100,Math.max(650,target.durationMs));
    const clip:StudioScene={...scene,timeline:[
      {id:"origin",label:"Current",durationMs:100,state:{objects:from.objects,camera:this.drawnCamera??from.camera,isolatedId:from.isolatedId}},
      {id:"destination",label:target.label,durationMs:duration,state:{objects:target.state.objects,camera:target.state.camera,isolatedId:target.state.isolatedId}}
    ]};
    const start=performance.now();
    const tick=(now:number)=>{
      const elapsed=now-start;
      if(this.motion.matches || elapsed>=duration){
        this.render({...scene,objects:target.state.objects,camera:target.state.camera,isolatedId:target.state.isolatedId},selectedId);
        return;
      }
      const sampled=sampleStudioTimeline(clip,elapsed);
      this.render({...scene,objects:sampled.objects,camera:sampled.camera,isolatedId:sampled.isolatedId},
        selectedId,{immediate:true,interactive:false,inspect:false,timeMs:now});
      this.cueFrame=requestAnimationFrame(tick);
    };
    tick(start);
    return true;
  }

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly labels: HTMLElement,
    private readonly hooks: Hooks,
    private readonly presentation: "studio" | "learner" = "studio",
  ) {
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      queueMicrotask(hooks.unavailable);
      return;
    }
    if(presentation==="learner" && canvas.parentElement){
      this.equations=new Equations(canvas.parentElement,(cueId)=>{
        if(!this.appliedScene || this.disposed)return;
        if(!this.motion.matches){
          this.focusStart=performance.now();
          this.priorColors.clear();
          for(const [id,entry] of this.entries)this.priorColors.set(id,entry.surfaces.map(s=>s.material.color.clone()));
        }
        if(cueId && this.onCueRequest && this.appliedScene.timeline?.some(cue=>cue.id===cueId)){
          this.onCueRequest(cueId);
          return;
        }
        if(this.cueOrigin){
          const original=this.cueOrigin;
          this.cueOrigin=undefined;
          this.render(original,this.selection);
          return;
        }
        this.applyScene(this.appliedScene,this.selection);
        this.invalidate();
      },(targetId)=>{
        if(this.hoveredTarget===targetId || !this.appliedScene || this.disposed)return;
        this.hoveredTarget=targetId;
        this.applyScene(this.appliedScene,this.selection);
        this.invalidate();
      },color=>"#"+lightColor(color,"satin",this.palette.theme).getHexString());
    }
    this.fields=new FieldView(labels);
    canvas.addEventListener("pointerleave",this.fields.clear);
    this.probe=new PlotProbe(labels);
    canvas.addEventListener("pointerleave",this.probe.clear);
    this.renderer.setClearColor(0, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.shadowLight.castShadow = true;
    this.shadowLight.shadow.mapSize.set(1024, 1024);
    this.shadowLight.shadow.bias = -0.0004;
    this.shadowLight.shadow.normalBias = 0.025;
    this.shadowLight.position.set(-8, 16, 10);
    this.scene.add(this.shadowLight);
    this.scene.add(this.shadowLight.target);
    this.shadowCatcher.rotation.x = -Math.PI / 2;
    this.shadowCatcher.receiveShadow = true;
    this.shadowCatcher.renderOrder = -1;
    this.shadowCatcher.visible = false;
    this.shadowCatcher.userData.decoration = true;
    this.scene.add(this.shadowCatcher);
    this.scene.fog = this.fog;
    this.grid.material.transparent = true;
    this.grid.material.opacity = presentation === "learner" ? .14 : .30;
    this.grid.material.depthWrite = false;
    this.grid.position.y = -.004;
    this.scene.add(this.grid);
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.renderOrder = -2;
    this.contact.visible = false;
    this.contact.userData.decoration = true;
    this.scene.add(this.contact);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(canvas);
    canvas.addEventListener("pointerdown", this.pointerDown);
    canvas.addEventListener("pointermove", this.pointerMove);
    canvas.addEventListener("pointerup", this.pointerUp);
    canvas.addEventListener("pointercancel", this.pointerCancel);
    canvas.addEventListener("lostpointercapture", this.pointerCancel);
    canvas.addEventListener("wheel", this.wheel, { passive: false });
    canvas.addEventListener("webglcontextlost", this.contextLost);
    this.motion.addEventListener("change", this.invalidate);
    this.resize();
  }

  render(scene: StudioScene, selectedId: string | null, { immediate = false, interactive = true, timeMs = 0, inspect = interactive, holdCamera=false }: RenderOptions = {}): void {
    cancelAnimationFrame(this.cueFrame);
    this.cueFrame=0;
    if(scene.revision!==this.appliedScene?.revision){
      this.priorColors.clear();
      this.cueOrigin=undefined;
    }
    if (!this.renderer || this.disposed) return;
    const locking = this.interactive && !interactive;
    this.interactive = interactive;
    this.immediate = immediate;
    this.phase = this.motion.matches ? 0 : timeMs*.001;
    if (locking) this.cancelGestures();

    if(holdCamera && this.cameraKey){
      this.beginOrbit();
      this.pendingSample=null;
      this.applyScene(scene,selectedId);
      this.invalidate();
      return;
    }
    // Several slider previews share the next revision but have different extents.
    if(scene.explore && scene!==this.appliedScene)this.checkKey="";
    this.checkEnabled = inspect && !!scene.inspection;
    const key = JSON.stringify([scene.camera, this.checkEnabled ? scene.revision : null]);
    if (!this.checkEnabled || key !== this.cameraKey) {
      this.checkKey = "";
      this.manual = false;
      this.plan = undefined;
      if (this.camera.zoom!==1) {
        this.camera.zoom=1;
        this.camera.updateProjectionMatrix();
      }
    }
    if ((immediate && !this.plan) || locking || key !== this.cameraKey) {
      this.goalEye.set(...scene.camera.eye);
      this.goalTarget.set(...scene.camera.target);
      if (immediate || !this.cameraKey) {
        this.camera.position.copy(this.goalEye);
        this.lookAt.copy(this.goalTarget);
        this.lastFrame = 0;
      }
      this.cameraKey = key;
    }

    // Scrubbing can submit several samples before the viewport can draw.
    // Keep the latest sample so intermediate meshes never reach the GPU.
    this.pendingSample = immediate ? { scene, selectedId } : null;
    if (!immediate) this.applyScene(scene, selectedId);
    this.invalidate();
  }

  private applyScene(scene: StudioScene, selectedId: string | null): void {
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
    this.appliedScene = scene;
    this.selection=selectedId;
    const hadMath=!!this.equations?.active;
    this.equations?.update(scene.model,scene);
    const hadDetail=!!this.detail;
    if(scene.detail && this.equations && this.canvas.parentElement){
      this.detail??=new Detail(this.canvas.parentElement,this.invalidate);
      this.detail.update(scene);
    }else{
      this.detail?.dispose();
      this.detail=undefined;
    }
    if(hadMath!==!!this.equations?.active || hadDetail!==!!this.detail)this.resize();
    const focus=this.hoveredTarget?[this.hoveredTarget]:this.equations?.active?.targets;
    const graph = createStudioGraph(scene);
    const ids = new Set(scene.objects.map((object) => object.id));
    const selectedGroup = selectedId && scene.objects.some((object) => object.id === selectedId && object.geometry.kind === "group")
      ? selectedId
      : null;
    for (const [id, entry] of this.entries) {
      if (!ids.has(id)) {
        disposeEntry(entry);
        this.entries.delete(id);
      }
    }
    let floor = 0;
    let hasVisibleSolid = false;
    let hasVisiblePlot = false;
    let solidBox: THREE.Box3 | undefined;
    for (const object of scene.objects) {
      const dimension = object.geometry.kind === "dimension" ? resolveDimension(scene, object.geometry, graph) : null;
      const geometryKey = JSON.stringify([object.geometry, object.cut, dimension, object.finish]);
      let entry = this.entries.get(object.id);
      if (!entry || entry.geometryKey !== geometryKey) {
        if (entry) disposeEntry(entry, this.retired);
        entry = createEntry(object, geometryKey, dimension);
        this.entries.set(object.id, entry);
        this.scene.add(entry.group);
        for (const { element } of entry.labels) this.labels.appendChild(element);
      }
      const selected = object.id === selectedId || selectedGroup !== null && graph.inBranch(object.id, selectedGroup);
      const lit=focus?.some(id=>graph.inBranch(object.id,id));
      updateEntry(entry, lit?{...object,color:"#ffb65a"}:object, graph, selected,this.palette);
      for(const {material} of entry.surfaces)delete material.userData.focusBlend;
      if(lit)for(const {material,role} of entry.surfaces){
        if(role==="body" || role==="line" || role==="edge")material.color.lerp(this.palette.cutTone,.65);
      }
      const prior=this.priorColors.get(object.id);
      if(prior)entry.surfaces.forEach(({material},i)=>{
        if(prior[i])material.userData.focusBlend={from:prior[i],to:material.color.clone()};
      });
      if (!entry.group.visible) continue;
      if (object.geometry.kind === "plot") hasVisiblePlot = true;
      if (!isCuttable(object.geometry)) continue;
      hasVisibleSolid = true;
      const box = this.bounds.setFromObject(entry.group);
      floor = Math.min(floor, box.min.y);
      if (solidBox) solidBox.union(box);
      else solidBox = box.clone();
    }
    this.fields?.update(scene,this.entries);
    this.probe?.update(scene,this.entries);
    this.grid.visible = this.presentation === "studio" && (hasVisibleSolid || !hasVisiblePlot);
    this.grid.position.y = floor - .015;
    this.contact.visible = this.presentation === "learner" && hasVisibleSolid && Boolean(solidBox);
    this.shadowCatcher.visible = hasVisibleSolid && Boolean(solidBox);
    if (solidBox && hasVisibleSolid) {
      const center = solidBox.getCenter(new THREE.Vector3());
      const size = solidBox.getSize(new THREE.Vector3());
      const span = Math.max(1.8, Math.hypot(size.x, size.z) * 1.95);
      const radius = Math.max(2, Math.hypot(size.x, size.y, size.z) * 0.9);
      this.contact.position.set(center.x, floor - .014, center.z);
      this.contact.scale.set(span, span, 1);
      this.shadowCatcher.position.set(center.x, floor - .012, center.z);
      this.shadowCatcher.scale.set(span * 1.35, span * 1.35, 1);
      this.shadowLight.position.set(center.x - radius * 1.2, center.y + radius * 2.2, center.z + radius * 1.4);
      this.shadowLight.target.position.copy(center);
      this.shadowLight.target.updateMatrixWorld();
      const cam = this.shadowLight.shadow.camera;
      cam.left = -radius * 1.5; cam.right = radius * 1.5;
      cam.top = radius * 1.5; cam.bottom = -radius * 1.5;
      cam.near = 0.2; cam.far = radius * 7;
      cam.updateProjectionMatrix();
    }
  }

  cameraPose(): StudioCamera {
    return { eye: this.goalEye.toArray(), target: this.goalTarget.toArray() };
  }

  drawnRevision() {
    return this.drawnScene === this.appliedScene ? this.drawnScene?.revision : undefined;
  }

  sampleParticles(count: number) {
    if (this.drawnRevision() === undefined) return;
    return sampleModel(Array.from(this.entries.values(), entry => entry.group), this.camera, this.canvas, count);
  }

  private inspectionGroups() {
    return new Map([...this.entries].map(([id,entry])=>[id,entry.group]));
  }

  private inspectFrame() {
    const scene = this.appliedScene;
    if (!scene?.inspection || !this.checkEnabled || this.manual || this.width<2 || this.height<2) return;
    const key = JSON.stringify([scene.revision,this.width,this.height]);
    if (this.checkKey===key) return;
    this.checkKey = key;
    this.plan = planView(scene.camera,this.camera,this.inspectionGroups(),scene.inspection,this.width,this.height);
    this.camera.zoom=this.plan.zoom;
    this.camera.updateProjectionMatrix();
    this.goalEye.fromArray(this.plan.pose.eye);
    this.goalTarget.fromArray(this.plan.pose.target);
    if (this.plan.action!=="unchanged" || this.immediate) {
      this.camera.position.copy(this.goalEye);
      this.lookAt.copy(this.goalTarget);
    }
  }

  private paths=new WeakMap<StudioScene,Map<string,Sample[]>>();
  handleProjection(base:StudioScene,control:StudioControl){
    const scene=this.drawnScene;
    if(!scene || !control.handle || !this.renderer)return;
    let paths=this.paths.get(base);
    if(!paths)this.paths.set(base,paths=new Map());
    let samples=paths.get(control.name);
    if(!samples){
      try{samples=handlePath(base,control)}
      catch{samples=[]}
      paths.set(control.name,samples);
    }
    const project=(point:Sample["point"])=>{
      const p=new THREE.Vector3(...point).project(this.camera);
      return {x:(p.x+1)*this.width/2,y:(1-p.y)*this.height/2,z:p.z};
    };
    const path=samples.map(({point,value})=>({...project(point),value}));
    if(!path.length || path.some(p=>!(Math.abs(p.z)<=1)) ||
      !path.some(p=>Math.hypot(p.x-path[0].x,p.y-path[0].y)>5))return;
    const {x,y,z}=project(handlePoint(scene,control.handle));
    if(!(Math.abs(z)<=1 && x>=9 && x<=this.width-9 && y>=9 && y<=this.height-9))return;
    const top=this.canvas.offsetTop;
    return {x,y:y+top,path:path.map(p=>({...p,y:p.y+top}))};
  }

  observe(): StudioViewport | undefined {
    const scene = this.drawnScene;
    if (!scene || this.drawnRevision() === undefined || !this.drawnCamera || !this.width || !this.height || this.disposed) return;
    const projection = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(projection);
    const graph = createStudioGraph(scene);
    const rendered = [...this.entries.values()].filter(entry => entry.group.visible).map(entry => entry.group);
    const ray = new THREE.Raycaster();
    ray.params.Points = { threshold: .025 };
    ray.params.Line = { threshold: .015 };
    const point = new THREE.Vector3();
    const pointer = new THREE.Vector2();
    const box = new THREE.Box3();
    const objects: StudioViewport["objects"] = [];
    let samples = 48;
    for (const object of scene.objects) {
      if (object.geometry.kind === "group") continue;
      const entry = this.entries.get(object.id);
      let state: StudioViewport["objects"][number]["state"] = "hidden";
      let bounds:StudioViewport["objects"][number]["bounds"];
      let framing: StudioViewport["objects"][number]["framing"];
      if (entry?.group.visible) {
        // Match the inspector's vertex bounds on rotated arrows. A transformed
        // cone's local bounding box extends past its tip and can report false clipping.
        box.setFromObject(entry.group,entry.arrow);
        if(!box.isEmpty())bounds=[box.min.toArray(),box.max.toArray()];
        // The projection of an AABB is conservative. Skip boxes crossing the
        // camera plane, where dividing by the perspective coordinate is unsafe.
        if (!box.isEmpty() && frustum.intersectsBox(box)
            && box.clone().applyMatrix4(this.camera.matrixWorldInverse).max.z < 0) {
          const {min,max} = box.clone().applyMatrix4(projection);
          const span = (a: number,b: number,pixels: number) =>
            Math.round(Math.max(0,Math.min(1,b)-Math.max(-1,a)) * pixels / 2);
          framing = {
            widthPx: span(min.x,max.x,this.width), heightPx: span(min.y,max.y,this.height),
            clipped: Math.min(min.x,min.y,min.z) < -1 || Math.max(max.x,max.y,max.z) > 1,
          };
        }
        state = entry.labels.some(({ element }) => !element.hidden && element.style.opacity !== "0") ? "visible"
          : box.isEmpty() || !frustum.intersectsBox(box) ? "outside" : "in-frame";
        if (state === "in-frame" && samples > 0) {
          box.getCenter(point).project(this.camera);
          if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1) {
            samples--;
            ray.setFromCamera(pointer.set(point.x, point.y), this.camera);
            for (const hit of ray.intersectObjects(rendered, true)) {
              if (hit.object.userData.decoration || !hit.object.visible) continue;
              let node: THREE.Object3D | null = hit.object;
              while (node && !node.userData.id) node = node.parent;
              if (node?.userData.id === object.id) {
                state = "visible";
                break;
              }
              if (hit.object instanceof THREE.Mesh && !Array.isArray(hit.object.material)
                && hit.object.material.opacity >= 1) break;
            }
          }
        }
      }
      objects.push({ id: object.id, state, ...(bounds && {bounds}), ...(framing && {framing}) });
    }
    for (const object of scene.objects) {
      if (object.geometry.kind !== "group") continue;
      const members = objects.filter(item => graph.inBranch(item.id, object.id)).map(item => item.state);
      const state = (["visible", "in-frame", "outside"] as const).find(candidate => members.includes(candidate)) ?? "hidden";
      objects.push({ id: object.id, state });
    }
    const warnings:NonNullable<StudioViewport["warnings"]> = [];
    for (const item of objects) {
      const entry = this.entries.get(item.id);
      if (!entry) continue;
      if (item.state==="outside") warnings.push({id:item.id,issue:"outside"});
      else if (item.framing?.clipped) warnings.push({id:item.id,issue:"clipped"});
      else if (item.framing && !entry.labels.length &&
        Math.max(item.framing.widthPx,item.framing.heightPx)<framingRisk(this.width,this.height))
        warnings.push({id:item.id,issue:"small"});
    }
    const labels = [...this.entries].flatMap(([id,entry])=>entry.labels
      .filter(l=>!l.element.hidden).map(l=>({id,rect:l.element.getBoundingClientRect()})));
    const viewport = this.canvas.getBoundingClientRect();
    for (const {id,rect} of labels) {
      if(rect.left<viewport.left-1 || rect.top<viewport.top-1 || rect.right>viewport.right+1 || rect.bottom>viewport.bottom+1)
        warnings.push({id,issue:"label-clipped"});
      const other = labels.find(l=>l.rect!==rect && l.rect.left<rect.right && l.rect.right>rect.left
        && l.rect.top<rect.bottom && l.rect.bottom>rect.top);
      if (other) warnings.push({id,issue:"label-overlap",blocker:other.id});
    }
    const view:StudioViewport = {width:this.width,height:this.height,camera:this.drawnCamera,objects};
    if(scene.explore && this.equations){
      const handles=explorationControls(scene).flatMap(c=>c.handle && this.handleProjection(scene,c)?
        [{name:c.name,id:c.handle.id}]:[]);
      if(handles.length)view.handles=handles;
      if(handles[0]?.name===scene.explore.name)view.handle=handles[0].id;
    }
    const detail=this.detail?.observe();
    if(detail)view.detail=detail;
    if(this.equations?.current!==undefined)view.step=this.equations.current;
    if(warnings.length) view.warnings=warnings.slice(0,256);
    if(this.plan && scene.inspection && this.checkEnabled) {
      const groups = this.inspectionGroups();
      const {issues,samples} = verifyView(this.camera,groups,scene.inspection,this.width,this.height);
      const raster = this.renderer && visiblePixels(this.renderer,this.camera,groups,scene.inspection.targets,
        issues.filter(i=>i.issue==="partial" && !i.intentional).map(i=>i.id));
      view.inspection = {targets:scene.inspection.targets,action:this.manual?"manual":this.plan.action,
        before:this.plan.before,remaining:issues,samples,...(this.camera.zoom!==1 && {zoom:this.camera.zoom}),
        ...(this.pinReport && {pins:this.pinReport}),
        ...(raster && {raster})};
      for (const sample of samples) {
        const target = objects.find(o=>o.id===sample.id);
        const pixels = raster?.coverage.find(c=>c.id===sample.id)?.pixels;
        if (pixels===0 && !issues.some(i=>i.id===sample.id)) issues.push({id:sample.id,issue:"unconfirmed"});
        if (target && target.state==="in-frame" && (pixels ?? sample.clear)>0) target.state="visible";
        if (target?.state==="visible" && pixels===0) target.state="in-frame";
      }
    }
    return view;
  }

  snapToAxis(direction: readonly [number, number, number]): void {
    if (!this.cameraKey) return;
    const dist = Math.max(0.5, this.goalEye.distanceTo(this.goalTarget));
    const dir = new THREE.Vector3(...direction).normalize();
    this.manual = true;
    this.goalEye.copy(this.goalTarget).addScaledVector(dir, dist);
    this.invalidate();
  }

  takePendingCamera(): StudioCamera | undefined {
    if (!this.wheelTimer) return undefined;
    window.clearTimeout(this.wheelTimer);
    this.wheelTimer = 0;
    return this.cameraPose();
  }

  dispose(releaseContext=false): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.cueFrame);
    this.priorColors.clear();
    cancelAnimationFrame(this.frame);
    this.interactive = false;
    this.cancelGestures();
    this.pendingSample = null;
    this.observer?.disconnect();
    if(this.fields){
      this.canvas.removeEventListener("pointerleave",this.fields.clear);
      this.fields.dispose();
    }
    if(this.probe){
      this.canvas.removeEventListener("pointerleave",this.probe.clear);
      this.probe.dispose();
    }
    this.canvas.removeEventListener("pointerdown", this.pointerDown);
    this.canvas.removeEventListener("pointermove", this.pointerMove);
    this.canvas.removeEventListener("pointerup", this.pointerUp);
    this.canvas.removeEventListener("pointercancel", this.pointerCancel);
    this.canvas.removeEventListener("lostpointercapture", this.pointerCancel);
    this.canvas.removeEventListener("wheel", this.wheel);
    this.canvas.removeEventListener("webglcontextlost", this.contextLost);
    this.motion.removeEventListener("change", this.invalidate);
    for (const entry of this.entries.values()) disposeEntry(entry);
    this.entries.clear();
    for (const material of this.retired.splice(0)) material.dispose();
    this.grid.geometry.dispose();
    this.grid.material.dispose();
    this.contact.geometry.dispose();
    (this.contact.material as THREE.Material).dispose();
    this.shadowCatcher.geometry.dispose();
    (this.shadowCatcher.material as THREE.Material).dispose();
    this.detail?.dispose();
    this.equations?.dispose();
    this.radiance.dispose();
    this.renderer?.dispose();
    if(releaseContext)this.renderer?.forceContextLoss();
  }

  private readonly contextLost = (event: Event): void => {
    event.preventDefault();
    this.dispose();
    this.hooks.unavailable();
  };

  private readonly resize = (): void => {
    this.fields?.clear();
    this.probe?.clear();
    this.width = Math.max(1, this.canvas.clientWidth);
    this.height = Math.max(1, this.canvas.clientHeight);
    this.camera.aspect = this.width / this.height;
    this.camera.fov=this.equations?.active ? 40 : 42;
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(this.width, this.height, false);
    this.invalidate();
  };

  private readonly invalidate = (): void => {
    this.driftOnly = false;
    if (this.renderer && !this.disposed && this.frame === 0) {
      this.frame = requestAnimationFrame(this.draw);
    }
  };

  private lastLight=0;

  // Only presentation uniforms and authored tracer positions advance here.
  // Never re-run camera fitting, lesson steps or visibility reports on a light tick.
  private illuminate(now:number) {
    const live=this.interactive && !this.motion.matches;
    const seconds=this.motion.matches ? 0 : live ? now/1000 : this.phase;
    this.contact.material.uniforms.clock.value=seconds;
    let active=this.contact.visible;
    const transfer=this.motion.matches ? 1 : THREE.MathUtils.smoothstep(now-this.focusStart,0,620);
    if(transfer===1)this.priorColors.clear();
    for(const entry of this.entries.values()){
      if(!entry.group.visible) continue;
      if(entry.advance){
        entry.advance(seconds);
        active=true;
      }
      for(const {material} of entry.surfaces){
        const blend=material.userData.focusBlend;
        if(blend){
          material.color.lerpColors(blend.from,blend.to,transfer);
          if(transfer===1)delete material.userData.focusBlend;
          else active=true;
        }
        const phase=material.userData.phase;
        if(phase && material.colorWrite){
          phase.value=seconds;
          active=true;
        }
      }
    }
    this.lastLight=now;
    return live && active;
  }

  private readonly draw = (now: number): void => {
    this.frame = 0;
    if (!this.cameraKey) return;
    // Moving markers do not change the camera or static label anchors.
    // Reuse the settled view rather than publishing a new report every frame.
    if (this.driftOnly) {
      if(now-this.lastLight>=32 && this.renderer){
        this.illuminate(now);
        this.radiance.draw(this.renderer,this.scene,this.camera);
        this.detail?.draw(this.camera);
      }
      this.frame = requestAnimationFrame(this.draw);
      return;
    }
    if (this.pendingSample) {
      const { scene, selectedId } = this.pendingSample;
      this.pendingSample = null;
      this.applyScene(scene, selectedId);
    }
    this.inspectFrame();
    const snap = this.immediate || this.motion.matches || this.pointer?.dragged;
    if (!snap) {
      const elapsed = this.lastFrame ? Math.min(45, now - this.lastFrame) : 16;
      const ease = 1 - Math.exp(-elapsed / 88);
      this.eyeOffset.copy(this.camera.position).sub(this.lookAt);
      this.goalOffset.copy(this.goalEye).sub(this.goalTarget);
      const radius = THREE.MathUtils.lerp(this.eyeOffset.length(), this.goalOffset.length(), ease);
      this.cameraRotation.setFromUnitVectors(this.eyeOffset.normalize(), this.goalOffset.normalize());
      this.cameraStep.identity().slerp(this.cameraRotation, ease);
      this.lookAt.lerp(this.goalTarget, ease);
      this.camera.position.copy(this.eyeOffset.applyQuaternion(this.cameraStep).multiplyScalar(radius)).add(this.lookAt);
    }
    const moving = !snap && (this.camera.position.distanceToSquared(this.goalEye) > epsilon
      || this.lookAt.distanceToSquared(this.goalTarget) > epsilon);
    if (!moving) {
      this.camera.position.copy(this.goalEye);
      this.lookAt.copy(this.goalTarget);
    }
    this.camera.lookAt(this.lookAt);
    this.camera.updateMatrixWorld();
    this.fog.density = .018 / Math.max(1, this.camera.position.distanceTo(this.lookAt) / 24);
    const drifting=this.illuminate(now);
    if (this.renderer) this.radiance.draw(this.renderer, this.scene, this.camera);
    for (const material of this.retired.splice(0)) material.dispose();
    this.detail?.draw(this.camera);
    this.drawLabels(!moving);
    this.drawnScene = this.appliedScene;
    this.drawnCamera = { eye: this.camera.position.toArray(), target: this.lookAt.toArray() };
    this.hooks.onDraw?.(this.drawnCamera);
    this.lastFrame = moving ? now : 0;
    if (moving) this.invalidate();
    else if (drifting && !this.frame && !this.disposed) {
      this.driftOnly = true;
      this.frame = requestAnimationFrame(this.draw);
    }
  };

  private drawLabels(settled:boolean): void {
    const scene=this.appliedScene;
    const pins=this.checkEnabled && settled && scene?.inspection?.pins;
    this.pinReport=undefined;
    const replacements=new Map<string,THREE.Vector3>();
    if(pins && scene) {
      const inspect=pinInspector(this.camera,this.inspectionGroups(),this.width,this.height);
      this.pinReport=pins.map(({id,surface})=>{
        const entry=this.entries.get(id);
        const geometry=scene.objects.find(o=>o.id===id)?.geometry;
        if(!entry || geometry?.kind!=="note" || !geometry.anchor)return {id,state:"unavailable"};
        const world=new THREE.Vector3().setFromMatrixPosition(entry.group.matrixWorld);
        const result=inspect(id,geometry.anchor.id,world,surface);
        if(result.point) replacements.set(id,new THREE.Vector3(...result.point));
        return result;
      });
    }
    const projected: Array<{ label: HTMLSpanElement; x: number; y: number }> = [];
    for (const [id,{ group, labels }] of this.entries) {
      for (const { element: label, point } of labels) {
        const replacement=replacements.get(id);
        if(replacement)this.projection.copy(replacement);
        else this.projection.copy(point).applyMatrix4(group.matrixWorld);
        this.projection.project(this.camera);
        const { x, y, z } = this.projection;
        label.hidden = !group.visible || Math.abs(x) > 1 || Math.abs(y) > 1 || z < -1 || z > 1;
        if (!label.hidden) {
          projected.push({ label, x: Math.round((x * .5 + .5) * this.width), y: Math.round((.5 - y * .5) * this.height) });
        }
      }
    }
    const handles=[];
    if(scene?.explore && this.equations)for(const control of explorationControls(scene)){
      if(!control.handle)continue;
      // Playback can include earlier stages without the current handle.
      try{
        const p=this.projection.set(...handlePoint(scene,control.handle)).project(this.camera);
        if(Math.abs(p.z)<=1)handles.push({x:(p.x+1)*this.width/2,y:(1-p.y)*this.height/2});
      }catch{ /* No handle in this sample. */ }
    }
    if(!projected.length)return;
    const ink:Obstacle[]=[];
    const projection=new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);
    for(const object of scene?.objects??[]){
      const group=this.entries.get(object.id)?.group;
      const g=object.geometry;
      if(!group?.visible || g.kind==="group" || g.kind==="note")continue;
      if(g.kind==="arrow"){
        // A single rectangle would also hide the open sides of a diagonal.
        for(let i=0;i<=16;i++){
          const p=this.projection.fromArray(g.vector).multiplyScalar(i/16).applyMatrix4(group.matrixWorld).applyMatrix4(projection);
          if(Math.abs(p.z)>1)continue;
          const r=i>=13?21:11;
          ink.push({x:(1+p.x)*this.width/2-r,y:(1-p.y)*this.height/2-r,w:2*r,h:2*r});
        }
      }else{
        const box=this.bounds.setFromObject(group);
        if(box.isEmpty() || box.clone().applyMatrix4(this.camera.matrixWorldInverse).max.z>=0)continue;
        const {min,max}=box.applyMatrix4(projection);
        ink.push({x:(1+min.x)*this.width/2,y:(1-max.y)*this.height/2,
          w:(max.x-min.x)*this.width/2,h:(max.y-min.y)*this.height/2});
      }
    }
    placeLabels(projected,this.width,this.height,handles,ink);
  }

  private pick(x: number, y: number): void {
    const bounds = this.canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2((x - bounds.left) / this.width * 2 - 1, 1 - (y - bounds.top) / this.height * 2);
    this.ray.params.Line = { threshold: Math.max(.015, this.camera.position.distanceTo(this.lookAt) * .009) };
    this.ray.setFromCamera(pointer, this.camera);
    const visible = [...this.entries.values()].filter(({ group }) => group.visible).map(({ group }) => group);
    const hit = this.ray.intersectObjects(visible, true).find(({ object }) => !object.userData.decoration);
    for (let node = hit?.object; node; node = node.parent ?? undefined) {
      if (typeof node.userData.id === "string") {
        this.hooks.select(node.userData.id);
        return;
      }
    }
    this.hooks.select(null);
  }

  private beginOrbit(): void {
    this.fields?.clear();
    this.probe?.clear();
    this.manual = true;
    window.clearTimeout(this.wheelTimer);
    this.wheelTimer = 0;
    this.goalEye.copy(this.camera.position);
    this.goalTarget.copy(this.lookAt);
  }

  private cancelGestures(): void {
    window.clearTimeout(this.wheelTimer);
    this.wheelTimer = 0;
    const pointer = this.pointer;
    this.pointer = null;
    if (pointer && this.canvas.hasPointerCapture(pointer.id)) this.canvas.releasePointerCapture(pointer.id);
  }

  private aimOrbit(orbit: THREE.Spherical): void {
    const direction = new THREE.Vector3().setFromSphericalCoords(1, orbit.phi, orbit.theta);
    const directionValues = direction.toArray();
    const focus = this.goalTarget.toArray();
    let maxRadius = 1000;
    for (let index = 0; index < 3; index++) {
      const component = directionValues[index];
      if (Math.abs(component) < epsilon) continue;
      const edge = component > 0 ? 1000 - focus[index] : focus[index] + 1000;
      maxRadius = Math.min(maxRadius, edge / Math.abs(component));
    }
    if (maxRadius < .050001) return;
    const radius = THREE.MathUtils.clamp(orbit.radius, .050001, maxRadius);
    this.goalEye.copy(direction.multiplyScalar(radius)).add(this.goalTarget).clampScalar(-1000, 1000);
  }

  private readonly pointerDown = (event: PointerEvent): void => {
    if (!this.interactive || !this.cameraKey || event.button !== 0 || this.pointer) return;
    this.pointer = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, dragged: false };
    this.canvas.setPointerCapture(event.pointerId);
  };

  private readonly pointerMove = (event: PointerEvent): void => {
    if(!this.pointer && this.interactive && this.drawnScene===this.appliedScene){
      this.fields?.move(event,this.canvas,this.camera);
      this.probe?.move(event,this.canvas,this.camera);
    }
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!pointer.dragged) {
      if (Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) < 4) return;
      this.beginOrbit();
      pointer.dragged = true;
    }
    const relative = this.goalEye.clone().sub(this.goalTarget);
    const orbit = new THREE.Spherical().setFromVector3(relative);
    orbit.theta -= (event.clientX - pointer.x) * .007;
    orbit.phi = THREE.MathUtils.clamp(orbit.phi - (event.clientY - pointer.y) * .007, .07, Math.PI - .07);
    this.aimOrbit(orbit);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    this.invalidate();
  };

  private readonly pointerUp = (event: PointerEvent): void => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    this.pointer = null;
    if (pointer.dragged) this.hooks.orbit(this.cameraPose());
    else this.pick(event.clientX, event.clientY);
  };

  private readonly pointerCancel = (event: PointerEvent): void => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    this.pointer = null;
    if (pointer.dragged) this.hooks.orbit(this.cameraPose());
  };

  private readonly wheel = (event: WheelEvent): void => {
    if (!this.interactive || !this.cameraKey || this.pointer) return;
    event.preventDefault();
    if (!this.wheelTimer) this.beginOrbit();
    else window.clearTimeout(this.wheelTimer);
    const delta = event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 120 : 1);
    const orbit = new THREE.Spherical().setFromVector3(this.goalEye.clone().sub(this.goalTarget));
    orbit.radius *= Math.exp(THREE.MathUtils.clamp(delta * .0015, -.5, .5));
    this.aimOrbit(orbit);
    this.invalidate();
    this.wheelTimer = window.setTimeout(() => {
      this.wheelTimer = 0;
      if (this.interactive) this.hooks.orbit(this.cameraPose());
    }, 155);
  };
}

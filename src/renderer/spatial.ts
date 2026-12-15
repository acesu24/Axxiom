import { surface, lightColor } from "./surface";
import type { Flight } from "../shared/learner-coach";
import { makeSwarm } from "./swarm";
import type { Cloud } from "./constellation";
import * as THREE from "three";
import type { SceneView } from "../shared/contracts";
import type { AxiomTheme } from "./themes";

const teal = 0x75f7e0;
const amber = 0xffad74;
const frame = 0x367d85;
const pointsCount = 10500;

type Label = "centroid" | "offset" | "distance";
type Segment = readonly [number, number, number];
interface Annotations {
  centroid: THREE.Vector3;
  offset: THREE.Vector3;
  distance: THREE.Vector3;
}

function randomFrom(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Each ribbon is a twisting sheet of particles. Its edges exchange places
// twice per turn. Keep the center and escaping dust on the globe's lattice.
const orbitCount=3100;
function alayaPositions() {
  const random=randomFrom(741);
  const sites=new Float32Array(pointsCount*3);
  for(let i=0;i<pointsCount;i++){
    if(i<2*orbitCount){
      const a=2*Math.PI*(i%orbitCount)/orbitCount;
      const twist=2*a+(i<orbitCount?0:1.4);
      const strand=(Math.floor(random()*11)-5)/5;
      const width=i%11===0 ? .36 : .132;
      const offset=width*strand;
      const trace=i%5===0;
      const radius=trace ? 1.32 : 1.32+.065*Math.cos(3*a)+offset*Math.cos(twist)+.024*(random()-.5);
      sites.set([radius*Math.cos(a),radius*Math.sin(a),
        trace ? 0 : .085*Math.sin(3*a)+offset*Math.sin(twist)+.018*(random()-.5)],3*i);
    }else{
      const j=i-2*orbitCount;
      const y=1-2*(j+.5)/(pointsCount-2*orbitCount);
      const a=j*2.39996323, radial=Math.sqrt(1-y*y);
      const r=i%11===0 ? .88+random()*.91 : .65+.05*(random()-.5);
      sites.set([r*radial*Math.cos(a),r*y,r*radial*Math.sin(a)],3*i);
    }
  }
  return sites;
}

function particleEntity(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const random = randomFrom(35119);
  const positions = new Float32Array(pointsCount * 3);
  const traits = new Float32Array(pointsCount * 3);
  for (let i = 0; i < pointsCount; i++) {
    const sample = (i + 0.5) / pointsCount;
    const z = 1 - 2 * sample;
    const radial = Math.sqrt(1 - z * z);
    const theta = i * 2.39996323;
    const isDust = i % 11 === 0;
    const radius = isDust ? 1.32 + random() * .8 : 1.18 + (random() - .5) * .095;
    positions.set([Math.cos(theta) * radial * radius, z * radius, Math.sin(theta) * radial * radius], i * 3);
    traits.set([random(), random(), isDust ? 1 : 0], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("traits", new THREE.BufferAttribute(traits, 3));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      ignition:{value:1}, ayala:{value:0}, orbitA:{value:new THREE.Matrix3()}, orbitB:{value:new THREE.Matrix3()},
      time: { value: 0 }, visibility: { value: 1 }, intensity: { value: 0 }, beat:{value:0}, pixelRatio: { value: 1 },
      uDeep: { value: new THREE.Vector3(.13, .57, .95) },
      uBright: { value: new THREE.Vector3(.29, 1.0, .85) },
      uAccent: { value: new THREE.Vector3(1.0, .58, .30) },
    },
    vertexShader: `
      attribute vec3 traits;
      uniform float time;
      uniform float visibility;
      uniform float intensity;
      uniform float ignition;
      uniform float ayala;
      uniform mat3 orbitA;
      uniform mat3 orbitB;
      uniform float beat;
      uniform float pixelRatio;
      uniform vec3 uDeep;
      uniform vec3 uBright;
      uniform vec3 uAccent;
      varying vec3 tint;
      varying float alpha;
      void main() {
        float azimuth = atan(position.z, position.x);
        float band = sin(position.y * 14.0 + azimuth * 5.0 + time * .63);
        float surge = sin(azimuth * 3.0 - position.y * 6.0 - time * .48);
        float flow = .55 + .45 * sin(azimuth * 7.0 + position.y * 9.0 + time * .71);
        vec3 direction = normalize(position);
        bool ribbon=ayala>.5 && gl_VertexID<${2*orbitCount};
        float amplitude=ribbon ? (gl_VertexID%5==0 ? 0. : .32) : (ayala>.5 ? .61 : 1.);
        vec3 pos = position + direction * amplitude * (band * .064 + surge * .043 + intensity * surge * .035);
        if(ribbon)pos=(gl_VertexID<${orbitCount}?orbitA:orbitB)*pos;
        float birth=1., spark=0., strike=0.;
        if(ignition<1.){
          float t=ignition;
          float seed=fract(traits.x*17.+traits.y*31.);
          float after=smoothstep(.8,1.,t);
          strike=smoothstep(.78,.804,t)*(1.-smoothstep(.804,.93,t));
          if(ayala<.5){
            // Axiom: a few scouts, then a vortex from all sides. Late
            // particles travel the same distance in a fraction of the time.
            float start=.68*pow(seed,.235);
            float flight=smoothstep(start,min(.8,start+.34-.21*seed),t);
            birth=smoothstep(start,start+.025,t);
            float loose=1.-flight;
            float curl=loose*(1.5+1.5*traits.y);
            pos.xz=mat2(cos(curl),sin(curl),-sin(curl),cos(curl))*pos.xz;
            pos+=normalize(pos)*loose*(1.25+1.48*traits.x);
            pos*=1.-.26*smoothstep(.57,.793,t)+.26*smoothstep(.793,.841,t)
                 +.105*sin(6.2831853*after)*(1.-after);
            spark=loose*birth;
          }else if(!ribbon){
            // Alaya: lift the inner globe out of a narrow vertical thread.
            float latitude=clamp((position.y+.68)/1.36,0.,1.);
            float start=.016+.22*latitude+.22*sqrt(seed);
            float unfurl=smoothstep(start,start+.26,t);
            birth=smoothstep(start,start+.045,t);
            float rise=1.-unfurl;
            float angle=azimuth+rise*3.6;
            vec2 thread=(.065+.4*seed)*vec2(cos(angle),sin(angle));
            pos.xz=mix(pos.xz,thread,rise);
            pos.y-=(1.1+.96*traits.x)*rise;
            spark=.38*birth*rise;
            pos*=1.+.22*strike;
          }else{
            // Draw the two ribbons from opposite ends, then send a wave
            // down each strand as the last individual stitches land.
            bool first=gl_VertexID<${orbitCount};
            float u=float(gl_VertexID%${orbitCount})/${orbitCount}.0;
            float path=first?u:1.-u;
            float start=.32+.325*sqrt(path)+.047*seed;
            float weave=smoothstep(start,start+.108,t);
            birth=smoothstep(start,start+.019,t);
            vec3 origin=vec3(.24*cos(azimuth),first?.46:-.46,.24*sin(azimuth));
            pos=mix(origin,pos,weave);
            float bend=(first?1.:-1.)*(1.-weave)*1.65;
            pos.xy=mat2(cos(bend),sin(bend),-sin(bend),cos(bend))*pos.xy;
            spark=.54*birth*(1.-weave);
            pos*=1.+.17*sin(6.2831853*(after-path))*(1.-after)*smoothstep(.8,.84,t);
          }
        }
        // Fold a subset of the actual shell inward, keeping their identities
        // for the subsequent particle flight. Two shells breathe out of phase.
        float core=(1.-step(.29,traits.x))*intensity;
        if(ribbon)core=0.;
        float layer=step(.18,traits.x);
        float inner=.245+.16*layer+.115*beat*(1.-2.*layer)+.044*surge;
        pos=mix(pos,direction*inner,core);
        float twist=core*(1.-2.*layer)*mod(time*1.35,6.2831853);
        pos.xz=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*pos.xz;
        vec4 point = modelViewMatrix * vec4(pos, 1.0);
        float nearSide = smoothstep(-.65, .95, normalize(mat3(modelViewMatrix) * pos).z);
        float glint = smoothstep(.91, .997, traits.y);
        float shimmer = .79 + .21 * sin(time * 1.7 + traits.x * 31.0);
        vec3 deep = uDeep;
        vec3 bright = uBright;
        vec3 gold = uAccent;
        tint = mix(deep, bright, nearSide * (.58 + .42 * flow));
        tint = mix(tint, gold, smoothstep(.91, 1., traits.x) * smoothstep(.45, .95, surge));
        float rim = exp(-4.5*abs(normalize(mat3(modelViewMatrix)*pos).z-.19));
        tint += .39*bright*rim;
        float ripple=pow(max(0.,cos(5.*position.y-3.1*time+azimuth*2.)),9.)*intensity;
        tint=mix(tint,mix(gold,bright,layer),core);
        tint+=bright*(.54*ripple+.32*core*beat);
        alpha = mix(.15 + rim*.47 + nearSide * .48 * flow + glint * .30, .16 + glint * .25, traits.z) * visibility * shimmer * 1.65;
        gl_Position = projectionMatrix * point;
        gl_PointSize = max(1.0, (2.60 + traits.x * 1.45 + glint * 3.3) * pixelRatio * 5.8 / -point.z);
        gl_PointSize*=1.+.36*ripple+core*(.45+.7*beat);
        alpha*=(1.+.35*ripple-.46*core)*birth;
        if(ayala>.5){
          // Share the globe's dot size, depth falloff, glints and theme palette.
          float wave=pow(.5+.5*cos(azimuth*2.-time*(gl_VertexID<${orbitCount}?.86:-.74)),6.);
          tint=mix(deep,bright,nearSide*(.58+.42*flow))+.37*bright*rim;
          tint=mix(tint,gold,glint*(.3+.7*wave));
          tint=mix(tint,mix(gold,bright,layer),core);
          tint+=bright*(.38*ripple+.22*beat*core);
          if(ribbon)alpha=(alpha+.085*visibility*birth)*(.8+.50*wave);
          else alpha*=.94;
        }
        if(ignition<1.){
          tint+=bright*strike*.64+gold*spark*.48;
          gl_PointSize*=1.+.75*strike+spark*(.88+glint);
          alpha*=1.+spark*.94+strike*.53;
        }
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying float alpha;
      void main() {
        float r = length(gl_PointCoord - .5);
        float light = (exp(-r*r*18.) + .27*exp(-r*r*5.)) * (1.0 - smoothstep(.28, .5, r));
        gl_FragColor = vec4(tint, light * alpha);
      }`,
  });
  return new THREE.Points(geometry, material);
}

function field() {
  const random = randomFrom(226807);
  const positions: number[] = [];
  for (let i = 0; i < 1350; i++) {
    positions.push((random() - .5) * 45, (random() - .5) * 29, -random() * 34 - 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0x8bc9e2, transparent: true, opacity: .31, size: .031, depthWrite: false,
  }));
}

function orbitTraces(): THREE.Group {
  const group = new THREE.Group();
  for (const [radius, skew, opacity] of [[1.69, .42, .46], [1.93, -.36, .32], [2.14, .22, .23]]) {
    const positions: number[] = [];
    for (let i = 0; i <= 144; i++) {
      const angle = i / 144 * Math.PI * 2;
      positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius * .31, 0);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const trace = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0x79ede8, transparent: true, opacity }));
    trace.rotation.set(-.33, -.13, skew);
    trace.position.z = -.18;
    trace.userData.opacity = opacity;
    const beacon = new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]),
      new THREE.PointsMaterial({ color: skew < 0 ? 0xffca85 : 0xbcfff6, size: .032, transparent: true, depthWrite: false }));
    trace.add(beacon);
    trace.userData.radius = radius;
    group.add(trace);
  }
  return group;
}

function makeSegments(count: number, color: THREE.ColorRepresentation, opacity: number): THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 6), 3));
  const result = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, opacity, transparent: true }));
  result.frustumCulled = false;
  return result;
}

function updateSegments(line: THREE.LineSegments, positions: Segment[]): void {
  const attribute = line.geometry.getAttribute("position");
  positions.forEach((position, i) => attribute.setXYZ(i, ...position));
  attribute.needsUpdate = true;
}

function axisSegments(horizontal: boolean, shift: number, half: number): Segment[] {
  const positions: Segment[] = [];
  const point = (along: number): Segment => horizontal ? [along, shift, .23] : [shift, along, .23];
  const gap = half * 2 / 23;
  for (let i = 0; i < 23; i++) {
    const from = -half + i * gap;
    positions.push(point(from), point(from + gap * .73));
  }
  return positions;
}

function sectionObjects() {
  const group = new THREE.Group();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const face = surface(unitBox,false,"satin");
  face.color.copy(lightColor("#65d9d0"));
  const box = new THREE.Mesh(unitBox,face);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(unitBox),
    new THREE.LineBasicMaterial({ color: 0x65d9d0, transparent: true, opacity: .72 }));
  box.add(edges);
  const grid = makeSegments(18, frame, .45);
  const gridPoints: Segment[] = [];
  for (let i = 1; i < 10; i++) {
    const fraction = i / 10 - .5;
    gridPoints.push([fraction, -.5, .503], [fraction, .5, .503],
      [-.5, fraction, .503], [.5, fraction, .503]);
  }
  updateSegments(grid, gridPoints);
  box.add(grid);
  const centroid = makeSegments(23, teal, .93);
  const offset = makeSegments(23, amber, .93);
  const distance = makeSegments(7, 0xe1b08b, .81);
  const center = new THREE.Mesh(new THREE.CircleGeometry(.035, 18), new THREE.MeshBasicMaterial({ color: teal, depthTest: false }));
  center.position.z = .26;
  group.add(box, centroid, offset, distance, center);
  return { group, box, edges, grid, centroid, offset, distance, center };
}

export class SpatialRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(41, 1, .08, 75);
  private readonly particles = particleEntity();
  private readonly traces = orbitTraces();
  private readonly stars = field();
  private readonly section = sectionObjects();
  private readonly target = new THREE.Vector3();
  private readonly anchors: Annotations = {
    centroid: new THREE.Vector3(), offset: new THREE.Vector3(), distance: new THREE.Vector3(),
  };
  private readonly projection = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;
  private readonly motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private view: SceneView | null = null;
  private facing = new THREE.Spherical(6.24, Math.PI / 2, 0);
  private goal = this.facing.clone();
  private width = 0;
  private height = 0;
  private canvasShift = 0;
  private fade = 1;
  private time = 0;
  private priorFrame = 0;
  private attention = 0;
  private active = false;
  private suspended = false;
  private pointer: { id: number; x: number; y: number } | null = null;
  private normalRadius = 6.24;
  private liveDimensions = { width: 1, height: 1, shift: 0 };
  private goalDimensions = { width: 1, height: 1, shift: 0 };

  constructor(private canvas: HTMLCanvasElement, private labels: Record<Label, HTMLElement>,
    private onContextLost: () => void) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.particles.rotation.z = -.2;
    this.scene.add(this.stars, this.traces, this.particles, this.section.group);
    this.section.group.visible = false;
    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(canvas);
    canvas.addEventListener("webglcontextlost", this.contextLost);
    canvas.addEventListener("pointerdown", this.pointerDown);
    canvas.addEventListener("pointermove", this.pointerMove);
    canvas.addEventListener("lostpointercapture", this.pointerUp);
    this.resize();
    this.renderer.setAnimationLoop(this.render);
  }

  private readonly originalSites=this.particles.geometry.getAttribute("position").array.slice();
  private readonly ayalaSites=alayaPositions();
  private readonly orbitTransform=new THREE.Matrix4();
  private readonly orbitAngles=new THREE.Euler(0,0,0,"ZXY");

  private animateAlaya(beat:number){
    const t=this.time;
    const uniforms=this.particles.material.uniforms;
    // The two planes unfold from a common equator, then fold back together.
    // Turning in local space carries the crests around the core.
    for(const sign of [1,-1]){
      const turn=sign*(.26*t+.07*this.attention*beat);
      const spread=.76+.44*Math.sin(.56*t)+.14*this.attention*beat;
      this.orbitAngles.set(1.04+.16*Math.sin(.42*t+sign),0,-.18+sign*spread);
      this.orbitTransform.makeRotationFromEuler(this.orbitAngles);
      const rotation=sign===1?uniforms.orbitA.value:uniforms.orbitB.value;
      rotation.setFromMatrix4(this.orbitTransform).multiply(this.spin.makeRotation(turn));
    }
  }
  private readonly spin=new THREE.Matrix3();

  private ayala=false;

  setModel(model:"axiom"|"ayala"){
    if(this.ayala===(model==="ayala"))return;
    this.ayala=model==="ayala";
    const positions=this.particles.geometry.getAttribute("position");
    positions.array.set(this.ayala?this.ayalaSites:this.originalSites);
    positions.needsUpdate=true;
    this.particles.material.uniforms.ayala.value=Number(this.ayala);
  }

  setTheme(theme: AxiomTheme): void {
    const s=this.section;
    s.box.material.color.copy(lightColor("#65d9d0","satin",theme));
    for(const line of [s.centroid,s.center,s.edges])line.material.color.set(theme.teal);
    for(const line of [s.offset,s.distance])line.material.color.set(theme.amber);
    s.grid.material.color.set(theme.teal).multiplyScalar(.38);
    this.stars.material.color.set(theme.teal);
    this.traces.children.forEach((trace,i)=>{
      (trace as THREE.Line<THREE.BufferGeometry,THREE.LineBasicMaterial>).material.color.set(theme.teal);
      (trace.children[0] as THREE.Points<THREE.BufferGeometry,THREE.PointsMaterial>).material.color.set(i%2?theme.teal:theme.amber);
    });
    const u = this.particles.material.uniforms;
    (u.uDeep.value as THREE.Vector3).set(theme.globeDeep[0], theme.globeDeep[1], theme.globeDeep[2]);
    (u.uBright.value as THREE.Vector3).set(theme.globeBright[0], theme.globeBright[1], theme.globeBright[2]);
    (u.uAccent.value as THREE.Vector3).set(theme.globeAccent[0], theme.globeAccent[1], theme.globeAccent[2]);
  }

  ignite(amount:number){
    this.particles.material.uniforms.ignition.value=amount;
    this.traces.scale.setScalar(.35+.65*amount);
  }

  setActivity(busy: boolean): void {
    this.active = busy;
  }

  setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    this.priorFrame = 0;
    this.renderer.setAnimationLoop(suspended ? null : this.render);
  }

  readonly particleCount = pointsCount;

  globeCloud(): Cloud | undefined {
    if (!this.priorFrame) return;
    const sites = new Float32Array(pointsCount * 4);
    const pos = this.particles.geometry.getAttribute("position");
    const traits=this.particles.geometry.getAttribute("traits");
    const beat=this.particles.material.uniforms.beat.value;
    const point = new THREE.Vector3();
    const matrix = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
      .multiply(this.particles.matrixWorld);
    // Match the live radial wave in particleEntity at the moment the globe pauses.
    for (let i = 0; i < pointsCount; i++) {
      point.fromBufferAttribute(pos, i);
      const angle = Math.atan2(point.z,point.x);
      const orbit=this.ayala && i<2*orbitCount;
      const amplitude=orbit ? (i%5===0 ? 0 : .32) : this.ayala ? .61 : 1;
      const radius = point.length() + amplitude*(.064*Math.sin(14*point.y+5*angle+.63*this.time)
        + (.043+.035*this.attention)*Math.sin(3*angle-6*point.y-.48*this.time));
      const core=!orbit && traits.getX(i)<.29?this.attention:0;
      const layer=traits.getX(i)<.18?0:1;
      const inner=.245+.16*layer+.115*beat*(1-2*layer)+.044*Math.sin(3*angle-6*point.y-.48*this.time);
      point.setLength(THREE.MathUtils.lerp(radius,inner,core));
      if(orbit){
        const u=this.particles.material.uniforms;
        point.applyMatrix3(i<orbitCount ? u.orbitA.value : u.orbitB.value);
      }
      const twist=core*(1-2*layer)*(this.time*1.35%(2*Math.PI));
      const x=point.x,z=point.z;
      point.x=x*Math.cos(twist)-z*Math.sin(twist);
      point.z=x*Math.sin(twist)+z*Math.cos(twist);
      point.applyMatrix4(matrix);
      sites.set([point.x*.5*this.width/this.height,point.y*.5,point.z,core*(1-layer)],i*4);
    }
    return { sites, colors: new Float32Array(0) };
  }

  swarm(from: Cloud, to: Cloud, flight?: Flight) {
    return makeSwarm(this.renderer, from, to, this.particles.geometry.getAttribute("traits"), this.particles.material.uniforms,flight);
  }

  setScene(view: SceneView | null): void {
    const former = this.view;
    if (former && view && former.revision === view.revision) return;
    this.view = view;
    if (!view) {
      this.goal.set(6.24, Math.PI / 2, 0);
      this.target.set(0, 0, 0);
      return;
    }
    const { widthM, heightM, distanceM } = view.section;
    const scale = 2.6 / Math.max(widthM, heightM, Math.abs(distanceM) * 1.55);
    this.goalDimensions = { width: widthM * scale, height: heightM * scale, shift: distanceM * scale };
    if (!former || this.motion.matches) this.liveDimensions = { ...this.goalDimensions };
    const show = new Set(view.show);
    this.section.centroid.visible = this.section.center.visible = show.has("centroid") || view.focus === "centroid";
    this.section.offset.visible = show.has("offset") || view.focus === "offset";
    this.section.distance.visible = show.has("distance") || view.focus === "distance";
    this.section.centroid.material.opacity = view.focus === "offset" ? .54 : .96;
    this.section.offset.material.opacity = view.focus === "centroid" ? .54 : .96;
    this.labels.distance.textContent = "d = " + Number(Math.abs(distanceM).toPrecision(4)) + " m";
    this.layoutSection();
    if (!former || former.camera !== view.camera || former.focus !== view.focus) {
      const flat = view.camera === "front";
      this.goal.set(this.normalRadius, flat ? Math.PI / 2 : 1.34, flat ? 0 : .32);
    }
    this.fitCamera();
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener("webglcontextlost", this.contextLost);
    this.canvas.removeEventListener("pointerdown", this.pointerDown);
    this.canvas.removeEventListener("pointermove", this.pointerMove);
    this.canvas.removeEventListener("lostpointercapture", this.pointerUp);
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material: THREE.Material) => material.dispose());
      }
    });
    this.renderer.dispose();
  }

  private readonly contextLost = (event: Event): void => {
    event.preventDefault();
    this.dispose();
    this.onContextLost();
  };

  private readonly resize = (): void => {
    this.width = Math.max(1, this.canvas.clientWidth);
    this.height = Math.max(1, this.canvas.clientHeight);
    const pixelRatio = Math.min(window.devicePixelRatio, 1.65);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.particles.material.uniforms.pixelRatio.value = pixelRatio;
    this.fitCamera();
  };

  private fitCamera(): void {
    const aspect = this.width / this.height;
    const narrow = this.width <= 720;
    if (this.view) {
      const span = Math.max(this.goalDimensions.width, this.goalDimensions.height, Math.abs(this.goalDimensions.shift));
      const detail = this.view.camera === "detail" ? .92 : 1;
      const lens = THREE.MathUtils.degToRad(this.camera.fov / 2);
      const verticalFit = span * (narrow ? 1.2 : .83) / Math.tan(lens);
      const horizontalFit = (span * .65 + 1.1) / Math.tan(lens) / aspect / (narrow ? .88 : .66);
      this.normalRadius = Math.max(5.8, verticalFit, horizontalFit) * detail;
      this.goal.radius = this.normalRadius;
    } else {
      this.goal.radius = Math.max(6.24, 4.75 / aspect);
    }
  }

  private layoutSection(): void {
    if (!this.view) return;
    const horizontal = this.view.axis === "x";
    const { width, height, shift } = this.liveDimensions;
    const half = (horizontal ? width : height) / 2 + .55;
    const witness = horizontal ? width / 2 + .27 : -height / 2 - .27;
    const point = (along: number, perpendicular: number): Segment =>
      horizontal ? [along, perpendicular, .29] : [perpendicular, along, .29];
    const arrowSize = Math.min(.087, Math.abs(shift) / 4);
    const direction = Math.sign(shift);
    this.section.box.scale.set(width, height, .24);
    updateSegments(this.section.centroid, axisSegments(horizontal, 0, half));
    updateSegments(this.section.offset, axisSegments(horizontal, shift, half));
    const p0 = point(witness, 0);
    const p1 = point(witness, shift);
    updateSegments(this.section.distance, [
      p0, p1, p0, point(witness - .041, direction * arrowSize),
      p0, point(witness + .041, direction * arrowSize),
      p1, point(witness - .041, shift - direction * arrowSize),
      p1, point(witness + .041, shift - direction * arrowSize),
      point(witness - .065, 0), point(witness + .065, 0),
      point(witness - .065, shift), point(witness + .065, shift),
    ]);
    const end = horizontal ? half : -half;
    this.anchors.centroid.set(...point(end, 0));
    this.anchors.offset.set(...point(end, shift));
    this.anchors.distance.set(...point(witness, shift / 2));
  }

  private updateLabels(): void {
    const visible = !!this.view && this.fade < .55;
    const shown: Record<Label, boolean> = {
      centroid: this.section.centroid.visible,
      offset: this.section.offset.visible,
      distance: this.section.distance.visible,
    };
    const occupied: Array<{ x: number; y: number }> = [];
    for (const label of ["centroid", "offset", "distance"] as const) {
      const element = this.labels[label];
      if (!visible || !shown[label]) {
        element.style.display = "none";
        continue;
      }
      this.projection.copy(this.anchors[label]).project(this.camera);
      const rawX = (this.projection.x * .5 + .5) * this.width;
      const rawY = (.5 - this.projection.y * .5) * this.height;
      if (rawX < 0 || rawX > this.width || rawY < 0 || rawY > this.height) {
        element.style.display = "none";
        continue;
      }
      const maxX = this.width - (label === "centroid" ? 119 : 107);
      const x = Math.min(maxX, rawX + 7);
      let y = rawY - 9;
      for (const previous of occupied) {
        if (Math.abs(previous.x - x) < 100 && Math.abs(previous.y - y) < 20) y = previous.y + 20;
      }
      element.style.display = "block";
      element.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
      occupied.push({ x, y });
    }
  }

  private readonly render = (now: number): void => {
    const delta = Math.min(.04, (now - (this.priorFrame || now)) / 1000);
    this.priorFrame = now;
    const ease = this.motion.matches ? 1 : 1 - Math.exp(-delta * 5.6);
    const geometryOpen = this.view !== null;
    const narrow = this.width <= 720;
    this.fade = THREE.MathUtils.lerp(this.fade, geometryOpen ? 0 : 1, ease);
    this.attention = THREE.MathUtils.lerp(this.attention, this.active && !this.motion.matches ? 1 : 0, ease);
    this.canvasShift = THREE.MathUtils.lerp(this.canvasShift, geometryOpen ? 1 : 0, ease);
    this.camera.setViewOffset(this.width, this.height, narrow ? 0 : -this.width * .16 * this.canvasShift,
      this.height * (narrow ? .19 : .04) * this.canvasShift, this.width, this.height);
    this.facing.radius = THREE.MathUtils.lerp(this.facing.radius, this.goal.radius, ease);
    this.facing.theta = THREE.MathUtils.lerp(this.facing.theta, this.goal.theta, ease);
    this.facing.phi = THREE.MathUtils.lerp(this.facing.phi, this.goal.phi, ease);
    const { width, height, shift } = this.liveDimensions;
    const halfDimension = (this.view?.axis === "x" ? height : width) / 2;
    const center = Math.sign(shift) * Math.max(0, Math.abs(shift) - halfDimension) / 2;
    this.target.x = THREE.MathUtils.lerp(this.target.x, this.view?.axis === "y" ? center : 0, ease);
    this.target.y = THREE.MathUtils.lerp(this.target.y, this.view?.axis === "x" ? center : 0, ease);
    this.camera.position.setFromSpherical(this.facing).add(this.target);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
    if (!this.motion.matches) this.time += delta;
    this.particles.material.uniforms.time.value = this.time;
    this.particles.material.uniforms.visibility.value = this.fade;
    this.particles.material.uniforms.intensity.value = this.attention;
    this.particles.visible = this.fade > .015;
    const beat=Math.pow(.5+.5*Math.sin(this.time*3.1),2);
    this.particles.material.uniforms.beat.value=beat;
    this.particles.scale.setScalar(.77 + this.fade * .23 + this.attention * (.012+.071*beat));
    if(this.ayala)this.animateAlaya(beat);
    this.particles.rotation.y = this.ayala ? .19*Math.sin(this.time*.49) : this.time * .09;
    this.particles.rotation.z = this.ayala ? .07*Math.sin(this.time*.39) : -.24 + Math.sin(this.time * .2) * .12;
    this.traces.visible = !this.ayala && this.particles.visible && this.particles.material.uniforms.ignition.value>.8;
    for (const trace of this.traces.children as THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>[]) {
      const radius = Number(trace.userData.radius);
      const angle = 17*radius + this.time*.46/radius;
      const beacon = trace.children[0] as THREE.Points<THREE.BufferGeometry,THREE.PointsMaterial>;
      beacon.position.set(Math.cos(angle)*radius,Math.sin(angle)*radius*.31,0);
      beacon.material.opacity = this.fade*THREE.MathUtils.smoothstep(this.particles.material.uniforms.ignition.value,.8,1);
      trace.material.opacity = Number(trace.userData.opacity) * this.fade*(1+this.attention*beat*.9)
        * THREE.MathUtils.smoothstep(this.particles.material.uniforms.ignition.value,.8,1);
    }
    this.section.group.visible = geometryOpen && this.fade < .91;
    if (geometryOpen) {
      const goal = this.goalDimensions;
      const current = this.liveDimensions;
      const moving = Math.abs(current.width - goal.width) + Math.abs(current.height - goal.height) + Math.abs(current.shift - goal.shift) > .00001;
      if (moving) {
        current.width = THREE.MathUtils.lerp(current.width, goal.width, ease);
        current.height = THREE.MathUtils.lerp(current.height, goal.height, ease);
        current.shift = THREE.MathUtils.lerp(current.shift, goal.shift, ease);
        this.layoutSection();
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
  };

  private readonly pointerDown = (event: PointerEvent): void => {
    if (!this.view || event.button !== 0 || this.pointer) return;
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.canvas.setPointerCapture(event.pointerId);
  };

  private readonly pointerMove = (event: PointerEvent): void => {
    const previous = this.pointer;
    if (previous?.id !== event.pointerId) return;
    this.goal.theta = THREE.MathUtils.clamp(this.goal.theta - (event.clientX - previous.x) * .007, -.98, .98);
    this.goal.phi = THREE.MathUtils.clamp(this.goal.phi - (event.clientY - previous.y) * .007, .68, 2.33);
    previous.x = event.clientX;
    previous.y = event.clientY;
  };

  private readonly pointerUp = (): void => {
    this.pointer = null;
  };
}

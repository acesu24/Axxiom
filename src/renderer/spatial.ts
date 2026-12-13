import { surface, lightColor } from "./surface";
import type { Flight } from "../shared/learner-coach";
import { makeSwarm } from "./swarm";
import type { Cloud } from "./constellation";
import * as THREE from "three";
import type { SceneView } from "../shared/contracts";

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
    uniforms: { time: { value: 0 }, visibility: { value: 1 }, intensity: { value: 0 }, pixelRatio: { value: 1 } },
    vertexShader: `
      attribute vec3 traits;
      uniform float time;
      uniform float visibility;
      uniform float intensity;
      uniform float pixelRatio;
      varying vec3 tint;
      varying float alpha;
      void main() {
        float azimuth = atan(position.z, position.x);
        float band = sin(position.y * 14.0 + azimuth * 5.0 + time * .63);
        float surge = sin(azimuth * 3.0 - position.y * 6.0 - time * .48);
        float flow = .55 + .45 * sin(azimuth * 7.0 + position.y * 9.0 + time * .71);
        vec3 direction = normalize(position);
        vec3 pos = position + direction * (band * .064 + surge * .043 + intensity * surge * .035);
        vec4 point = modelViewMatrix * vec4(pos, 1.0);
        float nearSide = smoothstep(-.65, .95, normalize(mat3(modelViewMatrix) * pos).z);
        float glint = smoothstep(.91, .997, traits.y);
        float shimmer = .79 + .21 * sin(time * 1.7 + traits.x * 31.0);
        vec3 deep = vec3(.13, .57, .95);
        vec3 bright = vec3(.29, 1.0, .85);
        vec3 gold = vec3(1.0, .58, .30);
        tint = mix(deep, bright, nearSide * (.58 + .42 * flow));
        tint = mix(tint, gold, smoothstep(.91, 1., traits.x) * smoothstep(.45, .95, surge));
        float rim = exp(-4.5*abs(normalize(mat3(modelViewMatrix)*pos).z-.19));
        tint += vec3(.18,.38,.36)*rim;
        alpha = mix(.15 + rim*.47 + nearSide * .48 * flow + glint * .30, .16 + glint * .25, traits.z) * visibility * shimmer * 1.65;
        gl_Position = projectionMatrix * point;
        gl_PointSize = max(1.0, (2.60 + traits.x * 1.45 + glint * 3.3) * pixelRatio * 5.8 / -point.z);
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

function field(): THREE.Points {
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
  return { group, box, centroid, offset, distance, center };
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
    const point = new THREE.Vector3();
    const matrix = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
      .multiply(this.particles.matrixWorld);
    // Match the live radial wave in particleEntity at the moment the globe pauses.
    for (let i = 0; i < pointsCount; i++) {
      point.fromBufferAttribute(pos, i);
      const angle = Math.atan2(point.z,point.x);
      const radius = point.length() + .064*Math.sin(14*point.y+5*angle+.63*this.time)
        + (.043+.035*this.attention)*Math.sin(3*angle-6*point.y-.48*this.time);
      point.setLength(radius).applyMatrix4(matrix);
      sites.set([point.x*.5*this.width/this.height,point.y*.5,point.z,0],i*4);
    }
    return { sites, colors: new Float32Array(0) };
  }

  swarm(from: Cloud, to: Cloud, flight?: Flight) {
    return makeSwarm(this.renderer, from, to, this.particles.geometry.getAttribute("traits"), flight);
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
    this.attention = THREE.MathUtils.lerp(this.attention, this.active ? 1 : 0, ease);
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
    this.particles.scale.setScalar(.77 + this.fade * .23 + this.attention * .07);
    this.particles.rotation.y = this.time * .09;
    this.particles.rotation.z = -.24 + Math.sin(this.time * .2) * .12;
    this.traces.visible = this.particles.visible;
    for (const trace of this.traces.children as THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>[]) {
      const radius = Number(trace.userData.radius);
      const angle = 17*radius + this.time*.46/radius;
      const beacon = trace.children[0] as THREE.Points<THREE.BufferGeometry,THREE.PointsMaterial>;
      beacon.position.set(Math.cos(angle)*radius,Math.sin(angle)*radius*.31,0);
      beacon.material.opacity = this.fade;
      trace.material.opacity = Number(trace.userData.opacity) * this.fade;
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

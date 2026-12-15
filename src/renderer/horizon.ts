import * as THREE from "three";
import type { StudioCamera } from "../shared/studio";
import type { AxiomTheme, QualityPreset } from "./themes";

// Preserve luminance detail in the original sky and floor, then light both
// with the same gradient. Cyan keeps the original authored environment.
const labLight=`
  uniform vec3 uTint, labDeep, labBright;
  uniform float recolor;
  vec3 lab(vec3 source){
    float light=dot(source,vec3(.16,.63,.21));
    vec3 hue=mix(labDeep,labBright,smoothstep(.03,.68,light));
    return mix(source*uTint,light*hue*1.14+vec3(.14)*light*light,recolor);
  }
`;

// A separate perspective camera keeps the space full bleed while Studio frames a
// model of any physical scale. The environment never enters the measured scene graph.
export class Horizon {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly space = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(55, 1, .1, 320);
  private readonly motion = matchMedia("(prefers-reduced-motion: reduce)");
  private readonly target = new THREE.Vector2();
  private readonly angle = new THREE.Vector2();
  private readonly observer: ResizeObserver;
  private readonly uTime = { value: 0 };
  private readonly floorReveal={value:1};
  private readonly ascent={value:1};

  open(floor:number, rise:number){
    this.floorReveal.value=floor;
    this.ascent.value=rise;
    this.schedule();
  }
  private readonly uTint = { value: new THREE.Vector3(1, 1, 1) };
  private readonly lights={
    labDeep:{value:new THREE.Vector3()},labBright:{value:new THREE.Vector3()},
    recolor:{value:0}
  };
  private readonly dust=new THREE.Color(0x85f7eb);
  private readonly spark=new THREE.Color(0xffb478);
  private living = true;
  private frame = 0;
  private lastTick = 0;
  private lastRender = 0;
  private yaw?: number;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: "high-performance"});
    this.renderer.setPixelRatio(Math.min(1.25, devicePixelRatio));
    this.space.background = new THREE.Color(0x061220);

    this.build();
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(canvas);
    window.addEventListener("pointermove", this.pointer);
    document.addEventListener("visibilitychange", this.visibility);
    this.motion.addEventListener("change", this.motionChanged);
    this.resize();
  }

  private build() {
    const uTime = this.uTime;
    const uTint = this.uTint;

    // The sky surrounds the viewer. World-space rays keep the glow, drifting
    // mystery aurora veils and fine celestial lattice anchored on the horizon.
    const sky = new THREE.Mesh(new THREE.SphereGeometry(235, 36, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uTime, uTint, ...this.lights },
      vertexShader: `
        varying vec3 ray;
        void main(){
          ray = position - cameraPosition;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform float uTime;
        ${labLight}
        varying vec3 ray;
        float line(float v) {
          float width = max(.0001, fwidth(v));
          return 1. - smoothstep(0., width, abs(fract(v + .5) - .5));
        }
        void main(){
          vec3 d = normalize(ray);
          float h = max(d.y, 0.);
          float az = atan(d.x, -d.z);
          float t = uTime;
          float mist = exp(-h * 10.);
          vec3 c = mix(vec3(.015, .036, .082), vec3(.044, .27, .40), exp(-h * 4.5));
          // Slow breathing indigo/teal mystery glow along the horizon
          c += vec3(.012, .062, .085) * sin(az * 3. + .7 + t * .11) * exp(-h * 2.8);
          c += vec3(.018, .024, .065) * cos(az * 2. - t * .07) * exp(-h * 2.1);
          // Drifting aurora curtains
          float drift = t * .14;
          float veil = sin(az * 13. + drift + sin(az * 7. - t * .09) * .85 + h * 1.1);
          float veil2 = sin(az * 9. - t * .11 + cos(az * 5. + t * .06) * .7 + h * 1.4);
          float shaft = pow(max(0., veil), 7.) + .55 * pow(max(0., veil2), 6.) + .42 * pow(max(0., sin(az * 84. + t * .22 + h * .8)), 12.);
          c += mix(vec3(.045, .17, .21), vec3(.14, .26, .34), .5 + .5 * sin(az * 2. + t * .15)) * shaft * exp(-h * 4.6);
          // Fine celestial lattice gently pulsing overhead
          float lat = asin(d.y);
          float grid = line(az * 12.7324 + t * .018) + line(lat * 12.7324);
          float pulse = .20 + .07 * sin(t * .45 + az * 2.);
          c += vec3(.085, .26, .34) * pulse * grid * smoothstep(.12, .52, h);
          c = mix(c, vec3(.13, .60, .68), mist * (.92 + .08 * sin(t * .32 + az)));
          c = mix(c, vec3(.45, .81, .82), exp(-h * 42.));
          gl_FragColor = vec4(lab(c), 1.);
        }`,
    }));
    sky.renderOrder = -10;
    this.space.add(sky);

    // Individual dark-glass squares with subtle traveling resonance waves.
    let seed = 9667;
    const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
    const floor = new THREE.InstancedMesh(new THREE.BoxGeometry(1.589, .14, 1.589),
      new THREE.ShaderMaterial({
        uniforms: { uTime, uTint, ...this.lights, floorReveal:this.floorReveal },
        vertexShader: `
          varying vec3 site, local;
          varying float value;
          void main(){
            vec4 p = instanceMatrix * vec4(position, 1.);
            site = p.xyz;
            local = position;
            value = fract(sin(dot(instanceMatrix[3].xz, vec2(13.42, 47.7))) * 3521.);
            gl_Position = projectionMatrix * modelViewMatrix * p;
          }`,
        fragmentShader: `
          uniform float uTime, floorReveal;
          ${labLight}
          varying vec3 site, local;
          varying float value;
          void main(){
            vec3 dir = normalize(site - cameraPosition);
            float dist = distance(site, cameraPosition);
            float radial = length(site.xz);
            float fresnel = pow(1. - abs(dir.y), 5.);
            float shimmer = .5 + .5 * sin(value * 6.2831 + uTime * .55);
            vec3 c = mix(vec3(.021, .062, .118), vec3(.038, .165, .245), value * (.58 + .18 * shimmer));
            c += vec3(.035, .27, .33) * fresnel;
            float edge = .7945 - max(abs(local.x), abs(local.z));
            float rim = 1. - smoothstep(.003, .003 + fwidth(edge), edge);
            // Traveling mystery resonance ring across the floor grid
            float ring = pow(max(0., sin(radial * .36 - uTime * .75)), 10.);
            c += vec3(.13, .49, .51) * rim * (.38 + .28 * ring);
            c += vec3(.10, .52, .51) * exp(-radial * .64) * (.92 + .12 * sin(uTime * .65));
            c += vec3(.055, .13, .16) * pow(max(0., sin(dir.x * 21. + dir.z * 6. + uTime * .28)), 6.) * fresnel;
            c = mix(c, vec3(.45, .81, .82), smoothstep(8., 49., dist));
            // Illuminate nearby seams first, then send the front to the horizon.
            float arrival=log(1.+radial)/log(100.);
            float front=floorReveal*1.24-arrival;
            c*=smoothstep(-.05,.14,front);
            c+=vec3(.13,.60,.68)*exp(-abs(front)*33.)*(.18+rim);
            gl_FragColor = vec4(lab(c), 1.);
          }`,
      }), 81 * 81);
    const matrix = new THREE.Matrix4();
    let count = 0;
    for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) {
      const rise = Math.min(1, Math.hypot(i, j) * .12) * Math.pow(random(), 8) * .043;
      floor.setMatrixAt(count++, matrix.makeTranslation(i * 1.6, -2.85 + rise, j * 1.6));
    }
    this.space.add(floor);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(165, 165, 48, 48), new THREE.ShaderMaterial({
      uniforms:{uTint,...this.lights},
      vertexShader: `
        varying float haze;
        void main(){
          vec4 p = modelViewMatrix * vec4(position, 1.);
          haze = smoothstep(8., 49., length(p.xyz));
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        varying float haze;
        ${labLight}
        void main(){ gl_FragColor = vec4(lab(mix(vec3(.065, .33, .38), vec3(.45, .81, .82), haze)), 1.); }
      `,
    }));
    under.rotation.x = -Math.PI / 2;
    under.position.y = -3.08;
    this.space.add(under);

    // Broken, suspended arcs of translucent glass shards gently levitating in depth.
    const sites: THREE.Matrix4[] = [];
    const pose = new THREE.Object3D();
    for (let i = 0; i < 1750; i++) {
      const a = random() * Math.PI * 2;
      const r = 11 + random() * 63;
      const height = (.12 + .28 * Math.sin(3 * a - .45) + .1 * Math.sin(7 * a)) * r;
      const y = (i < 1000 ? height : 0) + (random() - .5) * r * (i < 1000 ? .23 : 1.35);
      if (y < -2.4 || Math.abs(Math.sin(a)) < .28 && Math.cos(a) > 0 && y < r * .52) continue;
      pose.position.set(r * Math.sin(a), y, -r * Math.cos(a));
      pose.rotation.set(random() * .52, a, (random() - .5) * .45);
      const size = .08 + Math.pow(random(), 5) * 1.68;
      pose.scale.set(size, size, size * (.035 + random() * .24));
      pose.updateMatrix();
      sites.push(pose.matrix.clone());
    }
    const shards = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime, uTint, ...this.lights, ascent:this.ascent },
      vertexShader: `
        uniform float uTime, ascent;
        varying vec3 local;
        varying float light, alpha, phase;
        void main(){
          vec4 p = instanceMatrix * vec4(position, 1.);
          phase = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
          float speed = .32 + .22 * fract(phase * 1.7);
          float lag=.30*fract(phase*2.37);
          float lift=smoothstep(lag,lag+.70,ascent);
          p.y=mix(-3.4,p.y,lift);
          p.y += sin(uTime * speed + phase) * .28;
          // Gentle slow orbital sway around Y
          float sway = uTime * .014;
          float cs = cos(sway), sn = sin(sway);
          p.xz = mat2(cs, -sn, sn, cs) * p.xz;
          local = position;
          light = .45 + .45 * normal.y + .18 * normal.x + .12 * normal.z;
          alpha = .1 + .68 * fract(instanceMatrix[3].x * 12.7);
          alpha *= smoothstep(-.04, .18, normalize(p.xyz - cameraPosition).y);
          alpha *= lift*(1.+1.8*sin(lift*3.14159));
          gl_Position = projectionMatrix * modelViewMatrix * p;
        }`,
      fragmentShader: `
        ${labLight}
        uniform float uTime;
        varying vec3 local;
        varying float light, alpha, phase;
        void main(){
          float rim = smoothstep(.43, .5, max(abs(local.x), abs(local.y)));
          float glint = .84 + .16 * sin(uTime * .9 + phase);
          vec3 c = mix(vec3(.05, .44, .64), vec3(.58, 1., .92), light + rim * .28) * glint;
          gl_FragColor = vec4(lab(c), alpha * (.22 + .48 * rim));
        }`,
    }), sites.length);
    sites.forEach((m, i) => shards.setMatrixAt(i, m));
    this.space.add(shards);

    // Drifting luminous dust and warm amber mystery embers with soft circular glow.
    const makeMotes = (coords: number[], color: THREE.Color, size: number, speed: number, baseOpacity: number) => {
      const geo = new THREE.BufferGeometry();
      const phases = new Float32Array(coords.length / 3);
      for (let i = 0; i < phases.length; i++) phases[i] = random() * Math.PI * 2;
      geo.setAttribute("position", new THREE.Float32BufferAttribute(coords, 3));
      geo.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime, uColor: { value: color }, uSize: { value: size }, uSpeed: { value: speed }, uOpacity: { value: baseOpacity } },
        vertexShader: `
          attribute float aPhase;
          uniform float uTime, uSize, uSpeed;
          varying float vTwinkle;
          void main(){
            vec3 p = position;
            p.y = mod(p.y + 2. + uTime * uSpeed + aPhase * 2., 38.) - 2.;
            p.x += sin(uTime * .28 + aPhase) * .65;
            p.z += cos(uTime * .24 + aPhase * 1.3) * .65;
            vec4 mv = modelViewMatrix * vec4(p, 1.);
            vTwinkle = .55 + .45 * sin(uTime * 1.4 + aPhase * 3.1);
            gl_PointSize = clamp(uSize * (280. / max(1., -mv.z)), 1.2, 10.);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying float vTwinkle;
          void main(){
            float d = length(gl_PointCoord - .5);
            float halo = smoothstep(.5, .06, d);
            if (halo <= .01) discard;
            gl_FragColor = vec4(uColor, halo * uOpacity * vTwinkle);
          }`,
      });
      return new THREE.Points(geo, mat);
    };

    const points: number[] = [], sparks: number[] = [];
    for (let i = 0; i < 3800; i++) (i % 13 === 0 ? sparks : points).push((random() - .5) * 100, random() * 38 - 2, (random() - .5) * 100);
    this.space.add(makeMotes(sparks, this.spark, .19, .34, .92));
    this.space.add(makeMotes(points, this.dust, .12, .18, .76));
  }

  follow(view: StudioCamera) {
    const offset = new THREE.Vector3(...view.eye).sub(new THREE.Vector3(...view.target));
    const yaw = Math.atan2(offset.x, offset.z);
    const delta = yaw - (this.yaw ?? yaw);
    this.yaw = yaw;
    this.target.x += Math.atan2(Math.sin(delta), Math.cos(delta));
    this.target.y = THREE.MathUtils.clamp(Math.atan2(offset.y, Math.hypot(offset.x, offset.z)) * .33, -.35, .48);
    this.schedule();
  }

  setTheme(theme: AxiomTheme) {
    this.uTint.value.set(theme.horizonTint[0], theme.horizonTint[1], theme.horizonTint[2]);
    this.lights.labDeep.value.set(...theme.globeDeep);
    this.lights.labBright.value.set(...theme.globeBright);
    this.lights.recolor.value=theme.id==="cyan"?0:1;
    this.dust.set(theme.teal);
    this.spark.set(theme.amber);
    this.space.background = new THREE.Color(theme.horizonBg);
    this.lastRender = 0;
    this.schedule();
  }

  setQuality(quality: QualityPreset) {
    const cap = quality === "performance" ? 0.9 : quality === "high" ? 1.5 : 1.25;
    this.renderer.setPixelRatio(Math.min(cap, devicePixelRatio));
    this.lastRender = 0;
    this.schedule();
  }

  setLiving(living: boolean) {
    this.living = living;
    this.lastRender = 0;
    this.schedule();
  }

  reset() {
    this.yaw = undefined;
    this.target.set(0, 0);
    this.schedule();
  }

  private readonly pointer = (event: PointerEvent) => {
    if (this.yaw !== undefined || this.motion.matches) return;
    this.target.set((event.clientX / innerWidth - .5) * .14, (.5 - event.clientY / innerHeight) * .08);
    this.schedule();
  };

  private readonly visibility = () => {
    if (!document.hidden && !this.disposed) {
      this.lastTick = performance.now();
      this.schedule();
    }
  };

  private readonly motionChanged = () => {
    if (!this.disposed) this.schedule();
  };

  private readonly resize = () => {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!h || !w) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.schedule();
  };

  private schedule() {
    if (!this.frame && !this.disposed) this.frame = requestAnimationFrame(this.draw);
  }

  private readonly draw = (now: number) => {
    this.frame = 0;
    if (this.disposed) return;
    const reduced = this.motion.matches || !this.living;
    const cameraMoving = this.angle.distanceToSquared(this.target) > .00001;
    // Cap ambient background redraws to ~30 FPS when idle so the foreground 3D stage keeps full 60 FPS GPU headroom.
    if (!reduced && !cameraMoving && this.lastRender && now - this.lastRender < 32) {
      if (!document.hidden) this.schedule();
      return;
    }
    this.lastRender = now;
    if (!reduced) {
      const dt = this.lastTick ? Math.min(.05, Math.max(0, (now - this.lastTick) / 1000)) : 0;
      this.lastTick = now;
      this.uTime.value += dt;
    } else {
      this.lastTick = now;
    }

    this.angle.lerp(this.target, reduced ? 1 : .14);
    const t = this.uTime.value;
    const idleSwayX = !reduced && this.yaw === undefined ? Math.sin(t * .18) * .042 : 0;
    const idleSwayY = !reduced && this.yaw === undefined ? Math.cos(t * .13) * .016 : 0;
    const pitch = -.176 + (this.angle.y + idleSwayY) * .32;
    this.camera.position.setFromSphericalCoords(7, Math.PI / 2 - pitch, this.angle.x + idleSwayX);
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.space, this.camera);

    if (!document.hidden && (!reduced || this.angle.distanceToSquared(this.target) > .000001)) {
      this.schedule();
    }
  };

  dispose() {
    this.disposed = true;
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    window.removeEventListener("pointermove", this.pointer);
    document.removeEventListener("visibilitychange", this.visibility);
    this.motion.removeEventListener("change", this.motionChanged);
    for (const node of this.space.children) if (node instanceof THREE.Mesh || node instanceof THREE.Points) {
      if (node instanceof THREE.InstancedMesh) node.dispose();
      node.geometry.dispose();
      node.material.dispose();
    }
    this.renderer.dispose();
  }
}

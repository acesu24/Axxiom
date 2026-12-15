import type { Flight } from "../shared/learner-coach";
import * as THREE from "three";
import type { Cloud } from "./constellation";

const vertexShader = `
attribute vec4 startSite, endSite;
attribute vec3 endTint, seed;
uniform float progress, aspect, scale, spread;
uniform vec4 flow;
uniform vec3 uDeep,uBright,uAccent;
uniform vec2 route[32];
uniform bool guided;
uniform bool charged;
varying vec3 tint;
varying vec2 uvLocal;
varying float glow, tail;
const float tau = 6.2831853;

vec2 fly(float t) {
  vec2 a = startSite.xy, b = endSite.xy;
  float theta = atan(a.y, a.x);
  float lane = floor(seed.x*flow.x);
  float band = lane*tau/flow.x;
  float offset = atan(sin(theta-band),cos(theta-band));
  float spin = band + .24*offset + flow.y*t + 1.9*seed.y;
  float r = .16 + .28*seed.y + .055*sin(band+t*4.) + .03*seed.z;
  // The streams bank toward the viewer, then fold into the new model.
  float z = sin(spin*2.+lane*.9+t*4.)*.24;
  vec2 arc = vec2(cos(spin)*min(1.5,aspect), sin(spin)*.83) * r / (1.-z);
  // Blend vortex and traveling wave continuously using the projected aspect ratio.
  vec2 stream = vec2((seed.y-.5)*min(1.25,aspect*.8),
    .17*sin(tau*(seed.y-t)+band)+.045*offset);
  mat2 basis = mat2(flow.z, flow.w, -flow.w, flow.z);
  arc = basis * mix(arc, stream, smoothstep(3.,8.,flow.x));
  if (guided) {
    float u = clamp((t-.15)*1.42 + (seed.y-.5)*.26,0.,1.)*31.;
    int i = min(30,int(u));
    vec2 spine = mix(route[i],route[i+1],fract(u));
    arc = spine + vec2(cos(spin),sin(spin))*spread*(.2+.8*seed.y);
  }
  arc = clamp(arc, -vec2(.48*aspect,.47), vec2(.48*aspect,.47));
  float release = smoothstep(0.,.4,t);
  if(charged) a*=1.+startSite.w*.86*sin(3.14159*smoothstep(0.,.32,t));
  float arrive = smoothstep(.52,1.,t);
  return mix(mix(a, arc, release), b, arrive);
}

void main(){
  float wave = clamp(.5 + startSite.y*.9 - startSite.x*.46,0.,1.);
  float onset = .028 + .13*wave + .047*seed.z;
  float lock = clamp(.79 - .14*endSite.w + .1*endSite.x + .065*seed.y,.56,.9);
  float t = clamp((progress-onset)/(lock-onset),0.,1.);
  vec2 head = fly(t);
  vec2 delta = (head - fly(max(0.,t-.009)))*scale;
  float speed = length(delta);
  vec2 axis = speed > .001 ? delta/speed : vec2(1.,0.);
  float flare = exp(-pow(abs(progress-onset)*23.,2.));
  float landing = exp(-pow(abs(progress-lock)*28.,2.));
  float star = smoothstep(.93,1.,seed.y);
  float pulse = sin(t*3.14159);
  float radius = (.0025+.0017*seed.x+.0025*star+.0016*flare+.0012*landing)*scale;
  tail = min(6., speed*.78/radius);
  uvLocal = vec2(mix(-1.-tail,1.,uv.x),uv.y*2.-1.);
  vec2 offset = (axis*uvLocal.x + vec2(-axis.y,axis.x)*uvLocal.y)*radius/scale;
  gl_Position = vec4((head+offset)*vec2(2./aspect,2.),0.,1.);
  vec3 blue = uDeep;
  vec3 jade = uBright;
  vec3 base = mix(blue,jade,.5+.5*sin(atan(startSite.y,startSite.x)*3.+seed.z*2.));
  if (seed.x > .964) base = uAccent;
  if(charged)base=mix(base,uAccent,startSite.w*(1.-smoothstep(.12,.43,t)));
  tint = mix(base, endTint, .67*smoothstep(.62,1.,t));
  tint += vec3(.36,.43,.4)*(flare + landing*.8);
  glow = (.38+.42*star+.23*seed.y+.52*flare+.22*pulse) *
    (1.-smoothstep(.69,1.,t)*(.68-.19*endSite.w)) + landing*.32;
  glow *= (charged?.74+.26*smoothstep(0.,.12,progress):.38+.62*smoothstep(0.,.12,progress))*(1.-smoothstep(.81,1.,progress));
}`;

const fragmentShader = `
varying vec3 tint;
varying vec2 uvLocal;
varying float glow, tail;
void main(){
  vec2 p = uvLocal;
  p.x = max(p.x,0.) + min(p.x,0.)/(1.+tail);
  float d = dot(p,p);
  float core = exp(-d*15.);
  float halo = .21*exp(-d*4.);
  gl_FragColor = vec4(tint,glow*(core+halo));
}`;

export function makeSwarm(renderer: THREE.WebGLRenderer, source: Cloud, target: Cloud, seed: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, palette:Record<string,THREE.IUniform>, flight?: Flight) {
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2,2);
  geo.setIndex(quad.index);
  geo.setAttribute("position",quad.getAttribute("position"));
  geo.setAttribute("uv",quad.getAttribute("uv"));
  geo.instanceCount = seed.count;
  // Distribute the model's sequential edge and triangle samples across the whole sphere.
  const ends = new Float32Array(target.sites.length);
  const colors = new Float32Array(target.colors.length);
  for (let i = 0; i < seed.count; i++) {
    const j = (i*4051) % seed.count;
    ends.set(target.sites.subarray(j*4,j*4+4),i*4);
    colors.set(target.colors.subarray(j*3,j*3+3),i*3);
  }
  geo.setAttribute("startSite",new THREE.InstancedBufferAttribute(source.sites,4));
  geo.setAttribute("endSite",new THREE.InstancedBufferAttribute(ends,4));
  geo.setAttribute("endTint",new THREE.InstancedBufferAttribute(colors,3));
  geo.setAttribute("seed",new THREE.InstancedBufferAttribute(new Float32Array(seed.array),3));
  // Principal axis and anisotropy of the projected model drive the path.
  let x=0, y=0, xx=0, yy=0, xy=0;
  for (let i=0; i<ends.length; i+=4) {
    const a=ends[i], b=ends[i+1];
    x+=a; y+=b; xx+=a*a; yy+=b*b; xy+=a*b;
  }
  xx-=x*x/seed.count; yy-=y*y/seed.count; xy-=x*y/seed.count;
  const angle = .5*Math.atan2(2*xy,xx-yy);
  const stretch = Math.hypot(xx-yy,2*xy)/Math.max(1e-6,xx+yy);
  const flow = new THREE.Vector4(Math.round(3+5*stretch), (xy<0?-1:1)*(2.4+2*stretch),Math.cos(angle),Math.sin(angle));
  const route = flight ? new THREE.CatmullRomCurve3(flight.path.map(([x,y]) =>
    new THREE.Vector3(x*.44*innerWidth/innerHeight,y*.44,0))).getPoints(31)
    .map(p=>new THREE.Vector2(p.x,p.y)) : Array.from({length:32},()=>new THREE.Vector2());
  const progress = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uDeep:palette.uDeep,uBright:palette.uBright,uAccent:palette.uAccent,progress, flow: { value: flow }, charged:{value:source.colors.length===0}, guided: { value: !!flight }, route: { value: route },
      spread: { value: flight?.spread ?? .1 }, scale: { value: innerHeight }, aspect: { value: innerWidth/innerHeight } },
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader, fragmentShader,
  });
  const mesh = new THREE.Mesh(geo,material);
  mesh.frustumCulled = false;
  const camera = new THREE.Camera();
  return {
    draw(fraction: number) {
      progress.value = fraction;
      renderer.render(mesh,camera);
    },
    dispose() { geo.dispose(); quad.dispose(); material.dispose(); },
  };
}

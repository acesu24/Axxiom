import * as THREE from "three";
import type { StudioCamera } from "../shared/studio";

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
  private frame = 0;
  private yaw?: number;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: "high-performance"});
    this.renderer.setPixelRatio(Math.min(1.4, devicePixelRatio));
    this.space.background = new THREE.Color(0x081727);

    this.build();
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(canvas);
    window.addEventListener("pointermove",this.pointer);
    this.resize();
  }

  private build() {
    // The sky surrounds the viewer. World-space rays keep the glow and the
    // fine lattice fixed on the horizon as the camera turns.
    const sky = new THREE.Mesh(new THREE.SphereGeometry(235,64,32), new THREE.ShaderMaterial({
      side:THREE.BackSide, depthWrite:false,
      vertexShader:`
        varying vec3 ray;
        void main(){
          ray = position-cameraPosition;
          gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 ray;
        float line(float v) {
          float width = max(.0001, fwidth(v));
          return 1.-smoothstep(0.,width,abs(fract(v+.5)-.5));
        }
        void main(){
          vec3 d=normalize(ray);
          float h=max(d.y,0.);
          float az=atan(d.x,-d.z);
          float mist=exp(-h*10.);
          vec3 c=mix(vec3(.019,.043,.092),vec3(.048,.30,.43),exp(-h*4.6));
          c+=vec3(.008,.064,.075)*sin(az*3.+.7)*exp(-h*3.);
          float veil=sin(az*13.+sin(az*8.)*.8+h*.7);
          float shaft=pow(max(0.,veil),8.)+.5*pow(max(0.,sin(az*92.+h*.8)),12.);
          c+=vec3(.055,.18,.195)*shaft*exp(-h*5.);
          float lat=asin(d.y);
          float grid=line(az*12.7324)+line(lat*12.7324);
          c+=vec3(.085,.26,.32)*.24*grid*smoothstep(.12,.52,h);
          c=mix(c,vec3(.15,.65,.71),mist);
          c=mix(c,vec3(.49,.83,.82),exp(-h*42.));
          gl_FragColor=vec4(c,1.);
        }`,
    }));
    sky.renderOrder=-10;
    this.space.add(sky);

    // Individual glass squares, with distance fog concealing the finite edge.
    let seed = 9667;
    const random = () => ((seed = (1664525*seed+1013904223)>>>0)/4294967296);
    const floor = new THREE.InstancedMesh(new THREE.BoxGeometry(1.589,.14,1.589),
      new THREE.ShaderMaterial({
        vertexShader:`
          varying vec3 site, local;
          varying float value;
          void main(){
            vec4 p=instanceMatrix*vec4(position,1.);
            site=p.xyz;
            local=position;
            value=fract(sin(dot(instanceMatrix[3].xz,vec2(13.42,47.7)))*3521.);
            gl_Position=projectionMatrix*modelViewMatrix*p;
          }`,
        fragmentShader:`
          varying vec3 site, local;
          varying float value;
          void main(){
            vec3 dir=normalize(site-cameraPosition);
            float dist=distance(site,cameraPosition);
            float fresnel=pow(1.-abs(dir.y),5.);
            vec3 c=mix(vec3(.023,.068,.125),vec3(.04,.17,.25),value*.68);
            c+=vec3(.035,.28,.32)*fresnel;
            float edge=.7945-max(abs(local.x),abs(local.z));
            float rim=1.-smoothstep(.003,.003+fwidth(edge),edge);
            c+=vec3(.13,.48,.48)*rim*.42;
            c+=vec3(.11,.54,.51)*exp(-length(site.xz)*.67);
            c+=vec3(.055,.12,.135)*pow(max(0.,sin(dir.x*21.+dir.z*6.)),6.)*fresnel;
            c=mix(c,vec3(.49,.83,.82),smoothstep(8.,49.,dist));
            gl_FragColor=vec4(c,1.);
          }`,
      }), 81*81);
    const matrix = new THREE.Matrix4();
    let count=0;
    for(let i=-40;i<=40;i++) for(let j=-40;j<=40;j++) {
      const rise = Math.min(1,Math.hypot(i,j)*.12)*Math.pow(random(),8)*.043;
      floor.setMatrixAt(count++,matrix.makeTranslation(i*1.6,-2.85+rise,j*1.6));
    }
    this.space.add(floor);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(165,165,48,48),new THREE.ShaderMaterial({
      vertexShader:`
        varying float haze;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          haze=smoothstep(8.,49.,length(p.xyz));
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`
        varying float haze;
        void main(){gl_FragColor=vec4(mix(vec3(.07,.35,.39),vec3(.49,.83,.82),haze),1.);}
      `,
    }));
    under.rotation.x=-Math.PI/2;
    under.position.y=-3.08;
    this.space.add(under);

    // Broken, suspended arcs of translucent squares. They sit at several
    // depths, so the nearer fragments move faster during a camera orbit.
    const sites: THREE.Matrix4[]=[];
    const pose=new THREE.Object3D();
    for(let i=0;i<1750;i++){
      const a=random()*Math.PI*2;
      const r=11+random()*63;
      const height=(.12+.28*Math.sin(3*a-.45)+.1*Math.sin(7*a))*r;
      const y=(i<1000?height:0)+(random()-.5)*r*(i<1000?.23:1.35);
      if(y < -2.4 || Math.abs(Math.sin(a))<.28 && Math.cos(a)>0 && y<r*.52) continue;
      pose.position.set(r*Math.sin(a),y,-r*Math.cos(a));
      pose.rotation.set(random()*.52,a,(random()-.5)*.45);
      const size=.08+Math.pow(random(),5)*1.68;
      pose.scale.set(size,size,size*(.035+random()*.24));
      pose.updateMatrix();
      sites.push(pose.matrix.clone());
    }
    const shards=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`
        varying vec3 local;
        varying float light,alpha;
        void main(){
          vec4 p=instanceMatrix*vec4(position,1.);
          local=position;
          light=.45+.45*normal.y+.18*normal.x+.12*normal.z;
          alpha=.1+.68*fract(instanceMatrix[3].x*12.7);
          alpha*=smoothstep(-.04,.18,normalize(p.xyz-cameraPosition).y);
          gl_Position=projectionMatrix*modelViewMatrix*p;
        }`,
      fragmentShader:`
        varying vec3 local;
        varying float light,alpha;
        void main(){
          float rim=smoothstep(.43,.5,max(abs(local.x),abs(local.y)));
          vec3 c=mix(vec3(.05,.45,.65),vec3(.58,1.,.92),light+rim*.28);
          gl_FragColor=vec4(c,alpha*(.23+.48*rim));
        }`,
    }),sites.length);
    sites.forEach((m,i)=>shards.setMatrixAt(i,m));
    this.space.add(shards);

    const dust=new THREE.BufferGeometry();
    const points: number[]=[], sparks: number[]=[];
    for(let i=0;i<3800;i++) (i%13===0?sparks:points).push((random()-.5)*100,random()*38-2,(random()-.5)*100);
    const embers = new THREE.BufferGeometry();
    embers.setAttribute("position",new THREE.Float32BufferAttribute(sparks,3));
    this.space.add(new THREE.Points(embers,new THREE.PointsMaterial({
      size:.128,color:0xffad74,transparent:true,opacity:.92,blending:THREE.AdditiveBlending,depthWrite:false,
    })));
    dust.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
    this.space.add(new THREE.Points(dust,new THREE.PointsMaterial({
      size:.072,color:0x85f7eb,transparent:true,opacity:.78,blending:THREE.AdditiveBlending,depthWrite:false,
    })));
  }

  follow(view: StudioCamera) {
    const offset = new THREE.Vector3(...view.eye).sub(new THREE.Vector3(...view.target));
    const yaw = Math.atan2(offset.x,offset.z);
    const delta = yaw-(this.yaw ?? yaw);
    this.yaw = yaw;
    this.target.x += Math.atan2(Math.sin(delta),Math.cos(delta));
    this.target.y = THREE.MathUtils.clamp(Math.atan2(offset.y,Math.hypot(offset.x,offset.z))*.33,-.35,.48);
    this.schedule();
  }

  reset() {
    this.yaw = undefined;
    this.target.set(0,0);
    this.schedule();
  }

  private readonly pointer = (event: PointerEvent) => {
    if (this.yaw !== undefined || this.motion.matches) return;
    this.target.set((event.clientX/innerWidth-.5)*.13,(.5-event.clientY/innerHeight)*.075);
    this.schedule();
  };

  private readonly resize = () => {
    const {clientWidth:w,clientHeight:h} = this.canvas;
    if (!h || !w) return;
    this.camera.aspect=w/h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w,h,false);
    this.schedule();
  };

  private schedule() {
    if (!this.frame) this.frame=requestAnimationFrame(this.draw);
  }

  private readonly draw = () => {
    this.frame=0;
    this.angle.lerp(this.target,this.motion.matches?1:.16);
    if (this.angle.distanceToSquared(this.target)>.000001) this.schedule();
    const pitch=-.176+this.angle.y*.32;
    this.camera.position.setFromSphericalCoords(7,Math.PI/2-pitch,this.angle.x);
    this.camera.lookAt(0,0,0);
    this.renderer.render(this.space,this.camera);
  };

  dispose() {
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    window.removeEventListener("pointermove",this.pointer);
    for(const node of this.space.children) if(node instanceof THREE.Mesh || node instanceof THREE.Points) {
      if (node instanceof THREE.InstancedMesh) node.dispose();
      node.geometry.dispose();
      node.material.dispose();
    }
    this.renderer.dispose();
  }
}

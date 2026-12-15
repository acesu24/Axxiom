import {T,V,bars,ramp,solid,PI} from './stage.mjs'

export function bridge(){
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(50,16/9,.07,420)
  scene.fog=new T.FogExp2(0x637985,.019)
  const sun=new T.DirectionalLight(0xffc591,3.5)
  sun.position.set(12,10,-18)
  scene.add(sun,new T.HemisphereLight(0xaad6ef,0x203f60,1.4))
  const time={value:0}
  const sky=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{time},
    vertexShader:`varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    varying vec3 ray;uniform float time;
    float noise(vec2 p){return fract(sin(dot(p,vec2(18.759,45.69)))*43758.54);}
    float n(vec2 p){
      vec2 c=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(noise(c),noise(c+vec2(1.,0.)),f.x),mix(noise(c+vec2(0.,1.)),noise(c+1.),f.x),f.y);
    }
    void main(){
      vec3 v=normalize(ray);
      float h=max(0.,v.y);
      vec3 light=normalize(vec3(.355,.082,-1.));
      float d=distance(v,light);
      vec3 col=mix(vec3(.27,.48,.61),vec3(.006,.038,.105),1.-exp(-6.2*h));
      vec2 cloud=v.xz/(.028+h)*vec2(1.,4.)+vec2(time*.042,0.);
      float haze=n(cloud)*.55+n(cloud*2.4)*.28+n(cloud*6.)*.17;
      col+=vec3(.32,.31,.37)*smoothstep(.46,.87,haze)*smoothstep(.02,.2,h)*exp(-h*3.3);
      col+=vec3(.93,.32,.085)*exp(-d*4.8);
      col+=vec3(1.,.75,.35)*(1.-smoothstep(.029,.031,d)+.32*exp(-d*18.));
      float ridge=.012+.017*n(v.xz*15.)+.009*n(v.xz*38.);
      col=mix(col,vec3(.095,.165,.22),1.-smoothstep(ridge-.001,ridge+.001,v.y));
      gl_FragColor=vec4(col,1.);
    }`})
  const skyDome=solid(scene,new T.SphereGeometry(280,48,32),sky,0,0,0)
  skyDome.renderOrder=-5
  const sea=new T.ShaderMaterial({uniforms:{time},vertexShader:`
    varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:`
    uniform float time;varying vec3 p;
    void main(){
      vec3 r=normalize(p-cameraPosition);
      float depth=length(p-cameraPosition);
      float ripple=sin(p.z*5.+p.x*.5+sin(p.x*.8+time)+time*2.)*.6+sin(12.*p.z+2.*p.x-time)*.3;
      float strip=exp(-abs(r.x-.334+.055*ripple)*14.);
      vec3 c=vec3(.008,.062,.095)*(1.+.21*ripple);
      c+=vec3(1.,.49,.16)*strip*(.14+pow(max(0.,.4+ripple*.8),5.));
      c=mix(c,vec3(.15,.245,.31),smoothstep(15.,165.,depth));
      gl_FragColor=vec4(c,1.);
    }`})
  solid(scene,new T.PlaneGeometry(460,460),sea,0,-4,-46).rotation.x=-PI/2
  const {beam,build}=bars(scene)
  const metal=new T.MeshPhongMaterial({color:0x253b51,shininess:52})
  const shell=new T.MeshPhongMaterial({color:0x92a9ae,shininess:55})
  const cable=new T.MeshPhongMaterial({color:0xb3d2d8})
  const ice=new T.MeshBasicMaterial({color:0x6dffff})
  const amber=new T.MeshBasicMaterial({color:0xffaf4a})
  beam(V(0,-.32,35),V(0,-.32,-158),8,.58,metal)
  const runners=[]
  for(const s of [-1,1]){
    beam(V(4*s,-.04,35),V(4*s,-.04,-150),.25,.35,shell)
    for(const x of [2.8,3.89])beam(V(s*x,.02,35),V(s*x,.02,-150),.055,.05,ice)
    for(let z=30;z>-135;z-=3)beam(V(s*1.3,0,z),V(s*1.3,0,z-1),.07,.02,shell)
    for(let j=0;j<6;j++){
      const strip=solid(scene,new T.BoxGeometry(.105,.055,6+j),j%2?ice:amber,s*(1.62+j*.16),.109,0)
      runners.push({strip,j,s})
    }
  }
  for(let z=0;z>=-136;z-=34){
    beam(V(-5,-.8,z),V(5,-.8,z),1.05,.85,metal)
    for(const s of [-1,1]){
      const apex=V(.04*s,15,z),foot=V(5*s,-.65,z)
      beam(foot,apex,.69,.78,shell)
      beam(V(s*4.64,-.55,z+.42),V(s*.05,14.02,z+.42),.064,.063,ice)
      beam(V(s*4.6,-4,z),V(s*4.6,-.9,z),1.12,1.32,metal)
      for(let j=1;j<=12;j++){
        const top=foot.clone().lerp(apex,.35+j*.047)
        for(const dir of [1,-1]){
          const bottom=V(3.96*s,0,z+dir*(1+j*1.28))
          beam(top,bottom,.043,.043,cable)
          if(j%3===0)beam(top,bottom,.055,.055,amber)
        }
      }
    }
    beam(V(-1.68,10,z),V(1.68,10,z),.34,.32,shell)
    beam(V(-1.68,9.82,z+.18),V(1.68,9.82,z+.18),.07,.06,amber)
  }
  build()
  return {scene,camera,bloom:.30,at(t){
    time.value=t
    const arc=ramp(t,0,3.46), settle=ramp(t,4.25,7.8)
    const travel=t<4.25?t*7.25:30.8125+10.5*(1-Math.exp(-(t-4.25)*.69))
    camera.position.set(-15*(1-arc),4.25-2.96*arc+2.06*settle,24-travel)
    const target=V(.4*(1-arc),4+2.56*settle,-4-travel*.78)
    camera.lookAt(target)
    camera.rotateZ(-.13*Math.sin(PI*arc))
    camera.fov=56-6*settle;camera.updateProjectionMatrix()
    skyDome.position.copy(camera.position)
    for(const {strip,j,s} of runners)strip.position.z=32-((t*(15+j*1.2)+j*17+(s+1)*6)%106)
  }}
}

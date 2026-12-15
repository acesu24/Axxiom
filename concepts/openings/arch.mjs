import {T,V,PI,solid,stroke,ramp} from './stage.mjs'
export function arch(){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-9,9,5.0625,-5.0625,.1,90)
  scene.background=new T.Color(0xfff9e9)
  scene.fog=new T.Fog(0xfffaef,26,47)
  const sun=new T.DirectionalLight(0xffecd2,2.1)
  sun.position.set(-8,14,7)
  scene.add(sun,new T.HemisphereLight(0xfffdfa,0xc1d2ed,1.92))
  const ink=0x16345a, red=0xc35832
  const page=new T.Group()
  scene.add(page)
  const start=2.72, inner=2.97,outer=3.79
  const trace=(a,b,c=ink,f=.22)=>stroke(page,[V(...a),V(...b)],c,f)
  for(let i=-64;i<=64;i++){
    const major=i%5===0
    trace([i*.5,0,32],[i*.5,0,-32],ink,major?.16:.055)
    trace([-32,0,.5*i],[32,0,.5*i],ink,major?.16:.055)
  }
  const drawing=new T.Group()
  scene.add(drawing)
  const path=(r,a,b,c,opacity=1)=>{
    const pts=Array.from({length:91},(_,i)=>{
      const phi=a+(b-a)*i/90
      return V(r*Math.cos(phi),start+r*Math.sin(phi),.59)
    })
    return stroke(drawing,pts,c,opacity)
  }
  for(const r of [inner,outer,outer+.16,outer+.77])path(r,-.18,PI+.18,ink,r===outer?.8:.39)
  const measure=path(outer+.49,.04,PI-.04,red,.94)
  const guide=(p,q,c=ink,f=.45)=>stroke(drawing,[V(...p,.59),V(...q,.59)],c,f)
  for(let j=0;j<=17;j++){
    const a=PI*j/17
    guide([0,start],[4.95*Math.cos(a),start+4.95*Math.sin(a)],ink,.24)
  }
  for(let j=0;j<=100;j++){
    const a=PI*j/100
    const p=r=>[r*Math.cos(a),start+r*Math.sin(a)]
    guide(p(4.55),p(j%5?4.65:4.8),ink,.6)
  }
  for(const s of [-1,1]){
    for(const x of [inner,outer])guide([s*x,-.85],[s*x,8.1])
    guide([s*inner,0],[s*outer,0])
  }
  guide([-11,start],[11,start],red,.75)
  guide([0,-1],[0,8.7],red,.76)
  guide([-7,0],[7,0])
  path(.17,0,2*PI,red,.92)
  const needle=guide([0,0],[outer+.49,0],red,.94)
  needle.position.set(0,start,0)
  const tip=solid(drawing,new T.SphereGeometry(.074,18,10),new T.MeshBasicMaterial({color:red}),0,0,.605)
  const stone=[0xeee6d4,0xe2dac6,0xf3ecde,0xd9d3c6].map(color=>new T.MeshStandardMaterial({color,roughness:.92}))
  const brass=new T.MeshStandardMaterial({color:0xe48431,metalness:.16,roughness:.66})
  const edge=new T.LineBasicMaterial({color:ink,transparent:true,opacity:.84})
  const parts=[]
  function part(geo,x,y,z,delay,dir,key=false){
    const m=solid(scene,geo,key?brass:stone[parts.length%4],x,y,z)
    m.add(new T.LineSegments(new T.EdgesGeometry(geo,30),edge))
    parts.push({m,origin:V(x,y,z),delay,dir,key})
  }
  for(const s of [-1,1]){
    for(let j=0;j<4;j++)part(new T.BoxGeometry(j===0?1.27:.9,.65,1.34),s*3.38,.34+j*.68,0,.94+j*.12,V(s*1.2,-2,0))
    for(let i=0;i<=8;i++){
      if(i===8&&s===-1)continue
      const a=PI/17*(s===1?i:16-i)
      const a0=a+.003,a1=a+PI/17-.003
      const shape=new T.Shape()
      ;[[inner,a0],[outer,a0],[outer,a1],[inner,a1]].forEach(([r,v],j)=>{
        shape[j?'lineTo':'moveTo'](r*Math.cos(v),r*Math.sin(v))
      })
      shape.closePath()
      const wedge=new T.ExtrudeGeometry(shape,{depth:1.21,bevelSize:.013,bevelThickness:.02,bevelSegments:1})
      const v=a+PI/34
      part(wedge,0,start,-.605,i===8?4.02:1.49+i*.258,V(Math.cos(v)*2.3,Math.sin(v)*2.3,s*1.36),i===8)
    }
    const shadow=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{a:{value:0}},
      vertexShader:'varying vec2 v; void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec2 v;uniform float a;void main(){gl_FragColor=vec4(.067,.102,.16,a*exp(-dot(v,v)*18.));}'})
    solid(scene,new T.PlaneGeometry(4.1,4.5),shadow,s*3.38,.008,0).rotation.x=-PI/2
  }
  const guides=drawing.children.filter(l=>l.isLine).map(l=>[l,l.material.opacity])
  const silhouettes=[]
  for(const {m} of parts){
    const shade=solid(scene,m.geometry,new T.MeshBasicMaterial({color:ink,transparent:true,depthWrite:false,side:T.DoubleSide}),0,0,0)
    shade.matrixAutoUpdate=false
    silhouettes.push({shade,m})
  }
  const project=new T.Matrix4().set(1,.66,0,0, 0,0,0,.005, 0,-.52,1,0, 0,0,0,1)
  return {scene,camera,paper:1,bloom:0,at(t){
    const fold=ramp(t,.32,3.65),seat=ramp(t,4,5.26),end=ramp(t,5.1,7.85)
    drawing.rotation.x=-PI/2*(1-fold)
    drawing.position.y=-.57*(1-fold)
    const sweep=ramp(t,0,1.87)
    const phi=.04+sweep*(PI-.08)
    needle.rotation.z=phi
    tip.position.set((outer+.49)*Math.cos(phi),start+(outer+.49)*Math.sin(phi),.605)
    tip.visible=t<2.25
    measure.geometry.setDrawRange(0,Math.round(91*sweep))
    for(const [l,alpha] of guides)l.material.opacity=alpha*(1-(l===needle?ramp(t,1.87,2.25):.96*ramp(t,3.7,5.4)))
    for(const {m,origin,delay,dir,key} of parts){
      const p=key?seat:ramp(t,delay,delay+.94)
      const k=1-p
      m.visible=p>0
      m.position.copy(origin).addScaledVector(dir,k)
      if(key)m.position.y+=k*1.23
      m.scale.set(p,p,p)
      if(!key&&origin.y===start){
        m.scale.set(1,1,p)
        m.rotation.z=.085*k*dir.z
      }
      if(key)m.scale.set(1,1,p)
    }
    for(const {shade,m} of silhouettes){
      m.updateMatrix()
      shade.visible=m.visible
      shade.matrix.multiplyMatrices(project,m.matrix)
      shade.matrixWorldNeedsUpdate=true
      shade.material.opacity=.048*(1-.73*end)
    }
    for(const m of scene.children)if(m.material?.uniforms?.a)m.material.uniforms.a.value=.55*ramp(t,1,2)
    const yaw=.26+.44*Math.sin(PI*fold)-.26*end
    const pitch=1.405-1.01*fold-.34*end
    const center=V(0,3.17*fold,-2.95*(1-fold))
    camera.position.copy(center).add(V(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(22))
    camera.lookAt(center)
    camera.zoom=1.12-.12*fold+.26*end-.23*Math.sin(PI*fold)
    camera.updateProjectionMatrix()
  }}
}

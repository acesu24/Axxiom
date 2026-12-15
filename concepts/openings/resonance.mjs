import {T,PI,V,ramp} from './stage.mjs'

export function resonance(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(40,16/9,.1,100)
  scene.background=new T.Color(0x09051d)
  const clock={value:0}
  const start=[],seed=[]
  for(let lane=0;lane<87;lane++)for(let i=0;i<376;i++){
    start.push(i/376,lane/86,0,(i+1)/376,lane/86,0)
  }
  for(let i=0;i<4300;i++)seed.push((i*.6180339)%1,(i*.17413)%1,1)
  const shader=`
  uniform float t; varying vec3 col; varying float alpha;
  const float tau=6.28318530718;
  void main(){
    float spark=position.z, p=position.x, v=position.y, h=v-.5;
    float a=(p-.5)*tau;
    float bend=smoothstep(1.75,5.75,t);
    float settle=smoothstep(5.3,7.7,t);
    float th=h*4.85+3.*a+t*1.22;
    float rr=.38+.21*sin(a*2.+t*1.2);
    vec3 loop=vec3(3.75*sin(a),1.94*sin(2.*a),1.25*cos(a));
    vec3 tangent=normalize(vec3(3.75*cos(a),3.88*cos(2.*a),-1.25*sin(a)));
    vec3 n=normalize(cross(tangent,vec3(0.,0.,1.)));
    vec3 q=normalize(cross(tangent,n));
    loop+=rr*(n*cos(th)+q*sin(th))*(1.+.38*h);
    float attack=exp(-pow(abs(a-(t*2.75-3.5)),2.));
    vec3 stringPos=vec3(3.8*a,(.34+1.4*attack)*sin(3.4*a-3.*t+h*3.)+.7*h,
        1.05*sin(2.3*a+t+2.*h)+1.65*h);
    vec3 pos=mix(stringPos,loop,bend);
    float arc=sin(3.14159265*bend);
    pos.z+=2.05*arc*sin(2.*a+t);
    pos.y+=arc*1.12*cos(2.*a-t);
    pos.y+=settle*.47;
    float glint=pow(.5+.5*cos(a*3.-3.6*t+h*4.),16.);
    float focus=exp(-.4*pow(abs(pos.z),2.));
    float hue=.5+.5*sin(a+t*.32+h*.8);
    col=mix(vec3(.035,.21,.90),vec3(.96,.108,.47),hue);
    col=mix(col,vec3(.16,.95,.98),pow(1.-hue,2.));
    col+=glint*vec3(.56,.53,.38);
    alpha=(.16+.38*focus)*(.28+.58*glint+.23*pow(.5+.5*cos(v*37.),5.));
    if(spark>.5){
      float grain=fract(sin(p*2424.+h*41.)*2382.);
      pos+=(grain*grain)*(n*sin(t+p*45.)+q*cos(p*645.+t))*(.16+1.7*grain);
      alpha=.15+.75*glint;
      col+=grain*.4;
    }
    vec4 eye=modelViewMatrix*vec4(pos,1.);
    gl_Position=projectionMatrix*eye;
    gl_PointSize=1.+2.9*glint;
    alpha*=smoothstep(.5,4.,-eye.z);
  }`
  for(const [particles,positions] of [[false,start],[true,seed]]){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    const m=new T.ShaderMaterial({depthWrite:false,blending:T.AdditiveBlending,transparent:true,
      uniforms:{t:clock},vertexShader:shader,
      fragmentShader:'varying vec3 col;varying float alpha;void main(){gl_FragColor=vec4(col,alpha'+(particles?'*exp(-13.*dot(gl_PointCoord-.5,gl_PointCoord-.5))':'')+');}'})
    const obj=particles?new T.Points(g,m):new T.LineSegments(g,m)
    obj.frustumCulled=false
    scene.add(obj)
  }
  return {scene,camera,bloom:.86,at(t){
    clock.value=t
    const s=ramp(t,0,6.34)
    camera.position.set(-3.18*(1-s),1.52*(1-s),4.62+5.15*s)
    camera.lookAt(V(0,0,0))
    camera.rotateZ(.39*(1-s)-.5*Math.sin(PI*s))
  }}
}

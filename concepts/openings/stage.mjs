import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
export {T}
export const V=(...p)=>new T.Vector3(...p)
export const ramp=(x,a,b)=>T.MathUtils.smoothstep(x,a,b)
export const PI=Math.PI
export function solid(parent,geometry,material,...at){
  const mesh=new T.Mesh(geometry,material)
  mesh.position.set(...at)
  parent.add(mesh)
  return mesh
}
export function stroke(parent,points,color,opacity=1){
  const line=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({
    color,opacity,transparent:opacity<1,depthWrite:opacity===1
  }))
  parent.add(line)
  return line
}
export function bars(parent){
  const parts=new Map()
  return {
    beam(a,b,w,h,m){
      const dir=b.clone().sub(a)
      const g=new T.BoxGeometry(w,h,dir.length())
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,0,1),dir.normalize()))
      g.translate(...a.clone().lerp(b,.5).toArray())
      if(!parts.has(m))parts.set(m,[])
      parts.get(m).push(g)
    },
    build(){
      for(const [m,gs] of parts){
        solid(parent,mergeGeometries(gs),m,0,0,0)
        gs.forEach(g=>g.dispose())
      }
    }
  }
}

export function stage(canvas){
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:false})
  const frame=new T.WebGLRenderTarget(1,1,{samples:4,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const camera=new T.Camera()
  const screen=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{picture:{value:frame.texture},bloom:{value:0},paper:{value:0}},
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      varying vec2 v;
      uniform sampler2D picture;
      uniform float bloom,paper;
      void main(){
        vec3 c=texture2D(picture,v).rgb;
        vec3 a=textureLod(picture,v,2.).rgb;
        vec3 b=textureLod(picture,v,4.1).rgb;
        vec3 d=textureLod(picture,v,5.6).rgb;
        c+=bloom*(a*.44+b*.45+d*.36);
        vec2 q=(v-.5)*vec2(1.15,1.);
        c*=1.-dot(q,q)*mix(.61,.24,paper);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor.rgb+=(grain-.5)*mix(.018,.028,paper);
      }`
  }))
  screen.frustumCulled=false
  return (shot,t,w,h)=>{
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false)
    frame.setSize(w,h)
    shot.at(t)
    screen.material.uniforms.bloom.value=shot.bloom
    screen.material.uniforms.paper.value=shot.paper||0
    renderer.setRenderTarget(frame)
    renderer.render(shot.scene,shot.camera)
    renderer.setRenderTarget(null)
    renderer.render(screen,camera)
  }
}

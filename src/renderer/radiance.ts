import * as THREE from "three";

// A single linear-light pass gives points, lines and solids the same soft edge.
// No scene geometry, DOM text or pickable objects are introduced by the pass.
export class Radiance {
  private readonly target = new THREE.WebGLRenderTarget(1,1,{
    samples:4, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter,
  });
  private readonly camera = new THREE.Camera();
  private readonly size = new THREE.Vector2();
  private readonly screen = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    depthTest:false, depthWrite:false,
    uniforms:{ picture:{value:this.target.texture} },
    vertexShader:`
      varying vec2 v;
      void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 v;
      uniform sampler2D picture;
      void main(){
        vec4 src=textureLod(picture,v,0.);
        vec3 nearLight=textureLod(picture,v,1.75).rgb;
        vec3 farLight=textureLod(picture,v,3.9).rgb;
        vec3 glow=.39*nearLight+.34*farLight;
        float weight=max(glow.r,max(glow.g,glow.b));
        // Convert the surface to display space before premultiplying. The
        // halo is additive, so it can light the horizon outside the silhouette.
        vec3 col=src.rgb/max(.0001,src.a);
        gl_FragColor=vec4(col,src.a);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=src.a;
        gl_FragColor.rgb+=sqrt(glow)*(.26+.24*weight);
      }
    `,
  }));

  constructor() { this.screen.frustumCulled=false; }

  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    renderer.getDrawingBufferSize(this.size);
    this.target.setSize(this.size.x,this.size.y);
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    try { renderer.render(scene,camera); }
    finally { renderer.setRenderTarget(previous); }
    renderer.render(this.screen,this.camera);
  }

  dispose() {
    this.target.dispose();
    this.screen.geometry.dispose();
    this.screen.material.dispose();
  }
}

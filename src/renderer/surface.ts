import * as THREE from "three";
import type { Finish } from "../shared/studio";

// Derived display colors only. Authored swatches, opacity and measurements
// remain untouched. Preserve saturated hues used as legend categories.
export function lightColor(value: string, finish: Finish = "satin") {
  const color = new THREE.Color(value);
  const hsl = color.getHSL({h:0,s:0,l:0}, THREE.SRGBColorSpace);
  const cold = new THREE.Color("#55eedd");
  if (hsl.s < .16) return cold.lerp(new THREE.Color("#82baff"), .58).multiplyScalar(.52+hsl.l*.64);
  if (hsl.h > .42 && hsl.h < .64) {
    const blue = finish === "water" ? .82 : finish === "steel" ? .29 : (hsl.h-.42)*3;
    return cold.lerp(new THREE.Color("#449aff"),blue).lerp(color,.16);
  }
  if (hsl.h > .045 && hsl.h < .16) return new THREE.Color("#ffae58").lerp(color,.18);
  return color.setHSL(hsl.h,Math.max(.65,hsl.s),.63,THREE.SRGBColorSpace);
}

// All patterns are evaluated on the actual surfaces, including transient
// timeline meshes. The grid uses local axes, with derivative filtering at distance.
const fields: Record<Finish,string> = {
  satin: `energy += .028*grid + .22*stars;`,
  steel: `
    float band=abs(reflect(-eye,N).y);
    energy += .055 + .24*exp(-abs(band-.48)*16.) + .09*stars;
  `,
  concrete: `
    energy *= .68;
    energy += .032*grid + .42*stars;
    energy += .055*stroke(p.y*.25,.66);
  `,
  timber: `
    float deck = abs(localNormal.y)>.6 ? p.z : p.y;
    energy = .046+.22*rim+.21*stroke(deck*.52,.6)+.12*stars;
    energy += .15*stroke(p.x*.19,.55);
    tint = mix(tint,vec3(1.,.49,.12),.42);
  `,
  water: `
    // Level contours on vertical faces and a continuous depth field above.
    vec2 q=p.xz;
    float wave=.74*sin(q.x*.64+q.y*.28+phase)+.54*sin(q.x*.38-q.y*.8-phase*.73);
    float crest=stroke(.63*q.y+wave,.82);
    float top=smoothstep(.6,.95,abs(localNormal.y));
    float shore=stroke(p.y*1.9,.56);
    float glint=pow(.5+.5*sin(q.x*1.64+wave*3.+phase),4.);
    energy=.028+.08*rim+.065*stars;
    energy+=mix(.09*shore,.038+.018*wave+crest*(.22+.69*glint),top);
    tint=mix(tint,vec3(.035,1.,.88),top*(.22+.59*crest));
    tint=mix(tint,vec3(.018,.24,.94),.65*(1.-top));
  `,
  signal: `energy = .92 + .5*rim; tint = mix(tint,vec3(1.),.21);`,
};

// Both arrow components point along local +Y before their authored rotation.
const vectorLight = `
  float band = stroke(.24*p.y-phase*1.15,.78);
  energy = .16+.28*rim+.36*max(0.,dot(N,normalize(vec3(-.52,.74,.42))))+.38*band;
  tint=mix(tint,vec3(1.),.09*band);
`;

export function surface(geometry: THREE.BufferGeometry, cap: boolean, finish: Finish, arrow = false) {
  const material = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const phase = {value:0};
  material.userData.phase = phase;
  geometry.computeBoundingSphere();
  const pitch = Math.max(.0001,(geometry.boundingSphere?.radius ?? 1)/19);
  material.customProgramCacheKey = () => "axiom-" + (cap ? "cut" : arrow ? "arrow" : finish);
  material.onBeforeCompile = shader => {
    shader.uniforms.phase = phase;
    shader.uniforms.pitch = {value:pitch};
    const varyings = "varying vec3 site, localNormal, viewNormal, sight;\n";
    shader.vertexShader = varyings + shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      site=position;
      localNormal=normal;
      viewNormal=normalMatrix*normal;
      sight=-(modelViewMatrix*vec4(position,1.)).xyz;
    `);
    shader.fragmentShader = varyings + `
      uniform float pitch, phase;
      float stroke(float coord,float thickness) {
        float px=max(fwidth(coord),.0001);
        float d=abs(fract(coord+.5)-.5)/px;
        return (1.-smoothstep(.0,thickness+.5,d))*(1.-smoothstep(.19,.52,px));
      }
    ` + shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec3 eye=normalize(sight);
      vec3 N=normalize(viewNormal)*(gl_FrontFacing?1.:-1.);
      float rim=pow(max(0.,1.-abs(dot(N,eye))),2.6);
      vec3 p=site/pitch;
      vec3 w=abs(localNormal);
      vec2 plane=w.x>max(w.y,w.z)?p.yz:(w.y>w.z?p.xz:p.xy);
      float grid=max(stroke(plane.x,.45),stroke(plane.y,.45));
      vec2 cells=plane*2.;
      vec2 pixel=max(fwidth(cells),vec2(.0001));
      vec2 point=(fract(cells+.5)-.5)/pixel;
      float stars=exp(-dot(point,point)*1.24)*(1.-smoothstep(.26,.62,max(pixel.x,pixel.y)));
      vec3 tint=diffuseColor.rgb;
      float energy=.045+.18*max(0.,dot(N,normalize(vec3(-.4,.82,.32))))+.19*rim;
      ${cap ? `
        tint=vec3(1.,.41,.11);
        energy=.21+.48*stroke(plane.x+plane.y,.76)+.25*stars;
      ` : arrow ? vectorLight : fields[finish]}
      outgoingLight = vec3(.002,.009,.023)+tint*energy+vec3(.012,.028,.048)*rim;
      #include <opaque_fragment>
    `);
  };
  return material;
}

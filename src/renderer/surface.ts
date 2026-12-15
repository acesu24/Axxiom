import * as THREE from "three";
import { AXIOM_THEMES, type AxiomTheme } from "./themes.js";
import type { Finish } from "../shared/studio.js";

// Derived display colors only. Authored swatches, opacity and measurements
// remain untouched. Preserve saturated hues used as legend categories.
export function lightColor(value: string, finish: Finish = "satin", theme:AxiomTheme=AXIOM_THEMES.cyan) {
  const color = new THREE.Color(value);
  const hsl = color.getHSL({h:0,s:0,l:0}, THREE.SRGBColorSpace);
  if(theme.id!=="cyan"){
    const main=new THREE.Color(theme.teal);
    const accent=new THREE.Color(theme.amber);
    const shade=new THREE.Color().setRGB(...theme.globeDeep,THREE.SRGBColorSpace);
    // Water and authored category colors retain their identity. The usual
    // drafting neutrals, cyan steel and warm load markers take the palette.
    if(finish==="water")return new THREE.Color("#369cfa").lerp(main,.26);
    if(hsl.s<.16)return main.lerp(shade,.48).multiplyScalar(.48+.63*hsl.l);
    if(hsl.h>=.42 && hsl.h<.65)return main.lerp(shade,Math.min(.8,(hsl.h-.42)*3.6));
    if(hsl.h>.045 && hsl.h<.16)return accent.lerp(color,.1);
    return color.lerp(main,.1);
  }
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
  satin: `
    energy += .026*grid + .075*stars + .18*spec + .09*sky;
    energy += sweep*(.042+.21*stars+.07*grid);
  `,
  steel: `
    float band=abs(reflect(-eye,N).y);
    float brushed=exp(-abs(band-.48-.045*sin(.58*phase+p.y*.12))*16.);
    energy += .06 + .31*brushed + .28*pow(max(0.,dot(N,H)),36.) + .085*sky;
    tint=mix(tint,vec3(.77,.94,1.),.15+.22*brushed);
  `,
  concrete: `
    energy *= .72;
    float seams=max(stroke(plane.x*.125,.75),stroke(plane.y*.25,.75));
    energy += .012*grid + .08*stars + .05*seams + sweep*(.04+.12*stars);
    tint=mix(tint,vec3(.45,.68,.79),.16);
  `,
  timber: `
    float deck = abs(localNormal.y)>.6 ? p.z : p.y;
    float grain=deck+.11*sin(p.x*.48+deck*.7)+.05*sin(p.x*.86);
    energy = (.055+.24*keyDiff+.22*rim+.14*stroke(deck*.52,.6))*hemi;
    energy += .046*stroke(grain*2.,.5)+.10*spec+.05*sweep;
    tint = mix(tint,vec3(1.,.49,.14),.36);
  `,
  water: `
    // Level contours on vertical faces and a continuous depth field above.
    vec2 q=p.xz;
    float wave=.74*sin(q.x*.64+q.y*.28+phase)+.54*sin(q.x*.38-q.y*.8-phase*.73);
    float crest=stroke(.63*q.y+wave,.82);
    float top=smoothstep(.6,.95,abs(localNormal.y));
    float shore=stroke(p.y*.35,.5);
    float glint=pow(.5+.5*sin(q.x*1.64+wave*3.+phase),4.);
    float depth=smoothstep(-14.,12.,p.y);
    float caustic=sin(p.x*.81+p.z*.6+wave+phase*.37)+sin(p.y*.83+wave*.9-phase*.6);
    float pool=exp(-abs(caustic)*6.);
    energy=.045+.16*rim+.105*depth+.07*pool;
    energy+=mix(.038*shore,.07+.028*wave+crest*(.20+.42*glint),top);
    tint=mix(vec3(.018,.22,.85),tint,.23+.55*depth);
    tint=mix(tint,vec3(.035,1.,.88),top*(.33+.49*crest)+.12*pool);
  `,
  signal: `energy = .66 + .36*rim + .17*keyDiff + .15*sweep; tint = mix(tint,vec3(1.),.16);`,
};

// Keep the light along the vector axis. A single broad glint travels out
// toward the tip. Its position freezes when reduced motion is requested.
const vectorLight = `
  float axial=clamp(.5+p.y/38.,0.,1.);
  float gleam=exp(-65.*pow(abs(axial+0.35-1.7*fract(.54*phase)),2.));
  float core=pow(abs(dot(N,eye)),8.);
  energy=.48+.34*core+.14*axial+.28*gleam;
  tint=mix(tint,vec3(1.),.38*core+.20*gleam);
`;
const tipLight = `
  float ridge=pow(abs(dot(N,eye)),5.);
  energy=.44+.44*keyDiff+.26*ridge+.25*rim;
  tint=mix(tint,vec3(1.),.12+.32*ridge);
`;

export function surface(geometry: THREE.BufferGeometry, cap: boolean, finish: Finish, arrow = false) {
  const material = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const phase = {value:0};
  material.userData.phase = phase;
  geometry.computeBoundingSphere();
  const pitch = Math.max(.0001,(geometry.boundingSphere?.radius ?? 1)/19);
  const tip=arrow && geometry.userData.vectorTip;
  material.customProgramCacheKey = () => "axiom-" + (cap ? "cut" : tip ? "vector-tip" : arrow ? "arrow" : finish);
  material.onBeforeCompile = shader => {
    shader.uniforms.phase = phase;
    shader.uniforms.pitch = {value:pitch};
    const varyings = "varying vec3 site, localNormal, viewNormal, worldNormal, sight;\n";
    shader.vertexShader = varyings + shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      site=position;
      localNormal=normal;
      viewNormal=normalMatrix*normal;
      worldNormal=normalize(mat3(modelMatrix)*normal);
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
      vec3 WN=normalize(worldNormal)*(gl_FrontFacing?1.:-1.);
      float rim=pow(max(0.,1.-abs(dot(N,eye))),2.5);
      vec3 keyDir=normalize(vec3(-.44,.82,.36));
      vec3 fillDir=normalize(vec3(.56,-.26,-.42));
      float keyDiff=max(0.,dot(N,keyDir));
      float fillDiff=max(0.,dot(N,fillDir));
      vec3 H=normalize(keyDir+eye);
      float spec=pow(max(0.,dot(N,H)),20.);
      float hemi=mix(.66,1.12,.5+.5*clamp(WN.y,-1.,1.));
      vec3 p=site/pitch;
      float sky=.5+.5*cos(3.*reflect(-eye,N).y+p.y*.085-.54*phase);
      float sweep=pow(max(0.,cos(.116*p.x+.078*p.y+.054*p.z-.69*phase)),18.);
      vec3 w=abs(localNormal);
      vec2 plane=w.x>max(w.y,w.z)?p.yz:(w.y>w.z?p.xz:p.xy);
      float grid=max(stroke(plane.x,.45),stroke(plane.y,.45));
      vec2 cells=plane*2.;
      vec2 pixel=max(fwidth(cells),vec2(.0001));
      vec2 point=(fract(cells+.5)-.5)/pixel;
      float stars=exp(-dot(point,point)*1.24)*(1.-smoothstep(.26,.62,max(pixel.x,pixel.y)));
      vec3 tint=diffuseColor.rgb;
      float energy=(.055+.22*keyDiff+.075*fillDiff+.20*rim)*hemi;
      ${cap ? `
        tint=diffuseColor.rgb;
        energy=(.21+.36*stroke((plane.x+plane.y)*.64,.72)+.08*sweep)*hemi;
      ` : tip ? tipLight : arrow ? vectorLight : fields[finish]}
      outgoingLight = vec3(.002,.008,.020)+tint*energy+vec3(.018,.042,.064)*rim;
      #include <opaque_fragment>
    `);
  };
  return material;
}

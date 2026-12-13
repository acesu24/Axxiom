import { interpolateModel } from "./parameters.js";
import { validateStage } from "./studio-engine.js";
import { Color, Euler, Quaternion, Vector3 } from "three";
import { createStudioGraph, hasAnchoredPosition } from "./studio-graph.js";
import { isCuttable, studioCutNormal, studioCutRange } from "./studio-solids.js";
import type { StudioCue, StudioGeometry, StudioCamera, StudioCut, StudioObject, StudioScene, StudioStage, Vec3 } from "./studio.js";

export function studioCueTimes(scene: StudioScene) {
  let time = 0;
  return (scene.timeline ?? []).map((cue, index) => {
    if (index > 0) time += cue.durationMs;
    return time;
  });
}

export function studioTimelineDuration(scene: StudioScene) {
  return studioCueTimes(scene).at(-1) ?? 0;
}

function mix(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

function vector(from: Vec3, to: Vec3, amount: number): Vec3 {
  return [mix(from[0], to[0], amount), mix(from[1], to[1], amount), mix(from[2], to[2], amount)];
}

function rotation(from: Vec3, to: Vec3, amount: number): Vec3 {
  if (from === to || from.every((value, index) => value === to[index])) return from;
  const previous = new Quaternion().setFromEuler(new Euler(...from, "XYZ"));
  const next = new Quaternion().setFromEuler(new Euler(...to, "XYZ"));
  const pose = new Euler().setFromQuaternion(previous.slerp(next, amount), "XYZ");
  return [pose.x, pose.y, pose.z];
}

function camera(from: StudioCamera, to: StudioCamera, amount: number): StudioCamera {
  const target = vector(from.target, to.target, amount);
  const start = new Vector3(...from.eye).sub(new Vector3(...from.target));
  const end = new Vector3(...to.eye).sub(new Vector3(...to.target));
  const radius = mix(start.length(), end.length(), amount);
  const turn = new Quaternion().setFromUnitVectors(start.normalize(), end.normalize());
  const eye = start.applyQuaternion(new Quaternion().slerp(turn, amount))
    .multiplyScalar(radius).add(new Vector3(...target)).toArray();
  return { eye, target };
}

function cut(from: StudioObject, to: StudioObject, amount: number): StudioCut | null {
  const shape = from.cut ?? to.cut;
  if (!shape || !isCuttable(from.geometry)) return from.cut;
  if (JSON.stringify(from.geometry) !== JSON.stringify(to.geometry)) return from.cut;
  if (from.cut && to.cut) {
    const a = studioCutNormal(from.cut);
    const b = studioCutNormal(to.cut);
    if (from.cut.keep !== to.cut.keep || a.some((value, index) => Math.abs(value - b[index]) > 1e-9)) return from.cut;
  }
  const [start, end] = studioCutRange(from.geometry, shape);
  const edge = shape.keep === "positive" ? start : end;
  return { ...shape, offset: mix(from.cut?.offset ?? edge, to.cut?.offset ?? edge, amount) };
}

type Tracks = NonNullable<StudioCue["tracks"]>;
type Track = Tracks[number];

function progress(t: number, track?: Track) {
  const [start,end] = track?.window ?? [0,1];
  const u = Math.max(0,Math.min(1,(t-start)/(end-start)));
  if (!track?.easing) return u;
  const [a,b] = track.easing;
  return 3*(1-u)*(1-u)*u*a + 3*(1-u)*u*u*b + u*u*u;
}

function location(a: Vec3, b: Vec3, t: number, track?: Track): Vec3 {
  if (!track?.handles) return vector(a,b,t);
  const [p,q] = track.handles;
  const mid = vector(p,q,t);
  return vector(vector(vector(a,p,t),mid,t),vector(mid,vector(q,b,t),t),t);
}

function orientation(a: Vec3, b: Vec3, t: number, track?: Track): Vec3 {
  const base = rotation(a,b,t);
  if (!track?.spin) return base;
  const axis = new Vector3();
  axis[track.spin.axis] = 1;
  const extra = new Quaternion().setFromAxisAngle(axis,t*2*Math.PI*track.spin.turns);
  const pose = new Euler().setFromQuaternion(new Quaternion().setFromEuler(new Euler(...base)).multiply(extra));
  return [pose.x,pose.y,pose.z];
}

// Match controls by index. Never blend incompatible profiles, units or plot axes.
function shape(a: StudioGeometry, b: StudioGeometry, t: number): StudioGeometry {
  if (a.kind === "generated" && b.kind === "generated" &&
      JSON.stringify(a.recipe) === JSON.stringify(b.recipe) && a.args?.length === b.args?.length) {
    return {...a,bend:mix(a.bend??0,b.bend??0,t),twist:mix(a.twist??0,b.twist??0,t),
      args:a.args?.map((value,i)=>mix(value,b.args![i],t))};
  }
  if (a.kind === "mesh" && b.kind === "mesh" && a.vertices.length === b.vertices.length
      && JSON.stringify(a.faces) === JSON.stringify(b.faces))
    return { ...a, vertices: a.vertices.map((p,i) => vector(p,b.vertices[i],t)) };
  if (a.kind === "sweep" && b.kind === "sweep" && a.stations.length === b.stations.length
      && (a.stations[0].bore === undefined) === (b.stations[0].bore === undefined)) {
    const stations = a.stations.map((p,i) => {
      const q = b.stations[i];
      return { center: vector(p.center,q.center,t), radius: mix(p.radius,q.radius,t),
        ...(p.bore && q.bore ? { bore: mix(p.bore,q.bore,t) } : {}) };
    });
    return { ...a, stations };
  }
  if (a.kind === "box" && b.kind === "box") return {...a,size: vector(a.size,b.size,t)};
  if (a.kind === "cylinder" && b.kind === "cylinder")
    return {...a,radius: mix(a.radius,b.radius,t),length: mix(a.length,b.length,t)};
  if (a.kind === "tube" && b.kind === "tube") return {...a,
    outerRadius: mix(a.outerRadius,b.outerRadius,t), innerRadius: mix(a.innerRadius,b.innerRadius,t),
    length: mix(a.length,b.length,t)};
  if (a.kind === "profile" && b.kind === "profile") return {...a,length:mix(a.length,b.length,t)};
  if (a.kind === "arrow" && b.kind === "arrow") return {...a,vector:vector(a.vector,b.vector,t)};
  if ((a.kind === "curve" || a.kind === "polyline") && (b.kind === "curve" || b.kind === "polyline")
      && a.kind === b.kind && a.points.length === b.points.length)
    return {...a,points:a.points.map((p,i)=>vector(p,b.points[i],t))};
  if (a.kind === "vectorField" && b.kind === "vectorField" && a.unit === b.unit
      && a.samples.length === b.samples.length && a.scale === b.scale)
    return {...a,samples:a.samples.map((p,i)=>({
      position: vector(p.position,b.samples[i].position,t),vector: vector(p.vector,b.samples[i].vector,t),
    }))};
  if (a.kind === "plot" && b.kind === "plot" && a.points.length === b.points.length
      && JSON.stringify([a.x,a.y]) === JSON.stringify([b.x,b.y]))
    return {...a,points:a.points.map(([x,y],i)=>[mix(x,b.points[i][0],t),mix(y,b.points[i][1],t)])};
  return a;
}
function object(from: StudioObject, to: StudioObject, amount: number, track?: Track): StudioObject {
  if (from.parentId !== to.parentId || from.geometry.kind !== to.geometry.kind) return from;
  return {
    ...from,
    geometry: shape(from.geometry,to.geometry,amount),
    position: location(from.position, to.position, amount,track),
    rotation: orientation(from.rotation, to.rotation, amount,track),
    color: from.color === to.color ? from.color : "#" + new Color(from.color).lerp(new Color(to.color), amount).getHexString(),
    visible: from.visible || to.visible,
    opacity: mix(from.visible ? from.opacity : 0, to.visible ? to.opacity : 0, amount),
    cut: cut(from, to, amount),
  };
}

function stage(from: StudioStage, to: StudioStage, amount: number, tracks?: Tracks): StudioStage {
  const motion = new Map(tracks?.map(track=>[track.id,track]));
  const targets = new Map(to.objects.map(entry => [entry.id, entry]));
  const firstView = createStudioGraph(from);
  const nextView = createStudioGraph(to);
  return {
    ...from, camera: camera(from.camera, to.camera, amount),
    objects: from.objects.map(entry => {
      const target = targets.get(entry.id);
      if (!target || target.parentId !== entry.parentId || target.geometry.kind !== entry.geometry.kind) return entry;
      const track = motion.get(entry.id);
      const u = progress(amount,track);
      // Keep references to new anchors out of a stage that may not contain them yet.
      const sampled = u === 0 ? entry
        : u === 1 && !hasAnchoredPosition(target) ? target
        : object(entry, target, u, track);
      if (entry.geometry.kind === "group" || firstView.visible(entry.id) || nextView.visible(entry.id)) return sampled;
      return { ...sampled, visible: false };
    }),
  };
}

export function sampleStudioTimeline(scene: StudioScene, timeMs: number, strict = false): StudioScene {
  const cues = scene.timeline;
  if (!cues?.length) return scene;
  const times = studioCueTimes(scene);
  const time = Number.isNaN(timeMs) ? 0 : Math.max(0, Math.min(times.at(-1)!, timeMs));
  const arrival = times.findIndex(value => value >= time);
  if (arrival === 0 || times[arrival] === time) return { ...scene, ...cues[arrival].state, model:cues[arrival].state.model, isolatedId: cues[arrival].state.isolatedId };
  const previous = cues[arrival - 1];
  const next = cues[arrival];
  const amount = (time - times[arrival - 1]) / next.durationMs;
  let sampled = stage(previous.state, next.state, amount, next.tracks);
  if (previous.state.model || next.state.model || sampled.objects.some(o => o.geometry.kind === "generated")) {
    try {
      sampled = interpolateModel(previous.state,next.state,sampled,amount,next.inputTracks);
      validateStage(sampled,true);
    } catch (error) {
      if(strict)throw error;
      // A singularity or an invalid intermediate shape must never reach WebGL.
      sampled = previous.state;
    }
  }
  return { ...scene, ...sampled, model:sampled.model, isolatedId: previous.state.isolatedId };
}

import { CatmullRomCurve3, Quaternion, Vector3 } from "three";
import type { StudioGeometry, Vec3 } from "./studio.js";

export type Sweep = Extract<StudioGeometry, { kind: "sweep" }>;
type Mesh = Extract<StudioGeometry, { kind: "mesh" }>;
const steps = 6;
const sides = 32;

export function validateFreeform(shape: Sweep | Mesh) {
  if (shape.kind === "mesh") {
    const points = shape.vertices.map(p => new Vector3(...p));
    const used = new Set<number>();
    for (const face of shape.faces) {
      const [a,b,c] = face.map(i => points[i]);
      if (!a || !b || !c) throw new Error("Mesh face index outside the vertex array.");
      if (b.clone().sub(a).cross(c.clone().sub(a)).length() < 1e-10)
        throw new Error("Mesh faces need three non-collinear vertices.");
      face.forEach(i => used.add(i));
    }
    if (used.size !== points.length) throw new Error("Every mesh vertex must belong to a face.");
    return;
  }
  const hollow = shape.stations[0].bore !== undefined;
  for (const [i,s] of shape.stations.entries()) {
    if ((s.bore !== undefined) !== hollow || (s.bore !== undefined && s.bore >= s.radius))
      throw new Error("Specify a smaller bore radius at every station or omit it everywhere.");
    if (i && new Vector3(...s.center).distanceTo(new Vector3(...shape.stations[i-1].center)) < .005)
      throw new Error("Consecutive sweep centers must be at least 5 mm apart.");
  }
}

// Sample every authored station exactly. Transport the radial axis along the
// tangent so a bend through a world axis cannot flip the seam.
export function rings({ stations }: Sweep) {
  const curve = new CatmullRomCurve3(stations.map(s => new Vector3(...s.center)));
  const count = (stations.length - 1) * steps;
  const previous = new Vector3(0,0,1);
  const u = new Vector3(1,0,0);
  const rotation = new Quaternion();
  return Array.from({length: count + 1}, (_, i) => {
    const j = Math.min(stations.length - 2, Math.floor(i / steps));
    const a = stations[j], b = stations[j+1], f = i / steps - j;
    const center = curve.getPoint(i / count);
    const tangent = curve.getTangent(i / count);
    if (!tangent.lengthSq()) tangent.copy(previous);
    u.applyQuaternion(rotation.setFromUnitVectors(previous,tangent)).normalize();
    previous.copy(tangent);
    const v = new Vector3().crossVectors(tangent,u);
    const loop = (radius: number) => Array.from({length: sides}, (_, k): Vec3 => {
      const angle = k * 2 * Math.PI / sides;
      return center.clone().addScaledVector(u,radius*Math.cos(angle))
        .addScaledVector(v,radius*Math.sin(angle)).toArray();
    });
    return {
      outer: loop(a.radius + f * (b.radius - a.radius)),
      inner: a.bore && b.bore ? loop(a.bore + f * (b.bore - a.bore)) : null,
      center: center.toArray() as Vec3,
    };
  });
}

export function freeformPoints(shape: Sweep | Mesh) {
  return shape.kind === "mesh" ? shape.vertices : rings(shape).flatMap(r => r.outer);
}

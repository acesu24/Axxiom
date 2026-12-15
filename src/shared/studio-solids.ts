import { generatedGeometry, type Generated } from "./procedural.js";
import { freeformPoints, rings, type Sweep } from "./studio-sweep.js";
import { ShapeUtils, Vector2 } from "three";
import type { StudioCut, StudioGeometry, Vec3 } from "./studio.js";

export type StudioSolid = Extract<StudioGeometry, { kind: "box" | "cylinder" | "tube" | "profile" }>;
type Point2 = [number, number];

const segments = 64;
const tolerance = 1e-9;
const cycle = Math.PI * 2;
const axisNormals: Record<"x" | "y" | "z", Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const prismEdges = [
  [0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [0, 3], [1, 4], [2, 5],
] as const;

export function isStudioSolid(geometry: StudioGeometry): geometry is StudioSolid {
  return geometry.kind === "box" || geometry.kind === "cylinder" || geometry.kind === "tube" || geometry.kind === "profile";
}

export function studioCutNormal(cut: StudioCut): Vec3 {
  if ("axis" in cut) return [...axisNormals[cut.axis]];
  const [x, y, z] = cut.normal;
  const size = Math.hypot(x, y, z);
  if (!(size > 0) || !Number.isFinite(size)) throw new Error("Cut normal must be a finite, nonzero vector.");
  return [x / size, y / size, z / size];
}

function halfLength(geometry: StudioSolid): number {
  return (geometry.kind === "box" ? geometry.size[2] : geometry.length) / 2;
}

type Cuttable = StudioSolid | Sweep | Generated | Extract<StudioGeometry,{kind:"mesh"}>;
export function isCuttable(geometry: StudioGeometry): geometry is Cuttable {
  return geometry.kind === "sweep" || geometry.kind === "mesh" || geometry.kind === "generated" || isStudioSolid(geometry);
}

function rangeAlong(geometry: Cuttable, [nx, ny, nz]: Vec3): [number, number] {
  if (geometry.kind === "sweep" || geometry.kind === "generated" || geometry.kind === "mesh") {
    const values = (geometry.kind === "generated" ? generatedGeometry(geometry).points : freeformPoints(geometry)).map(p => dot(p,[nx,ny,nz]));
    return [Math.min(...values), Math.max(...values)];
  }
  const z = Math.abs(nz) * halfLength(geometry);
  if (geometry.kind === "profile") {
    const projections = geometry.outline.map(([x, y]) => nx * x + ny * y);
    return [Math.min(...projections) - z, Math.max(...projections) + z];
  }
  if (geometry.kind === "box") {
    const radius = (Math.abs(nx) * geometry.size[0] + Math.abs(ny) * geometry.size[1]) / 2 + z;
    return [-radius, radius];
  }
  const radius = (geometry.kind === "tube" ? geometry.outerRadius : geometry.radius) * Math.hypot(nx, ny) + z;
  return [-radius, radius];
}

export function studioCutRange(geometry: Cuttable, cut: StudioCut): [number, number] {
  return rangeAlong(geometry, studioCutNormal(cut));
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function delta(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function intersection(a: Vec3, b: Vec3, da: number, db: number): Vec3 {
  const t = da / (da - db);
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
}

function circularAngles(normal: Vec3 | null): number[] {
  const angles = Array.from({ length: segments }, (_, index) => cycle * index / segments);
  if (!normal || (normal[0] === 0 && normal[1] === 0)) return angles;
  const direction = Math.atan2(normal[1], normal[0]);
  // Insert support vertices so the tessellated surface reaches the analytic cut limits.
  for (const angle of [direction, direction + Math.PI]) {
    const wrapped = ((angle % cycle) + cycle) % cycle;
    if (angles.every(value => Math.min(Math.abs(value - wrapped), cycle - Math.abs(value - wrapped)) > tolerance)) {
      angles.push(wrapped);
    }
  }
  return angles.sort((a, b) => a - b);
}

function footprint(geometry: StudioSolid, normal: Vec3 | null): Point2[][] {
  if (geometry.kind === "profile") return [geometry.outline, ...(geometry.holes ?? [])];
  if (geometry.kind === "box") {
    const x = geometry.size[0] / 2;
    const y = geometry.size[1] / 2;
    return [[[-x, -y], [x, -y], [x, y], [-x, y]]];
  }
  const angles = circularAngles(normal);
  const loop = (radius: number): Point2[] => angles.map(angle => [radius * Math.cos(angle), radius * Math.sin(angle)]);
  return geometry.kind === "tube" ? [loop(geometry.outerRadius), loop(geometry.innerRadius)] : [loop(geometry.radius)];
}

function orient(loop: Point2[], outer: boolean): Vector2[] {
  const vertices = loop.map(([x, y]) => new Vector2(x, y));
  if (ShapeUtils.isClockWise(vertices) === outer) vertices.reverse();
  return vertices;
}

function fan(output: number[], points: Vec3[]): void {
  for (let i = 1; i + 1 < points.length; i++) output.push(...points[0], ...points[i], ...points[i + 1]);
}

function shellTriangle(output: number[], points: [Vec3, Vec3, Vec3], signed: ((point: Vec3) => number) | null,
  field?:{values:number[],out:number[]}): void {
  if (!signed) {
    output.push(...points[0], ...points[1], ...points[2]);
    if(field)field.out.push(...field.values);
    return;
  }
  const distances = points.map(signed);
  if (distances.every(distance => distance === 0)) return;
  const polygon: Vec3[] = [];
  const samples:number[]=[];
  for (let i = 0; i < points.length; i++) {
    const next = (i + 1) % points.length;
    const da = distances[i];
    const db = distances[next];
    if (da >= 0){
      polygon.push(points[i]);
      if(field)samples.push(field.values[i]);
    }
    if (da * db < 0){
      polygon.push(intersection(points[i], points[next], da, db));
      if(field)samples.push(field.values[i]+(field.values[next]-field.values[i])*da/(da-db));
    }
  }
  fan(output, polygon);
  if(field)for(let i=1;i+1<samples.length;i++)field.out.push(samples[0],samples[i],samples[i+1]);
}

function prismSection(
  output: number[],
  vertices: Vec3[],
  signed: (point: Vec3) => number,
  tangent: Vec3,
  bitangent: Vec3,
): void {
  const distances = vertices.map(signed);
  if (!distances.some(distance => distance > 0) || distances.every(distance => distance > 0)) return;
  const points = vertices.filter((_, index) => distances[index] === 0);
  for (const [a, b] of prismEdges) {
    if (distances[a] * distances[b] < 0) points.push(intersection(vertices[a], vertices[b], distances[a], distances[b]));
  }
  if (points.length < 3) return;
  const center: Vec3 = [0, 0, 0];
  for (const point of points) {
    center[0] += point[0] / points.length;
    center[1] += point[1] / points.length;
    center[2] += point[2] / points.length;
  }
  const angle = (point: Vec3) => {
    const ray = delta(point, center);
    return Math.atan2(dot(ray, bitangent), dot(ray, tangent));
  };
  fan(output, points.sort((a, b) => angle(a) - angle(b)));
}

function inferMeshCap(
  output: number[],
  points: Vec3[],
  faces: Vec3[],
  signed: (point: Vec3) => number,
  tangent: Vec3,
  bitangent: Vec3,
): void {
  const segments3D: [Vec3, Vec3][] = [];
  for (const [ia, ib, ic] of faces) {
    const tri: [Vec3, Vec3, Vec3] = [points[ia], points[ib], points[ic]];
    const d = [signed(tri[0]), signed(tri[1]), signed(tri[2])];
    const hits: Vec3[] = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (d[i] === 0) hits.push(tri[i]);
      else if (d[i] * d[j] < 0) hits.push(intersection(tri[i], tri[j], d[i], d[j]));
    }
    if (hits.length < 2) continue;
    const unique: Vec3[] = [hits[0]];
    for (let k = 1; k < hits.length; k++) {
      const prev = unique.at(-1)!;
      if (Math.hypot(hits[k][0] - prev[0], hits[k][1] - prev[1], hits[k][2] - prev[2]) > 1e-5) {
        unique.push(hits[k]);
      }
    }
    if (unique.length === 2) segments3D.push([unique[0], unique[1]]);
  }
  if (segments3D.length < 3) return;
  const key = (p: Vec3) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
  const adj = new Map<string, Array<{ to: string; point: Vec3; used: boolean }>>();
  const coords = new Map<string, Vec3>();
  for (const [a, b] of segments3D) {
    const ka = key(a), kb = key(b);
    if (ka === kb) continue;
    coords.set(ka, a);
    coords.set(kb, b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)!.push({ to: kb, point: b, used: false });
    adj.get(kb)!.push({ to: ka, point: a, used: false });
  }
  const visitedEdges = new Set<string>();
  const edgeId = (a: string, b: string) => a < b ? `${a}|${b}` : `${b}|${a}`;
  for (const startKey of adj.keys()) {
    const loop: Vec3[] = [];
    let curr = startKey;
    while (true) {
      const edges = adj.get(curr);
      const next = edges?.find(e => !visitedEdges.has(edgeId(curr, e.to)));
      if (!next) break;
      visitedEdges.add(edgeId(curr, next.to));
      loop.push(coords.get(curr)!);
      curr = next.to;
      if (curr === startKey) break;
      if (loop.length > 1024) break;
    }
    if (curr !== startKey || loop.length < 3) continue;
    const loop2d = loop.map(p => new Vector2(dot(p, tangent), dot(p, bitangent)));
    if (ShapeUtils.isClockWise(loop2d)) {
      loop2d.reverse();
      loop.reverse();
    }
    try {
      const tris = ShapeUtils.triangulateShape(loop2d, []);
      for (const [i, j, k] of tris) {
        output.push(...loop[i], ...loop[j], ...loop[k]);
      }
    } catch {
      /* Skip degenerate or self-intersecting non-manifold cut loops cleanly. */
    }
  }
}

export function solidTriangles(geometry: Cuttable, cut: StudioCut | null): { shell: number[]; section: number[]; values?:number[] } {
  const shell: number[] = [];
  const section: number[] = [];
  let signed: ((point: Vec3) => number) | null = null;
  let normal: Vec3 | null = null;
  let tangent: Vec3 = [0, 0, 0];
  let bitangent: Vec3 = [0, 0, 0];
  if (cut) {
    const candidate = studioCutNormal(cut);
    const [min, max] = rangeAlong(geometry, candidate);
    const positive = cut.keep === "positive";
    if (positive ? cut.offset >= max - tolerance : cut.offset <= min + tolerance) return { shell, section };
    if (positive ? cut.offset > min + tolerance : cut.offset < max - tolerance) {
      normal = candidate;
      const sign = positive ? 1 : -1;
      signed = point => {
        const distance = (dot(candidate, point) - cut.offset) * sign;
        return Math.abs(distance) <= tolerance ? 0 : distance;
      };
      const outward: Vec3 = [-sign * normal[0], -sign * normal[1], -sign * normal[2]];
      tangent = cross(Math.abs(outward[0]) > .8 ? [0, 1, 0] : [1, 0, 0], outward);
      const magnitude = Math.hypot(...tangent);
      tangent = [tangent[0] / magnitude, tangent[1] / magnitude, tangent[2] / magnitude];
      bitangent = cross(outward, tangent);
    }
  }

  if (geometry.kind === "generated" || geometry.kind === "mesh") {
    const {points,faces,values} = geometry.kind === "generated" ? generatedGeometry(geometry)
      : {points:geometry.vertices,faces:geometry.faces,values:undefined};
    if (!faces.length) {
      for (const p of points) if (!signed || signed(p)>=0) shell.push(...p);
    }
    const out:number[]=[];
    for (const [a,b,c] of faces) shellTriangle(shell,[points[a],points[b],points[c]],signed,
      values?{values:[values[a],values[b],values[c]],out}:undefined);
    if (signed && faces.length >= 4 && (!values)) {
      inferMeshCap(section, points, faces, signed, tangent, bitangent);
    }
    return values?{shell,section,values:out}:{shell,section};
  }
  if (geometry.kind === "sweep") {
    const rows = rings(geometry);
    const face = (a: Vec3,b: Vec3,c: Vec3) => shellTriangle(shell,[a,b,c],signed);
    for (let i=1; i<rows.length; i++) {
      const a = rows[i-1], b = rows[i];
      for (let j=0; j<a.outer.length; j++) {
        const k = (j+1) % a.outer.length;
        const p = a.outer[j], q = a.outer[k], r = b.outer[j], s = b.outer[k];
        const u = a.inner?.[j] ?? a.center, v = a.inner?.[k] ?? a.center;
        const w = b.inner?.[j] ?? b.center, x = b.inner?.[k] ?? b.center;
        face(p,q,s); face(p,s,r);
        if (a.inner) { face(u,w,x); face(u,x,v); }
        if (i === 1) { face(p,u,q); if (a.inner) face(q,u,v); }
        if (i === rows.length-1) { face(r,s,w); if (b.inner) face(s,x,w); }
        if (signed) {
          prismSection(section,[p,q,u,r,s,w],signed,tangent,bitangent);
          if (a.inner) prismSection(section,[q,v,u,s,x,w],signed,tangent,bitangent);
        }
      }
    }
    return { shell, section };
  }

  const [outer, ...holes] = footprint(geometry, normal).map((loop, index) => orient(loop, index === 0));
  const faces = ShapeUtils.triangulateShape(outer, holes);
  const vertices = [outer, ...holes].flat();
  const z = halfLength(geometry);
  const point = (vertex: Vector2, height: number): Vec3 => [vertex.x, vertex.y, height];
  for (const loop of [outer, ...holes]) {
    for (let i = 0; i < loop.length; i++) {
      const next = (i + 1) % loop.length;
      const a = point(loop[i], -z), b = point(loop[next], -z);
      const c = point(loop[next], z), d = point(loop[i], z);
      shellTriangle(shell, [a, b, c], signed);
      shellTriangle(shell, [a, c, d], signed);
    }
  }
  // Triangular prisms partition the original solid, including concavities and holes.
  // Their plane polygons tile the cap and support the same construction at any angle.
  for (const [a, b, c] of faces) {
    const a0 = point(vertices[a], -z), b0 = point(vertices[b], -z), c0 = point(vertices[c], -z);
    const a1 = point(vertices[a], z), b1 = point(vertices[b], z), c1 = point(vertices[c], z);
    shellTriangle(shell, [a0, c0, b0], signed);
    shellTriangle(shell, [a1, b1, c1], signed);
    if (signed) prismSection(section, [a0, b0, c0, a1, b1, c1], signed, tangent, bitangent);
  }
  return { shell, section };
}

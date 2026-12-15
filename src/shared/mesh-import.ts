import { z } from "zod";
import type { Vec3 } from "./studio.js";

export const meshImportInputSchema = z.strictObject({
  format: z.enum(["obj", "stl"]),
  source: z.string().min(10).max(250_000),
  scale: z.number().positive().max(1000).default(1),
  center: z.boolean().default(true),
});

export type ImportedMesh = {
  kind: "mesh";
  vertices: Vec3[];
  faces: [number, number, number][];
  vertexCount: number;
  faceCount: number;
  sizeM: Vec3;
};

const round = (v: number) => Number(v.toFixed(6));

function finalize(rawVertices: Vec3[], rawFaces: [number, number, number][], scale: number, center: boolean): ImportedMesh {
  if (rawVertices.length < 3 || rawFaces.length < 1) {
    throw new Error("Imported mesh requires at least 3 vertices and 1 triangular face.");
  }
  if (rawVertices.length > 512) {
    throw new Error(`Imported mesh has ${rawVertices.length} vertices (AXIOM limit is 512). Simplify the mesh before importing.`);
  }
  if (rawFaces.length > 1024) {
    throw new Error(`Imported mesh has ${rawFaces.length} faces (AXIOM limit is 1024). Simplify the mesh before importing.`);
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const scaled: Vec3[] = rawVertices.map(([x, y, z]) => {
    const sx = x * scale, sy = y * scale, sz = z * scale;
    if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) {
      throw new Error("Imported mesh contains non-finite coordinates.");
    }
    if (sx < minX) minX = sx;
    if (sy < minY) minY = sy;
    if (sz < minZ) minZ = sz;
    if (sx > maxX) maxX = sx;
    if (sy > maxY) maxY = sy;
    if (sz > maxZ) maxZ = sz;
    return [sx, sy, sz];
  });

  const cx = center ? (minX + maxX) / 2 : 0;
  const cy = center ? (minY + maxY) / 2 : 0;
  const cz = center ? (minZ + maxZ) / 2 : 0;
  const vertices: Vec3[] = scaled.map(([x, y, z]) => [round(x - cx), round(y - cy), round(z - cz)]);

  // Strip unused vertices by compacting indices cleanly
  const used = new Set<number>();
  for (const [a, b, c] of rawFaces) {
    if (a < 0 || b < 0 || c < 0 || a >= vertices.length || b >= vertices.length || c >= vertices.length) {
      throw new Error("Imported mesh face index is out of range.");
    }
    if (a === b || b === c || a === c) continue;
    used.add(a); used.add(b); used.add(c);
  }
  const remap = new Map<number, number>();
  const compactVertices: Vec3[] = [];
  for (let i = 0; i < vertices.length; i++) {
    if (!used.has(i)) continue;
    remap.set(i, compactVertices.length);
    compactVertices.push(vertices[i]);
  }
  const faces: [number, number, number][] = [];
  for (const [a, b, c] of rawFaces) {
    if (a === b || b === c || a === c) continue;
    faces.push([remap.get(a)!, remap.get(b)!, remap.get(c)!]);
  }
  if (compactVertices.length < 3 || faces.length < 1) {
    throw new Error("Imported mesh contains no valid non-degenerate triangles.");
  }
  return {
    kind: "mesh",
    vertices: compactVertices,
    faces,
    vertexCount: compactVertices.length,
    faceCount: faces.length,
    sizeM: [round(maxX - minX), round(maxY - minY), round(maxZ - minZ)],
  };
}

export function importAsciiMesh(raw: unknown): ImportedMesh {
  const { format, source, scale, center } = meshImportInputSchema.parse(raw);
  const vertices: Vec3[] = [];
  const faces: [number, number, number][] = [];

  if (format === "obj") {
    for (const rawLine of source.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const parts = line.split(/\s+/);
      if (parts[0] === "v" && parts.length >= 4) {
        vertices.push([Number(parts[1]), Number(parts[2]), Number(parts[3])]);
      } else if (parts[0] === "f" && parts.length >= 4) {
        const idx = parts.slice(1).map(tok => {
          const n = Number(tok.split("/")[0]);
          return n < 0 ? vertices.length + n : n - 1;
        });
        for (let i = 1; i + 1 < idx.length; i++) {
          faces.push([idx[0], idx[i], idx[i + 1]]);
        }
      }
    }
    return finalize(vertices, faces, scale, center);
  }

  // ASCII STL
  const map = new Map<string, number>();
  let tri: number[] = [];
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.toLowerCase().startsWith("vertex ")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 4) continue;
    const v: Vec3 = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
    const k = `${v[0].toFixed(5)},${v[1].toFixed(5)},${v[2].toFixed(5)}`;
    let idx = map.get(k);
    if (idx === undefined) {
      idx = vertices.length;
      map.set(k, idx);
      vertices.push(v);
    }
    tri.push(idx);
    if (tri.length === 3) {
      faces.push([tri[0], tri[1], tri[2]]);
      tri = [];
    }
  }
  return finalize(vertices, faces, scale, center);
}

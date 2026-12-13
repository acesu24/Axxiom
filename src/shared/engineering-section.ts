import { z } from "zod";
import type { StudioSolid } from "./studio-solids.js";

export const sectionPropertiesSchema = z.strictObject({
  areaM2: z.number().positive(),
  centroidM: z.tuple([z.number(), z.number()]),
  ixM4: z.number().positive(),
  iyM4: z.number().positive(),
  ixyM4: z.number(),
  assumptions: z.array(z.string()).min(1),
});

export type SectionProperties = z.infer<typeof sectionPropertiesSchema>;
type Moments = Omit<SectionProperties, "assumptions">;
type Point = [number, number];

function sum(values: number[]): number {
  let total = 0;
  let correction = 0;
  for (const value of values) {
    const next = total + value;
    correction += Math.abs(total) >= Math.abs(value) ? (total - next) + value : (value - next) + total;
    total = next;
  }
  return total + correction;
}

function loopMoments(loop: Point[], origin: Point): Moments {
  // Integrate each loop near its own coordinates before translating it to the section frame.
  const x = loop[0][0], y = loop[0][1];
  const edges = loop.map(([x0, y0], index) => {
    const [x1, y1] = loop[(index + 1) % loop.length];
    const a = x0 - x, b = y0 - y;
    const c = x1 - x, d = y1 - y;
    const cross = a * d - c * b;
    return [
      cross,
      (a + c) * cross,
      (b + d) * cross,
      (b * b + b * d + d * d) * cross,
      (a * a + a * c + c * c) * cross,
      (2 * a * b + a * d + c * b + 2 * c * d) * cross,
    ];
  });
  const signedArea = sum(edges.map(edge => edge[0])) / 2;
  const areaM2 = Math.abs(signedArea);
  const winding = Math.sign(signedArea);
  const cx = sum(edges.map(edge => edge[1])) / (6 * signedArea);
  const cy = sum(edges.map(edge => edge[2])) / (6 * signedArea);
  return {
    areaM2,
    centroidM: [x - origin[0] + cx, y - origin[1] + cy],
    ixM4: winding * sum(edges.map(edge => edge[3])) / 12 - areaM2 * cy ** 2,
    iyM4: winding * sum(edges.map(edge => edge[4])) / 12 - areaM2 * cx ** 2,
    ixyM4: winding * sum(edges.map(edge => edge[5])) / 24 - areaM2 * cx * cy,
  };
}

function profileProperties(geometry: Extract<StudioSolid, { kind: "profile" }>): Moments {
  const { outline, holes = [] } = geometry;
  const origin = outline[0];
  const parts = [outline, ...holes].map((loop, index) => ({
    ...loopMoments(loop, origin),
    material: index === 0 ? 1 : -1,
  }));
  const areaM2 = sum(parts.map(part => part.material * part.areaM2));
  const cx = sum(parts.map(part => part.material * part.areaM2 * part.centroidM[0])) / areaM2;
  const cy = sum(parts.map(part => part.material * part.areaM2 * part.centroidM[1])) / areaM2;
  return {
    areaM2,
    centroidM: [origin[0] + cx, origin[1] + cy],
    ixM4: sum(parts.map(part => part.material * (part.ixM4 + part.areaM2 * (part.centroidM[1] - cy) ** 2))),
    iyM4: sum(parts.map(part => part.material * (part.iyM4 + part.areaM2 * (part.centroidM[0] - cx) ** 2))),
    ixyM4: sum(parts.map(part => part.material * (
      part.ixyM4 + part.areaM2 * (part.centroidM[0] - cx) * (part.centroidM[1] - cy)
    ))),
  };
}

function properties(geometry: StudioSolid): Moments {
  if (geometry.kind === "profile") return profileProperties(geometry);
  if (geometry.kind === "box") {
    const [width, height] = geometry.size;
    const areaM2 = width * height;
    return { areaM2, centroidM: [0, 0], ixM4: areaM2 * height ** 2 / 12, iyM4: areaM2 * width ** 2 / 12, ixyM4: 0 };
  }
  const inner = geometry.kind === "tube" ? geometry.innerRadius : 0;
  const outer = geometry.kind === "tube" ? geometry.outerRadius : geometry.radius;
  const areaM2 = Math.PI * (outer - inner) * (outer + inner);
  const centroidalM4 = areaM2 * (outer ** 2 + inner ** 2) / 4;
  return { areaM2, centroidM: [0, 0], ixM4: centroidalM4, iyM4: centroidalM4, ixyM4: 0 };
}

/** Section properties of a full, uncut local XY section of a validated Studio solid. */
export function sectionProperties(geometry: StudioSolid): SectionProperties {
  return sectionPropertiesSchema.parse({
    ...properties(geometry),
    assumptions: [
      "The full, uncut section lies in the solid’s local XY plane, perpendicular to its local Z extrusion axis.",
      "Material is uniform. Profile holes and the bore of a tube are excluded from the area.",
      "The centroidal axes are parallel to local X and Y. Ixy integrates (x − cx)(y − cy) over the section.",
    ],
  });
}

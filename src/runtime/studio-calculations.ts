import { z } from "zod";
import { beamInputSchema, beamResultSchema, solveBeam, type BeamResult } from "../shared/engineering-beam.js";
import { sectionProperties, sectionPropertiesSchema } from "../shared/engineering-section.js";
import {
  studioArrowGeometrySchema, studioIdSchema, studioNoteGeometrySchema, studioPlotGeometrySchema,
  type StudioScene,
} from "../shared/studio.js";
import { isStudioSolid } from "../shared/studio-solids.js";

const revision = z.number().int().nonnegative();
const displayLength = z.number().min(.005).max(100);
const displayNumber = new Intl.NumberFormat("en", { useGrouping: false, maximumSignificantDigits: 7 });

export const sectionAnalysisInput = z.strictObject({
  baseRevision: revision,
  id: studioIdSchema,
  atZM: z.number().min(-50).max(50).optional(),
});
export const sectionAnalysisOutput = z.strictObject({
  revision, objectId: studioIdSchema, properties: sectionPropertiesSchema, note: studioNoteGeometrySchema,
});

export const beamAnalysisInput = z.strictObject({
  beam: beamInputSchema,
  widthM: displayLength.optional(),
  heightM: displayLength.optional(),
});
export const beamAnalysisOutput = z.strictObject({
  result: beamResultSchema,
  visual: z.strictObject({
    shear: studioPlotGeometrySchema,
    moment: studioPlotGeometrySchema,
    leftReaction: studioArrowGeometrySchema.nullable(),
    rightReaction: studioArrowGeometrySchema.nullable(),
    arrowScaleMPerKN: z.number().positive(),
  }),
});

export function analyzeStudioSection(scene: StudioScene, { baseRevision, id, atZM = 0 }: z.infer<typeof sectionAnalysisInput>) {
  if (scene.revision !== baseRevision) throw new Error("The scene revision changed. Inspect it before recalculating.");
  const subject = scene.objects.find(object => object.id === id);
  if (!subject || !isStudioSolid(subject.geometry)) throw new Error("Section properties require a Studio solid.");
  const { geometry } = subject;
  const length = geometry.kind === "box" ? geometry.size[2] : geometry.length;
  if (Math.abs(atZM) > length / 2) throw new Error("The section location is outside the solid's local extrusion length.");
  const properties = sectionProperties(geometry);
  const [x, y] = properties.centroidM;
  const { areaM2, ixM4, iyM4 } = properties;
  return {
    revision: scene.revision, objectId: id, properties,
    note: {
      kind: "note",
      text: `A ${displayNumber.format(areaM2)} m² · Iₓ ${displayNumber.format(ixM4)} m⁴ · Iᵧ ${displayNumber.format(iyM4)} m⁴`,
      anchor: { kind: "object", id, point: [x, y, atZM] },
    },
  } satisfies z.infer<typeof sectionAnalysisOutput>;
}

export function analyzeStudioBeam({ beam, widthM, heightM = 2 }: z.infer<typeof beamAnalysisInput>) {
  const result = solveBeam(beam);
  const width = widthM ?? Math.max(2, Math.min(12, beam.spanM));
  const x = { label: "Distance from left support", unit: "m", min: 0, max: beam.spanM };
  const plot = (points: BeamResult["shearKN"], label: string, unit: string) => {
    const values = points.map(point => point[1]);
    const minimum = Math.min(0, ...values);
    const maximum = Math.max(0, ...values);
    const y = minimum === maximum ? { min: -1, max: 1 } : { min: minimum, max: maximum };
    return { kind: "plot", width, height: heightM, x, y: { label, unit, ...y }, points } as const;
  };
  const { left, right } = result.reactionsKN;
  const arrowScaleMPerKN = 1.2 / Math.max(left, right, 1.2e-6);
  const arrow = (value: number): z.infer<typeof studioArrowGeometrySchema> | null => {
    const length = value * arrowScaleMPerKN;
    return length >= .005 ? { kind: "arrow", vector: [0, length, 0] } : null;
  };
  return {
    result,
    visual: {
      shear: { ...plot(result.shearKN, "Shear", "kN"), allowJumps: true },
      moment: plot(result.momentKNm, "Bending moment", "kN·m"),
      leftReaction: arrow(left), rightReaction: arrow(right), arrowScaleMPerKN,
    },
  } satisfies z.infer<typeof beamAnalysisOutput>;
}

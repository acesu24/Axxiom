import { z } from "zod";

const positionM = z.number().min(0).max(100);
const positiveLoad = z.number().min(0.000001).max(100000);
const loadSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("point"), xM: positionM, forceKN: positiveLoad }),
  z.strictObject({
    kind: z.literal("uniform"), fromM: positionM, toM: positionM, loadKNPerM: positiveLoad,
  }),
]);

export const beamInputSchema = z.strictObject({
  spanM: z.number().min(0.005).max(100),
  loads: z.array(loadSchema).min(1).max(8),
}).superRefine(({ spanM, loads }, context) => {
  loads.forEach((load, index) => {
    if (load.kind === "point") {
      if (load.xM > spanM) {
        context.addIssue({ code: "custom", path: ["loads", index, "xM"], message: "The point load must lie on the span." });
      }
      return;
    }
    if (load.toM <= load.fromM || load.toM > spanM) {
      context.addIssue({
        code: "custom", path: ["loads", index, "toM"],
        message: "A uniform load must have an ordered interval within the span.",
      });
    }
  });
});

const diagramSchema = z.array(z.tuple([positionM, z.number()])).min(2).max(256);
export const beamResultSchema = z.strictObject({
  reactionsKN: z.strictObject({ left: z.number().nonnegative(), right: z.number().nonnegative() }),
  shearKN: diagramSchema,
  momentKNm: diagramSchema,
  maximumMoment: z.strictObject({ xM: positionM, valueKNm: z.number().nonnegative() }),
  assumptions: z.array(z.string().min(1)).min(1),
});

export type BeamInput = z.infer<typeof beamInputSchema>;
export type BeamResult = z.infer<typeof beamResultSchema>;
type Load = BeamInput["loads"][number];
type EvaluatedLoad = Load & { left: number; right: number };

function supportReactions(load: Load, span: number): EvaluatedLoad {
  if (load.kind === "point") {
    return {
      ...load, left: load.forceKN * ((span - load.xM) / span), right: load.forceKN * (load.xM / span),
    };
  }
  const force = load.loadKNPerM * (load.toM - load.fromM);
  const leftShare = ((span - load.fromM) + (span - load.toM)) / (2 * span);
  const rightShare = (load.fromM + load.toM) / (2 * span);
  return { ...load, left: force * leftShare, right: force * rightShare };
}

function shearAt(loads: EvaluatedLoad[], x: number, after: boolean): number {
  return loads.reduce((sum, load) => {
    if (load.kind === "point") {
      return sum + (x < load.xM || (x === load.xM && !after) ? load.left : -load.right);
    }
    if (x <= load.fromM) return sum + load.left;
    if (x >= load.toM) return sum - load.right;
    const beforeLength = x - load.fromM;
    const afterLength = load.toM - x;
    // Use the nearer end to limit cancellation when a support reaction is small.
    const shear = beforeLength < afterLength
      ? load.left - load.loadKNPerM * beforeLength
      : load.loadKNPerM * afterLength - load.right;
    return sum + shear;
  }, 0);
}

function momentAt(loads: EvaluatedLoad[], span: number, x: number): number {
  return loads.reduce((sum, load) => {
    if (load.kind === "point") return sum + (x <= load.xM ? load.left * x : load.right * (span - x));
    if (x <= load.fromM) return sum + load.left * x;
    if (x >= load.toM) return sum + load.right * (span - x);

    // Integrate the triangular unit-load influence line on each side of the cut.
    const beforeLength = x - load.fromM;
    const afterLength = load.toM - x;
    const beforeForce = load.loadKNPerM * beforeLength;
    const afterForce = load.loadKNPerM * afterLength;
    const beforeArm = (load.fromM + beforeLength / 2) * ((span - x) / span);
    const afterArm = (span - load.toM + afterLength / 2) * (x / span);
    return sum + beforeForce * beforeArm + afterForce * afterArm;
  }, 0);
}

/** Ideal pin and roller beam under vertical downward loads. Positive bending is sagging. */
export function solveBeam(input: BeamInput): BeamResult {
  const { spanM, loads } = beamInputSchema.parse(input);
  const evaluated = loads.map(load => supportReactions(load, spanM));
  const breakpoints = new Set([0, spanM]);
  evaluated.forEach(load => {
    if (load.kind === "point") breakpoints.add(load.xM);
    else {
      breakpoints.add(load.fromM);
      breakpoints.add(load.toM);
    }
  });
  const cuts = Array.from(breakpoints).sort((left, right) => left - right);
  const momentSamples = new Set(cuts);
  const extrema = new Set(cuts);
  const shearKN: BeamResult["shearKN"] = [];
  cuts.forEach((x, index) => {
    const before = index === 0 ? 0 : shearAt(evaluated, x, false);
    const after = index === cuts.length - 1 ? 0 : shearAt(evaluated, x, true);
    shearKN.push([x, before]);
    if (after !== before) shearKN.push([x, after]);

    const next = cuts[index + 1];
    if (next === undefined) return;
    const intensity = evaluated.reduce((sum, load) => sum + (
      load.kind === "uniform" && load.fromM <= x && load.toM >= next ? load.loadKNPerM : 0
    ), 0);
    if (intensity === 0) return;

    for (let sample = 1; sample < 8; sample++) momentSamples.add(x + ((next - x) * sample) / 8);
    const zeroShear = x + after / intensity;
    if (zeroShear > x && zeroShear < next) {
      extrema.add(zeroShear);
      momentSamples.add(zeroShear);
    }
  });

  let maximumMoment = { xM: 0, valueKNm: 0 };
  const momentKNm: BeamResult["momentKNm"] = Array.from(momentSamples)
    .sort((left, right) => left - right)
    .map(x => {
      const value = momentAt(evaluated, spanM, x);
      if (extrema.has(x) && value > maximumMoment.valueKNm) maximumMoment = { xM: x, valueKNm: value };
      return [x, value];
    });
  return {
    reactionsKN: evaluated.reduce(({ left, right }, load) => ({
      left: left + load.left, right: right + load.right,
    }), { left: 0, right: 0 }),
    shearKN,
    momentKNm,
    maximumMoment,
    assumptions: [
      "Ideal pin and roller supports at the span ends with vertical reactions.",
      "Static downward applied loads. Beam self-weight is excluded unless included as a load.",
      "Distance is measured from the left support. Positive bending moment is sagging.",
    ],
  };
}

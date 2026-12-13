import { axisSchema, sectionSchema, type Axis, type EngineeringResult, type Section } from "./contracts.js";

/** Second moment of rectangular area about parallel in-plane axes, all in SI. */
export function rectangleInertia(section: Section, axis: Axis): EngineeringResult {
  const { widthM, heightM, distanceM } = sectionSchema.parse(section);
  const aboutX = axisSchema.parse(axis) === "x";
  const parallelDimension = aboutX ? widthM : heightM;
  const normalDimension = aboutX ? heightM : widthM;
  const areaM2 = widthM * heightM;
  const centroidalM4 = (parallelDimension * normalDimension ** 3) / 12;
  const transferM4 = areaM2 * distanceM ** 2;

  return { areaM2, centroidalM4, transferM4, totalM4: centroidalM4 + transferM4 };
}

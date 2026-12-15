import { z } from "zod";

export const providerSchema = z.enum(["agy", "mock"]);
export const axisSchema = z.enum(["x", "y"]);
export const distanceSchema = z.number().min(-20).max(20);
export const studentInputSchema = z.string().trim().min(1).max(2000);
const dimensionSchema = z.number().min(0.01).max(20);

export const sectionSchema = z.strictObject({
  widthM: dimensionSchema,
  heightM: dimensionSchema,
  distanceM: distanceSchema,
});

export const sceneSpecSchema = z.strictObject({
  schemaVersion: z.literal(1),
  section: sectionSchema,
  axis: axisSchema,
  focus: z.enum(["section", "centroid", "offset", "distance", "comparison"]),
  camera: z.enum(["perspective", "front", "detail"]),
  show: z.array(z.enum(["centroid", "offset", "distance", "equation"])).max(4),
});

export const lessonBeatSchema = z.strictObject({
  headline: z.string().max(90),
  text: z.string().min(1).max(1400),
  prompt: z.string().max(240),
  misconception: z.string().max(180),
  scene: sceneSpecSchema.nullable(),
});

export const resultSchema = z.strictObject({
  areaM2: z.number().positive(),
  centroidalM4: z.number().positive(),
  transferM4: z.number().nonnegative(),
  totalM4: z.number().positive(),
});

export const sceneViewSchema = sceneSpecSchema.extend({
  revision: z.number().int().positive(),
  result: resultSchema,
});

export const usageSchema = z.strictObject({
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
});

export const sessionViewSchema = z.strictObject({
  provider: providerSchema,
  status: z.enum(["idle", "thinking", "speaking", "stopped", "error"]),
  scene: sceneViewSchema.nullable(),
  headline: z.string().max(90),
  text: z.string().max(1400),
  prompt: z.string().max(240),
  misconception: z.string().max(180),
  lastInput: z.string().max(2000),
  error: z.string().max(500),
  turn: z.number().int().nonnegative(),
  usage: usageSchema.nullable(),
});

export type Section = z.infer<typeof sectionSchema>;
export type Axis = z.infer<typeof axisSchema>;
export type SceneSpec = z.infer<typeof sceneSpecSchema>;
export type LessonBeat = z.infer<typeof lessonBeatSchema>;
export type EngineeringResult = z.infer<typeof resultSchema>;
export type SceneView = z.infer<typeof sceneViewSchema>;
export type Usage = z.infer<typeof usageSchema>;
export type SessionView = z.infer<typeof sessionViewSchema>;

export interface AxiomBridge {
  onVisibility?(listener:(visible:boolean)=>void):()=>void;
  load(): Promise<SessionView>;
  send(text: string): Promise<void>;
  cancel(): Promise<void>;
  setDistance(distanceM: number): Promise<void>;
  subscribe(listener: (state: SessionView) => void): () => void;
}

declare global {
  interface Window {
    axiom: AxiomBridge;
  }
}

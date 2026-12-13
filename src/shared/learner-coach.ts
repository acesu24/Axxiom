import { z } from "zod";
import { explorationControls, lessonSchema, studioIdSchema, studioRequestSchema, type StudioReceipt, type StudioScene } from "./studio.js";
import type { StudioViewReport } from "./studio-observation.js";

const turnId = z.uuid();
const sequence = z.number().int().nonnegative();
export const adjustmentSchema=z.strictObject({
  baseRevision:sequence,name:z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/),value:z.number(),
});
export function adjustmentRequest(scene:StudioScene,raw:unknown){
  const {baseRevision,name,value}=adjustmentSchema.parse(raw);
  if(scene.revision!==baseRevision || !explorationControls(scene).some(c=>c.name===name))
    throw new Error("This control is no longer active.");
  return studioRequestSchema.parse({baseRevision,commands:[
    {op:"set",name,value},
    ...(scene.inspection?[{op:"inspect",...scene.inspection}]:[]),
  ]});
}
export const learnerQuestionSchema = z.string().trim().min(1).max(2000);
const explanation = z.string().trim().min(1).max(320);

const axis = z.number().min(-1).max(1);
const flight = z.strictObject({
  path: z.array(z.tuple([axis,axis])).min(2).max(16),
  durationMs: z.number().int().min(800).max(6000),
  spread: z.number().min(.02).max(.32),
});
export type Flight = z.infer<typeof flight>;

export const learnerStateSchema = z.strictObject({
  sequence,
  pending: z.strictObject({ id: turnId, question: learnerQuestionSchema }).nullable(),
  reply: z.strictObject({
    turnId, text: explanation, flight: flight.optional(), cues: z.array(studioIdSchema).min(2).max(16).optional(), revision: studioRequestSchema.shape.baseRevision,
  }).nullable(),
});

const turnSummary=z.strictObject({
  revision:sequence,question:learnerQuestionSchema,answer:explanation,
  changes:z.array(z.strictObject({name:z.string().max(32),unit:z.string().max(24),
    from:z.number(),to:z.number()})).max(12),
});
export type TurnSummary=z.output<typeof turnSummary>;
const adjustmentSummary=z.strictObject({revision:sequence,changes:turnSummary.shape.changes});
export const coachReadSchema=learnerStateSchema.extend({
  context:z.strictObject({
    revision:sequence,lesson:lessonSchema.nullable(),selectedId:studioIdSchema.nullable(),
    adjustment:adjustmentSummary.optional(),
    adjustments:z.array(adjustmentSummary).max(6).optional(),
    equation:z.string().max(32).optional(),
    recent:z.array(turnSummary).max(6),
  }).optional(),
});

export const coachResponseSchema = studioRequestSchema.extend({
  turnId,
  commands: z.array(studioRequestSchema.shape.commands.element).max(64),
  text: explanation,
  flight: flight.optional(),
});

export type LearnerState = z.infer<typeof learnerStateSchema>;

export interface LearnerBridge {
  load(): Promise<{ scene: StudioScene; state: LearnerState }>;
  adjust(change:z.infer<typeof adjustmentSchema>):Promise<StudioReceipt>;
  ask(text: string): Promise<LearnerState>;
  cancel(): Promise<LearnerState>;
  reportView(report: StudioViewReport): Promise<void>;
  subscribePreview(listener: (draft: {id:string;scene:StudioScene}) => void): () => void;
  reportPreview(result:{id:string;view:StudioViewReport|null}): Promise<void>;
  subscribeScene(listener: (scene: StudioScene) => void): () => void;
  subscribeState(listener: (state: LearnerState) => void): () => void;
}

declare global {
  interface Window {
    axiomLearner?: LearnerBridge;
  }
}

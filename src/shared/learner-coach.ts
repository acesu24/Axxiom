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
export const figureAttachmentSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp", "application/pdf"]),
  dataBase64: z.string().regex(/^[A-Za-z0-9+/=]+$/).min(16).max(14_000_000),
});
export type FigureAttachment = z.infer<typeof figureAttachmentSchema>;
export const learnerAskSchema = z.union([
  learnerQuestionSchema,
  z.strictObject({ question: learnerQuestionSchema, attachment: figureAttachmentSchema.optional() }),
]);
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
  failure:z.string().max(320).optional(),
  pending: z.strictObject({ id: turnId, question: learnerQuestionSchema,
    attempt:z.number().int().min(2).max(3).optional(),
    stage:z.string().max(80).optional(),
    attachment:z.strictObject({ name: z.string().max(120), mimeType: z.string().max(40) }).optional(),
  }).nullable(),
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
const snapshotSummary=z.strictObject({
  name:z.string().min(1).max(40),
  revision:sequence,
  objectCount:sequence,
  note:z.string().max(160).optional(),
  lessonGoal:z.string().max(240).optional(),
});
export const coachReadSchema=learnerStateSchema.extend({
  context:z.strictObject({
    revision:sequence,lesson:lessonSchema.nullable(),selectedId:studioIdSchema.nullable(),
    adjustment:adjustmentSummary.optional(),
    adjustments:z.array(adjustmentSummary).max(6).optional(),
    equation:z.string().max(32).optional(),
    snapshots:z.array(snapshotSummary).max(8).optional(),
    recent:z.array(turnSummary).max(6),
  }).optional(),
});

export const coachResponseSchema = studioRequestSchema.extend({
  turnId,
  commands: z.array(studioRequestSchema.shape.commands.element).max(160),
  text: explanation,
  flight: flight.optional(),
});

export type LearnerState = z.infer<typeof learnerStateSchema>;

export const DEFAULT_AI_MODEL = "gemini-4-neon-low";
export const AI_MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,79}$/;

export interface AgyModelInfo {
  id: string;
  label: string;
}

export interface LearnerBridge {
  onVisibility?(listener:(visible:boolean)=>void):()=>void;
  load(): Promise<{
    scene: StudioScene;
    state: LearnerState;
    live?: boolean;
    activeModel?: string;
    diagnostics?: Array<{ turnId: string; attempt: number; stage: string; detail: string; ms: number; tokens?: number }>;
  }>;
  adjust(change: z.infer<typeof adjustmentSchema>): Promise<StudioReceipt>;
  ask(input: string | { question: string; attachment?: FigureAttachment }): Promise<LearnerState>;
  cancel(): Promise<LearnerState>;
  reportView(report: StudioViewReport): Promise<void>;
  subscribePreview(listener: (draft: { id: string; scene: StudioScene }) => void): () => void;
  reportPreview(result: { id: string; view: StudioViewReport | null; screenshot?: string; midframe?: { hidden: string[]; outside: string[] } }): Promise<void>;
  subscribeScene(listener: (scene: StudioScene) => void): () => void;
  subscribeState(listener: (state: LearnerState) => void): () => void;
  home?(): Promise<StudioReceipt>;
  saveSnapshot?(name: string): Promise<{ ok: boolean; name?: string; message?: string }>;
  toggleFullscreen?(): Promise<boolean>;
  listModels?(): Promise<{ models: AgyModelInfo[]; activeModel: string }>;
  setPreferences?(prefs: { reasoningEffort?: "low" | "medium" | "high"; unitSystem?: "SI" | "Imperial"; aiModel?: string }): Promise<{ activeModel?: string } | void>;
}

declare global {
  interface Window {
    axiomLearner?: LearnerBridge;
  }
}

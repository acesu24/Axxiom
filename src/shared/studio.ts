import { z } from "zod";
import type { StudioViewReport } from "./studio-observation.js";

const coordinate = z.number().min(-1000).max(1000);
const length = z.number().min(0.005).max(100);
const coordinateAxis = z.enum(["x", "y", "z"]);
const studioId = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,47}$/);
export { studioId as studioIdSchema };
const title = z.string().trim().min(1).max(80);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const opacity = z.number().min(0.05).max(1);
const revision = z.number().int().nonnegative();
const vector = z.tuple([coordinate, coordinate, coordinate]);
const dimensions = z.tuple([length, length, length]);
const profileCoordinate = z.number().min(-50).max(50);
const profilePoint = z.tuple([profileCoordinate, profileCoordinate]);
const profileLoop = z.array(profilePoint).min(3).max(64);
const plotValue = z.number().min(-1e12).max(1e12);
const unit = z.string().trim().max(24);
const plotAxis = z.strictObject({ label: title, unit, min: plotValue, max: plotValue });
const maximumObjects = 120;

const objectAnchor = z.strictObject({ kind: z.literal("object"), id: studioId, point: vector });
const anchor = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("world"), point: vector }),
  objectAnchor,
]);

export const studioArrowGeometrySchema = z.strictObject({ kind: z.literal("arrow"), vector });
export const studioNoteGeometrySchema = z.strictObject({
  kind: z.literal("note"), text: z.string().trim().min(1).max(180), anchor: objectAnchor.optional(),
});
export const studioPlotGeometrySchema = z.strictObject({
  kind: z.literal("plot"), width: length, height: length, x: plotAxis, y: plotAxis,
  points: z.array(z.tuple([plotValue, plotValue])).min(2).max(256),
  allowJumps: z.boolean().optional(),
  diagram:z.boolean().optional(),
});

const expression = z.string().min(1).max(192);
const xyz = z.tuple([expression,expression,expression]);
const operand = z.strictObject({
  center: vector, rotation: vector.optional(),
  shape: z.discriminatedUnion("type",[
    z.strictObject({type:z.literal("box"),size:dimensions}),
    z.strictObject({type:z.literal("cylinder"),radius:length,length}),
    z.strictObject({type:z.literal("sphere"),radius:length}),
  ]),
});
const divisions = z.number().int().min(1).max(48);
const generated = z.strictObject({
  kind:z.literal("generated"),
  field:z.strictObject({
    label:title,unit,value:expression,min:plotValue,max:plotValue,
    displacement:xyz.optional(),factor:z.number().positive().max(100000).optional(),
  }).optional(),
  args:z.array(coordinate).max(4).optional(),
  bend: z.number().min(-100).max(100).optional(),
  twist: z.number().min(-100).max(100).optional(),
  recipe:z.discriminatedUnion("type",[
    z.strictObject({type:z.literal("surface"),xyz,rows:divisions,columns:divisions}),
    z.strictObject({type:z.literal("particles"),xyz,count:z.number().int().min(1).max(4096),size:length,
      drift:z.strictObject({axis:coordinateAxis,from:coordinate,to:coordinate,speed:coordinate}).optional()}),
    z.strictObject({type:z.literal("loft"),sections:z.array(z.strictObject({z:coordinate,outline:profileLoop})).min(2).max(16),subdivisions:z.number().int().min(1).max(16)}),
    z.strictObject({type:z.literal("revolve"),profile:z.array(profilePoint).min(2).max(48),solid:z.boolean(),segments:z.number().int().min(3).max(64)}),
    z.strictObject({type:z.literal("boolean"),operation:z.enum(["union","difference","intersection"]),left:operand,right:operand,
      steps:z.array(z.strictObject({operation:z.enum(["union","difference","intersection"]),operand})).min(1).max(6).optional()}),
  ]),
});
const index = z.number().int().min(0).max(511);
const geometry = z.discriminatedUnion("kind", [
  generated,
  z.strictObject({ kind: z.literal("group") }),
  z.strictObject({
    kind: z.literal("mesh"), vertices: z.array(vector).min(3).max(512),
    faces: z.array(z.tuple([index, index, index])).min(1).max(1024),
  }),
  z.strictObject({
    kind: z.literal("sweep"),
    stations: z.array(z.strictObject({ center: vector, radius: length, bore: length.optional() })).min(2).max(17),
  }),
  z.strictObject({ kind: z.literal("box"), size: dimensions }),
  z.strictObject({ kind: z.literal("cylinder"), radius: length, length }),
  z.strictObject({ kind: z.literal("tube"), outerRadius: length, innerRadius: length, length }),
  z.strictObject({ kind: z.literal("profile"), outline: profileLoop, holes: z.array(profileLoop).max(8).optional(), length }),
  z.strictObject({ kind: z.literal("dimension"), from: anchor, to: anchor }),
  studioArrowGeometrySchema,
  z.strictObject({ kind: z.literal("polyline"), points: z.array(vector).min(2).max(256) }),
  z.strictObject({
    kind: z.literal("curve"), points: z.array(vector).min(2).max(32), samples: z.number().int().min(2).max(128),
  }),
  studioPlotGeometrySchema,
  z.strictObject({
    kind: z.literal("vectorField"), unit, pulseHz:z.number().min(.05).max(4).optional(), labelBelow:z.boolean().optional(), scale: z.number().min(0.000001).max(1000),
    samples: z.array(z.strictObject({ position: vector, vector })).min(1).max(64),
  }),
  studioNoteGeometrySchema,
]);

const cutOptions = {
  offset: coordinate,
  keep: z.enum(["positive", "negative"]),
};
const cut = z.union([
  z.strictObject({ axis: coordinateAxis, ...cutOptions }),
  z.strictObject({
    normal: vector.refine(normal => Math.hypot(...normal) >= 1e-9, "A cut plane needs a nonzero normal."),
    ...cutOptions,
  }),
]);

const camera = z.strictObject({ eye: vector, target: vector }).refine(({ eye, target }) => {
  const distance = Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]);
  return distance >= 0.05 && distance <= 1000;
}, { message: "Camera and target must be between 0.05 and 1,000 metres apart." });

export const finishSchema = z.enum(["satin", "steel", "concrete", "timber", "water", "signal"]);
export type Finish = z.infer<typeof finishSchema>;

const object = z.strictObject({
  id: studioId, label: title, position: vector, rotation: vector,
  parentId: studioId.optional(),
  color, finish: finishSchema.optional(), visible: z.boolean(), opacity, geometry, cut: cut.nullable(),
});

const newObject = object.extend({
  position: vector.default([0, 0, 0]),
  rotation: vector.default([0, 0, 0]),
  color: color.default("#70c7bd"),
  visible: z.boolean().default(true),
  opacity: opacity.default(1),
  cut: cut.nullable().default(null),
});

const name = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/);
const scalar = z.number().min(-1e12).max(1e12);
const checkTerm = z.union([
  z.strictObject({quantity:name}),
  z.strictObject({value:scalar,unit}),
  z.strictObject({lengthOf:studioId}),
  z.strictObject({product:z.tuple([name,name])}),
]);
const beamSpec=z.strictObject({
  span:name, shear:studioId, moment:studioId,
  loads:z.array(z.discriminatedUnion("kind",[
    z.strictObject({kind:z.literal("point"),x:name,force:name}),
    z.strictObject({kind:z.literal("uniform"),from:name,to:name,intensity:name}),
  ])).min(1).max(8),
});
const model = z.strictObject({
  beam:beamSpec.optional(),
  traces:z.array(z.strictObject({
    id:studioId,variable:name,expression,samples:z.number().int().min(2).max(256),
  })).min(1).max(8).optional(),
  steps:z.array(z.strictObject({
    title, quantity:name, targets:z.array(studioId).min(1).max(8),
    digits:z.number().int().min(0).max(8).optional(),
    why:z.string().trim().min(1).max(160).optional(),
    unitsCheck:z.string().trim().min(1).max(100).optional(),
    cue:studioId.optional(),
    termLinks:z.record(name,studioId).optional(),
  })).min(1).max(12).optional(),
  checks:z.array(z.strictObject({
    name, left:z.array(checkTerm).min(1).max(8), right:checkTerm,
    relation:z.enum(["eq","gte","lte"]).optional(),
    tolerance:z.number().min(0).max(1e6).optional(),
  })).min(1).max(16).optional(),
  inputs: z.array(z.strictObject({name, value: scalar, unit, min: scalar.optional(), max: scalar.optional()})).min(1).max(32),
  formulas: z.array(z.strictObject({name, expression, unit})).max(64),
  bindings: z.array(z.strictObject({
    id: studioId, path: z.string().regex(/^(geometry|rotation|position|cut|opacity)(\.[A-Za-z0-9_]+){0,7}$/).max(96),
    expression, digits: z.number().int().min(0).max(8).optional(),
    prefix: z.string().max(80).optional(), suffix: z.string().max(40).optional(),
  })).max(512),
});
export type StudioModel = z.infer<typeof model>;
export const studioStageSchema = z.strictObject({
  model: model.optional(),
  camera, isolatedId: studioId.optional(),
  objects: z.array(object).max(maximumObjects),
});
const cueDuration = z.number().int().min(100).max(15000);
const fraction = z.number().min(0).max(1);
const tracks = z.array(z.strictObject({
  id: studioId,
  window: z.tuple([fraction, fraction]).optional(),
  easing: z.tuple([fraction, fraction]).optional(),
  handles: z.tuple([vector, vector]).optional(),
  spin: z.strictObject({ axis: coordinateAxis, turns: z.number().int().min(-12).max(12) }).optional(),
})).min(1).max(maximumObjects).optional();
const inputTracks = z.array(z.strictObject({
  name,
  keys: z.array(z.strictObject({at:fraction.gt(0).lt(1), value:scalar})).max(12),
  easing: z.tuple([fraction,fraction]).optional(),
})).min(1).max(8).optional();
const studioCueSchema = z.strictObject({ id: studioId, label: title, durationMs: cueDuration, tracks, inputTracks, state: studioStageSchema });
export const maximumStudioCues = 16;

const inspection = z.strictObject({
  targets: z.array(studioId).min(1).max(8),
  allowOrbit: z.boolean().optional(),
  diagram: z.boolean().optional(),
  overlayArrows: z.array(studioId).max(8).optional(),
  pins: z.array(z.strictObject({id:studioId, surface:z.boolean().optional()})).min(1).max(8).optional(),
});
const lessonPlan = z.strictObject({
  goal:z.string().trim().min(1).max(240),
  assumptions:z.array(z.string().trim().min(1).max(160)).max(8).optional(),
  focus:z.array(z.strictObject({id:studioId,role:title})).min(1).max(12),
  hold:z.array(name).max(16).optional(),
  checks:z.array(name).max(16).optional(),
});
export const lessonSchema=lessonPlan.extend({
  hold:z.array(z.strictObject({name,value:z.number().min(-1e15).max(1e15),unit})).max(16),
});
const handleSchema=z.union([
  z.strictObject({id:studioId,anchor:z.literal(true)}),
  z.strictObject({id:studioId,end:z.enum(["from","to"])}),
  z.strictObject({id:studioId,point:vector}),
]);
export type StudioHandle=z.infer<typeof handleSchema>;
const controlSchema=z.strictObject({name,handle:handleSchema.optional(),step:z.number().positive(),label:z.string().trim().min(1).max(36)});
export type StudioControl=z.infer<typeof controlSchema>;
const exploreSchema=controlSchema.extend({additional:z.array(controlSchema).min(1).max(3).optional()});
export function explorationControls(scene:StudioScene):StudioControl[]{
  return scene.explore?[scene.explore,...scene.explore.additional??[]]:[];
}
const detailSchema = z.strictObject({
  id: studioId, title, reference:studioId.optional(), quantity:name.optional(),
  mode:z.enum(["overlay","split"]).optional(),
});
export const studioSceneSchema = studioStageSchema.extend({
  explore: exploreSchema.optional(),
  detail: detailSchema.optional(),
  lesson:lessonSchema.optional(),
  inspection: inspection.optional(),
  schemaVersion: z.literal(1), revision, title,
  timeline: z.array(studioCueSchema).max(maximumStudioCues).optional(),
});

const studioCommandSchema = z.discriminatedUnion("op", [
  z.strictObject({op:z.literal("explore"),explore:exploreSchema.nullable()}),
  z.strictObject({op:z.literal("detail"),detail:detailSchema.nullable()}),
  inspection.extend({op:z.literal("inspect")}),
  z.strictObject({op:z.literal("lesson"),lesson:lessonPlan.nullable()}),
  z.strictObject({ op: z.literal("model"), model: model.nullable() }),
  z.strictObject({ op: z.literal("set"), name, value: scalar }),
  z.strictObject({ op: z.literal("add"), object: newObject }),
  z.strictObject({ op: z.literal("transform"), id: studioId, position: vector.optional(), rotation: vector.optional() }),
  z.strictObject({ op: z.literal("style"), id: studioId, label: title.optional(), color: color.optional(), finish: finishSchema.optional(),
    visible: z.boolean().optional(), opacity: opacity.optional() }),
  z.strictObject({ op: z.literal("geometry"), id: studioId, geometry }),
  z.strictObject({ op: z.literal("cut"), id: studioId, cut: cut.nullable() }),
  z.strictObject({ op: z.literal("group"), id: studioId, label: title, memberIds: z.array(studioId).min(2).max(maximumObjects) }),
  z.strictObject({ op: z.literal("ungroup"), id: studioId }),
  z.strictObject({ op: z.literal("reparent"), id: studioId, parentId: studioId.nullable() }),
  z.strictObject({ op: z.literal("duplicate"), id: studioId, newId: studioId, offset: vector.optional() }),
  z.strictObject({ op: z.literal("isolate"), id: studioId.nullable() }),
  z.strictObject({ op: z.literal("cue_capture"), id: studioId, label: title, durationMs: cueDuration, tracks, inputTracks }),
  z.strictObject({ op: z.literal("cue_remove"), id: studioId }),
  z.strictObject({ op: z.literal("remove"), id: studioId }),
  z.strictObject({ op: z.literal("frame"), id: studioId, view: z.enum(["iso", "front", "top", "right"]) }),
  z.strictObject({ op: z.literal("camera"), camera }),
  z.strictObject({ op: z.literal("title"), title }),
  z.strictObject({ op: z.literal("clear") }),
]);

export const studioRequestSchema = z.strictObject({
  baseRevision: revision,
  commands: z.array(studioCommandSchema).min(1).max(160),
});

export const studioHistorySchema = z.strictObject({
  baseRevision: revision,
  direction: z.enum(["undo", "redo"]),
});

export const studioReceiptSchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), scene: studioSceneSchema }),
  z.strictObject({ ok: z.literal(false), message: z.string(), scene: studioSceneSchema }),
]);

export type Vec3 = z.infer<typeof vector>;
export type StudioAnchor = z.infer<typeof anchor>;
export type StudioCut = z.infer<typeof cut>;
export type StudioCamera = z.infer<typeof camera>;
export type StudioScene = z.infer<typeof studioSceneSchema>;
export type StudioStage = z.infer<typeof studioStageSchema>;
export type StudioCue = z.infer<typeof studioCueSchema>;
export type StudioObject = z.infer<typeof object>;
export type StudioGeometry = z.infer<typeof geometry>;
export type StudioCommand = z.input<typeof studioCommandSchema>;
export type StudioRequest = z.input<typeof studioRequestSchema>;
export type StudioReceipt = z.infer<typeof studioReceiptSchema>;

export interface StudioBridge {
  load(): Promise<StudioScene>;
  reportView(report: StudioViewReport): Promise<void>;
  subscribe(listener: (scene: StudioScene) => void): () => void;
  apply(request: StudioRequest): Promise<StudioReceipt>;
  history(request: z.infer<typeof studioHistorySchema>): Promise<StudioReceipt>;
}

declare global {
  interface Window {
    studio: StudioBridge;
  }
}

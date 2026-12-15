import {generatedGeometry} from "./procedural.js";
import { evaluateModel } from "./parameters.js";
import { z } from "zod";
import { createStudioGraph, type StudioGraph } from "./studio-graph.js";
import { resolveDimension } from "./studio-measurements.js";
import type { StudioObject, StudioScene } from "./studio.js";

const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,47}$/);
const revision = z.number().int().nonnegative();
const coordinate = z.number().min(-20000).max(20000);
const vector = z.tuple([coordinate, coordinate, coordinate]);
const camera = z.strictObject({ eye: vector, target: vector });
const mode = z.enum(["edit", "preview", "compare"]);
const finding = z.strictObject({
  id,
  issue: z.enum(["hidden","outside","clipped","small","blocked","partial","unconfirmed","label-overlap","label-clipped"]),
  blocker: id.optional(),
  intentional: z.literal(true).optional(),
});
const findings = z.array(finding).max(256);
const viewport = z.strictObject({
  handle:id.optional(),
  handles:z.array(z.strictObject({name:id,id})).min(1).max(4).optional(),
  detail:z.strictObject({id,mode:z.enum(["overlay","split"]),zoom:z.number().min(1).max(3)}).optional(),
  step:z.number().int().min(0).max(11).optional(),
  warnings: findings.optional(),
  inspection: z.strictObject({
    targets: z.array(id).min(1).max(8),
    action: z.enum(["unchanged","reframed","orbited","manual"]),
    before: findings, remaining: findings,
    zoom: z.number().min(1).max(8).optional(),
    pins: z.array(z.strictObject({
      id, state:z.enum(["clear","blocked","moved","outside","unavailable"]),
      blocker:id.optional(), point:vector.optional(),
    })).min(1).max(8).optional(),
    raster: z.strictObject({
      width:z.number().int().min(1).max(256),height:z.number().int().min(1).max(256),
      coverage:z.array(z.strictObject({id,pixels:z.number().int().min(0).max(65536)})).max(8),
      silhouettes:z.array(z.strictObject({id,total:z.number().int().positive().max(65536),
        shown:z.number().int().nonnegative().max(65536)})).max(8).optional(),
    }).optional(),
    samples: z.array(z.strictObject({id, tested:z.number().int().min(0).max(12), clear:z.number().int().min(0).max(12)})).max(8),
  }).optional(),
  width: z.number().int().positive().max(32768),
  height: z.number().int().positive().max(32768),
  camera,
  objects: z.array(z.strictObject({
    id,
    bounds:z.tuple([vector,vector]).refine(([lo,hi])=>lo.every((v,i)=>v<=hi[i])).optional(),
    framing: z.strictObject({
      widthPx: z.number().int().min(0).max(32768),
      heightPx: z.number().int().min(0).max(32768),
      clipped: z.boolean(),
    }).optional(),
    state: z.enum(["hidden", "outside", "in-frame", "visible"]),
  })).max(120),
});
const viewReport = z.strictObject({
  revision, mode, selectedId: id.nullable(), views: z.array(viewport).min(1).max(2),
});
export const studioViewReportSchema = viewReport.refine(report => {
  return report.views.length === (report.mode === "compare" ? 2 : 1)
    && report.views.every(view => new Set(view.objects.map(item => item.id)).size === view.objects.length);
});

const change = z.strictObject({
  revision, action: z.enum(["apply", "undo", "redo"]),
  added: z.array(id), removed: z.array(id), edited: z.array(id), affected: z.array(id),
  cameraChanged: z.boolean(), isolationChanged: z.boolean(),
  timelineChanged: z.boolean(), titleChanged: z.boolean(),
});

export const studioObservationSchema = z.strictObject({
  revision, title: z.string(), camera, isolatedId: id.nullable(),
  objects: z.array(z.strictObject({
    id, label: z.string(), kind: z.string(), parentId: id.nullable(),
    position: vector, rotation: vector, visible: z.boolean(),
  })).max(120),
  fields:z.array(z.strictObject({id,unit:z.string().max(24),low:z.number(),high:z.number(),factor:z.number()})).max(120).optional(),
  quantities: z.array(z.strictObject({name:z.string(),value:z.number(),unit:z.string()})).max(100).optional(),
  lastChange: change.nullable(), view: viewReport.nullable(),
});

export type StudioViewport = z.infer<typeof viewport>;
export type StudioViewReport = z.infer<typeof studioViewReportSchema>;
export type StudioChange = z.infer<typeof change>;

function same(first: unknown, second: unknown) {
  return JSON.stringify(first) === JSON.stringify(second);
}

function worldValues(scene: StudioScene, graph: StudioGraph, object: StudioObject) {
  if (object.geometry.kind === "dimension") {
    const { from, to } = resolveDimension(scene, object.geometry, graph);
    return [...from, ...to];
  }
  if (object.geometry.kind === "note" && object.geometry.anchor) return graph.anchorPoint(object.geometry.anchor);
  return graph.matrix(object.id).elements;
}

export function describeStudioChange(before: StudioScene, after: StudioScene, action: StudioChange["action"]): StudioChange {
  const beforeGraph = createStudioGraph(before);
  const afterGraph = createStudioGraph(after);
  const previous = new Map(before.objects.map(object => [object.id, object]));
  const added: string[] = [];
  const edited: string[] = [];
  const affected: string[] = [];
  for (const object of after.objects) {
    const prior = previous.get(object.id);
    if (!prior) {
      added.push(object.id);
      continue;
    }
    previous.delete(object.id);
    if (!same(prior, object)) {
      edited.push(object.id);
      continue;
    }
    const from = worldValues(before, beforeGraph, prior);
    const to = worldValues(after, afterGraph, object);
    if (from.some((value, index) => Math.abs(value - to[index]) > 1e-9)
      || beforeGraph.visible(object.id) !== afterGraph.visible(object.id)
      || beforeGraph.opacity(object.id) !== afterGraph.opacity(object.id)) {
      affected.push(object.id);
    }
  }
  return {
    revision: after.revision, action, added, removed: [...previous.keys()], edited, affected,
    cameraChanged: !same(before.camera, after.camera), isolationChanged: before.isolatedId !== after.isolatedId,
    timelineChanged: !same(before.timeline, after.timeline), titleChanged: before.title !== after.title,
  };
}

export function describeStudio(scene: StudioScene, lastChange: StudioChange | null, view: StudioViewReport | null) {
  const graph = createStudioGraph(scene);
  const fields=scene.objects.flatMap(({id,geometry:g})=>{
    if(g.kind!=="generated" || !g.field)return [];
    const values=generatedGeometry(g).values!;
    return [{id,unit:g.field.unit,low:Math.min(...values),high:Math.max(...values),factor:g.field.factor??1}];
  });
  return {
    ...(fields.length && {fields}),
    revision: scene.revision, title: scene.title, camera: scene.camera, isolatedId: scene.isolatedId ?? null,
    objects: scene.objects.map(object => ({
      id: object.id, label: object.label, kind: object.geometry.kind, parentId: object.parentId ?? null,
      position: object.position, rotation: object.rotation, visible: graph.visible(object.id),
    })),
    ...(scene.model && {quantities:evaluateModel(scene.model).quantities}),
    lastChange, view: view?.revision === scene.revision ? view : null,
  };
}

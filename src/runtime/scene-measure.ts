import { z } from "zod";
import { createStudioGraph } from "../shared/studio-graph.js";
import { resolveDimension } from "../shared/studio-measurements.js";
import { isStudioDrawing, studioDrawingBounds } from "../shared/studio-drawing.js";
import { freeformPoints } from "../shared/studio-sweep.js";
import { generatedGeometry } from "../shared/procedural.js";
import { isCuttable } from "../shared/studio-solids.js";
import { evaluateModel } from "../shared/parameters.js";
import { explorationControls, maximumStudioCues, studioIdSchema, type StudioObject, type StudioScene, type Vec3 } from "../shared/studio.js";

const vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

export const measureInputSchema = z.strictObject({
  ids: z.array(studioIdSchema).max(24).optional(),
  from: studioIdSchema.optional(),
  to: studioIdSchema.optional(),
});

const boundsSchema = z.strictObject({
  id: studioIdSchema,
  label: z.string(),
  kind: z.string(),
  visible: z.boolean(),
  center: vec3Schema,
  min: vec3Schema,
  max: vec3Schema,
  size: vec3Schema,
});

export const measureOutputSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  objects: z.array(boundsSchema),
  pair: z.strictObject({
    from: studioIdSchema,
    to: studioIdSchema,
    centerDistanceM: z.number(),
    clearanceM: z.number(),
    overlapping: z.boolean(),
  }).optional(),
  quantities: z.array(z.strictObject({
    name: z.string(),
    value: z.number(),
    unit: z.string(),
  })).optional(),
  collisions: z.array(z.strictObject({
    a: studioIdSchema,
    b: studioIdSchema,
    penetrationM: z.number(),
  })).optional(),
});

export const capabilitiesOutputSchema = z.strictObject({
  geometries: z.array(z.string()),
  generatedRecipes: z.array(z.string()),
  solvers: z.array(z.string()),
  tools: z.array(z.string()),
  limits: z.strictObject({
    maxObjects: z.number().int(),
    maxCommandsPerBatch: z.number().int(),
    maxCues: z.number().int(),
    maxControls: z.number().int(),
    units: z.string(),
  }),
  active: z.strictObject({
    revision: z.number().int().nonnegative(),
    objectCount: z.number().int().nonnegative(),
    controls: z.array(z.string()),
    cues: z.array(z.string()),
    snapshots: z.array(z.string()),
    hasModel: z.boolean(),
    hasLesson: z.boolean(),
  }),
});

const round = (v: number) => Number(v.toFixed(6));

function boxCorners(hx: number, hy: number, hz: number): Vec3[] {
  const out: Vec3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    out.push([sx * hx, sy * hy, sz * hz]);
  }
  return out;
}

function localSamples(scene: StudioScene, object: StudioObject, graph: ReturnType<typeof createStudioGraph>): Vec3[] {
  const g = object.geometry;
  switch (g.kind) {
    case "box": return boxCorners(g.size[0] / 2, g.size[1] / 2, g.size[2] / 2);
    case "cylinder": return boxCorners(g.radius, g.radius, g.length / 2);
    case "tube": return boxCorners(g.outerRadius, g.outerRadius, g.length / 2);
    case "arrow": return [[0, 0, 0], g.vector];
    case "polyline": return g.points;
    case "profile": {
      const xs = g.outline.map(([x]) => x);
      const ys = g.outline.map(([, y]) => y);
      const hz = g.length / 2;
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      return [
        [minX, minY, -hz], [maxX, minY, -hz], [maxX, maxY, -hz], [minX, maxY, -hz],
        [minX, minY, hz], [maxX, minY, hz], [maxX, maxY, hz], [minX, maxY, hz],
      ];
    }
    case "mesh":
    case "sweep": return freeformPoints(g);
    case "generated": return generatedGeometry(g).points;
    case "dimension": {
      const { from, to } = resolveDimension(scene, g, graph);
      return [from, to];
    }
    case "note":
      return [g.anchor ? graph.anchorPoint(g.anchor) : graph.point(object.id, [0, 0, 0])];
    case "group":
      return [[0, 0, 0]];
    default: {
      if (isStudioDrawing(g)) {
        const { center, radius } = studioDrawingBounds(g);
        return boxCorners(radius, radius, radius).map(([dx, dy, dz]) => [center[0] + dx, center[1] + dy, center[2] + dz]);
      }
      return [[0, 0, 0]];
    }
  }
}

export function worldBounds(scene: StudioScene, object: StudioObject, graph = createStudioGraph(scene)) {
  const g = object.geometry;
  const alreadyWorld = g.kind === "dimension" || g.kind === "note";
  const samples = localSamples(scene, object, graph);
  const world = alreadyWorld ? samples : samples.map(p => graph.point(object.id, p));
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of world) {
    for (const i of [0, 1, 2] as const) {
      if (p[i] < min[i]) min[i] = p[i];
      if (p[i] > max[i]) max[i] = p[i];
    }
  }
  const center: Vec3 = [round((min[0] + max[0]) / 2), round((min[1] + max[1]) / 2), round((min[2] + max[2]) / 2)];
  const size: Vec3 = [round(max[0] - min[0]), round(max[1] - min[1]), round(max[2] - min[2])];
  return {
    id: object.id,
    label: object.label,
    kind: g.kind,
    visible: graph.visible(object.id),
    center,
    min: [round(min[0]), round(min[1]), round(min[2])] as Vec3,
    max: [round(max[0]), round(max[1]), round(max[2])] as Vec3,
    size,
  };
}

export function detectCollisions(scene: StudioScene, toleranceM = 0.02) {
  const graph = createStudioGraph(scene);
  const solids = scene.objects
    .filter(o => isCuttable(o.geometry) && graph.visible(o.id) && graph.opacity(o.id) >= 0.85)
    .map(o => worldBounds(scene, o, graph));
  const collisions: { a: string; b: string; penetrationM: number }[] = [];
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      const a = solids[i], b = solids[j];
      const overlaps = ([0, 1, 2] as const).map(k => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]));
      const minOverlap = Math.min(...overlaps);
      if (minOverlap > toleranceM) {
        collisions.push({ a: a.id, b: b.id, penetrationM: round(minOverlap) });
      }
    }
  }
  return collisions;
}

export function measureScene(scene: StudioScene, raw: unknown = {}): z.output<typeof measureOutputSchema> {
  const input = measureInputSchema.parse(raw);
  const graph = createStudioGraph(scene);
  const byId = new Map(scene.objects.map(o => [o.id, o]));
  const requested = input.ids?.length
    ? input.ids
    : scene.objects
        .filter(o => o.geometry.kind !== "group" && o.geometry.kind !== "note" && graph.visible(o.id))
        .slice(0, 24)
        .map(o => o.id);
  const targetIds = new Set(requested);
  if (input.from) targetIds.add(input.from);
  if (input.to) targetIds.add(input.to);

  const objects = [...targetIds].map(id => {
    const obj = byId.get(id);
    if (!obj) throw new Error(`Object '${id}' does not exist in this scene.`);
    return worldBounds(scene, obj, graph);
  });

  let pair: z.output<typeof measureOutputSchema>["pair"];
  if (input.from || input.to) {
    if (!input.from || !input.to) throw new Error("Provide both 'from' and 'to' object IDs to measure a pair.");
    const a = objects.find(o => o.id === input.from)!;
    const b = objects.find(o => o.id === input.to)!;
    const centerDistanceM = round(Math.hypot(
      b.center[0] - a.center[0],
      b.center[1] - a.center[1],
      b.center[2] - a.center[2],
    ));
    const gaps = ([0, 1, 2] as const).map(i => Math.max(a.min[i] - b.max[i], b.min[i] - a.max[i]));
    const overlapping = gaps.every(gap => gap < -1e-6);
    const clearanceM = overlapping
      ? round(Math.max(...gaps))
      : round(Math.hypot(...gaps.map(g => Math.max(0, g))));
    pair = { from: input.from, to: input.to, centerDistanceM, clearanceM, overlapping };
  }

  const quantities = scene.model
    ? evaluateModel(scene.model).quantities.map(q => ({ name: q.name, value: round(q.value), unit: q.unit }))
    : undefined;
  const collisions = detectCollisions(scene);

  return {
    revision: scene.revision,
    objects,
    ...(pair && { pair }),
    ...(quantities && { quantities }),
    ...(collisions.length ? { collisions } : {}),
  };
}

export function describeCapabilities(scene: StudioScene, snapshots: string[] = []): z.output<typeof capabilitiesOutputSchema> {
  return {
    geometries: ["box", "cylinder", "tube", "profile", "mesh", "sweep", "generated", "arrow", "polyline", "curve", "plot", "vectorField", "dimension", "note", "group"],
    generatedRecipes: ["loft", "revolve", "boolean", "surface", "particles"],
    solvers: ["section_analyze", "beam_analyze", "cele_analyze(weir|hydrostatic|rankine|mohr|truss2d|vertical_curve|horizontal_curve)", "model.beam", "model.traces", "model.checks"],
    tools: ["scene_inspect", "scene_observe", "scene_measure", "scene_verify", "scene_capabilities", "scene_snapshot", "section_analyze", "beam_analyze", "cele_analyze"],
    limits: {
      maxObjects: 120,
      maxCommandsPerBatch: 160,
      maxCues: maximumStudioCues,
      maxControls: 4,
      units: "metres, radians, +Y up",
    },
    active: {
      revision: scene.revision,
      objectCount: scene.objects.length,
      controls: explorationControls(scene).map(c => c.name),
      cues: (scene.timeline ?? []).map(c => c.id),
      snapshots,
      hasModel: Boolean(scene.model),
      hasLesson: Boolean(scene.lesson),
    },
  };
}

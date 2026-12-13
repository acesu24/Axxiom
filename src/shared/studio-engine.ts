import {
  explorationControls, maximumStudioCues, studioSceneSchema, type StudioCamera, type StudioGeometry,
  type StudioObject, type StudioScene, type StudioStage, type Vec3,
  studioRequestSchema,
} from "./studio.js";
import type { z } from "zod";
import { changeParent, duplicateObjects, groupObjects } from "./studio-assemblies.js";
import { isStudioDrawing, studioDrawingBounds, validateStudioDrawing, type StudioDrawing } from "./studio-drawing.js";
import { createStudioGraph, hasAnchoredPosition, type StudioGraph } from "./studio-graph.js";
import {handlePoint} from "./spatial-handle.js";
import { resolveDimension } from "./studio-measurements.js";
import { generatedGeometry } from "./procedural.js";
import { compatibleModels, resolveModel, evaluateModel } from "./parameters.js";
import { validateProfile } from "./studio-profiles.js";
import { verifyEngineering } from "./engineering-checks.js";
import {captureLesson,verifyLesson} from "./teaching-context.js";
import { freeformPoints, validateFreeform } from "./studio-sweep.js";
import { isCuttable, studioCutRange } from "./studio-solids.js";

const frameDirections = {
  iso: [0.95, 0.66, 1],
  front: [0, 0, 1],
  top: [0, 1, 0],
  right: [1, 0, 0],
} satisfies Record<string, Vec3>;

export function blankStudio(): StudioScene {
  return {
    schemaVersion: 1,
    revision: 0,
    title: "Untitled scene",
    camera: { eye: [6, 4, 7], target: [0, 0, 0] },
    objects: [],
  };
}

function validateObject(object: StudioObject) {
  const { geometry, cut } = object;
  if (geometry.kind === "mesh" || geometry.kind === "sweep") validateFreeform(geometry);
  if (geometry.kind === "tube" && geometry.innerRadius >= geometry.outerRadius) {
    throw new Error(`${object.id}: the tube's inner radius must be smaller than its outer radius.`);
  }
  if (geometry.kind === "profile") validateProfile(geometry.outline, geometry.holes);
  if (isStudioDrawing(geometry)) validateStudioDrawing(geometry);
  if (hasAnchoredPosition(object) && [...object.position, ...object.rotation].some(value => value !== 0)) {
    throw new Error(`${object.id}: edit its anchor to move it.`);
  }
  if (geometry.kind === "arrow" && Math.hypot(...geometry.vector) < 0.005) {
    throw new Error(`${object.id}: the arrow needs a direction and nonzero length.`);
  }
  if (geometry.kind === "polyline") {
    const [first, ...rest] = geometry.points;
    if (!rest.some(point => point.some((coordinate, index) => coordinate !== first[index]))) {
      throw new Error(`${object.id}: a path needs at least two distinct points.`);
    }
  }
  if (!cut) return;
  if (geometry.kind === "generated" && geometry.recipe.type === "particles" && geometry.recipe.drift)
    throw new Error("Remove particle drift before applying a cut.");

  if (!isCuttable(geometry)) throw new Error(`${object.id}: a cut requires a solid.`);
  const [start, end] = studioCutRange(geometry, cut);
  if (cut.offset <= start || cut.offset >= end) {
    throw new Error(`${object.id}: the cut plane must pass through the solid.`);
  }
}

export function validateStudioScene(raw: unknown): StudioScene {
  const scene = studioSceneSchema.parse(raw);
  validateStage(scene);
  if(scene.lesson)verifyLesson(scene.lesson,scene);
  if (scene.inspection) {
    const targets = scene.inspection.targets;
    const pins = scene.inspection.pins ?? [];
    const seenPins = new Set<string>();
    for (const pin of pins) {
      const geometry = scene.objects.find(o=>o.id===pin.id)?.geometry;
      if (seenPins.has(pin.id) || geometry?.kind!=="note" || !geometry.anchor)
        throw new Error("Inspect distinct anchored notes only.");
      seenPins.add(pin.id);
    }
    const arrows = scene.inspection.overlayArrows ?? [];
    if (new Set(arrows).size !== arrows.length ||
        arrows.some(id=>!scene.objects.some(o=>o.id===id && o.geometry.kind==="arrow")))
      throw new Error("Overlay arrows must be distinct existing arrows.");
    if (new Set(targets).size !== targets.length) throw new Error("Inspection targets must be distinct.");
    for (const id of targets) {
      const item = scene.objects.find(o=>o.id===id);
      if (!item || item.geometry.kind==="group" || item.geometry.kind==="note")
        throw new Error("Inspect existing geometry or a dimension, not a group or note: "+id);
    }
  }
  if (!scene.timeline?.length) delete scene.timeline;
  const ids = new Set<string>();
  for (const [index,cue] of (scene.timeline ?? []).entries()) {
    if (ids.has(cue.id)) throw new Error(`Timeline cue '${cue.id}' already exists.`);
    ids.add(cue.id);
    validateStage(cue.state);
    if (cue.inputTracks) {
      const from=scene.timeline?.[index-1]?.state.model, to=cue.state.model;
      if (!from || !to || !compatibleModels(from,to))
        throw new Error("Input tracks need adjacent cues with matching models.");
      const names=new Set<string>();
      for (const {name,keys} of cue.inputTracks) {
        const param=to.inputs.find(p=>p.name===name);
        if (!param || names.has(name)) throw new Error("Use a distinct existing input for each track.");
        names.add(name);
        for (const [i,key] of keys.entries()) {
          if (i && key.at<=keys[i-1].at) throw new Error("Input keys must increase in time.");
          if (key.value<(param.min??-Infinity) || key.value>(param.max??Infinity))
            throw new Error("Track exceeds input limits for "+name);
        }
      }
    }
    const seen = new Set<string>();
    for (const track of cue.tracks ?? []) {
      const target = cue.state.objects.find(o => o.id === track.id);
      if (!target || seen.has(track.id)) throw new Error("Each motion track needs a distinct existing target.");
      if (track.window && track.window[0] >= track.window[1]) throw new Error("Motion must end after it starts.");
      if (hasAnchoredPosition(target) && (track.handles || track.spin)) throw new Error("Animate the anchor's target instead.");
      seen.add(track.id);
    }
  }
  const controls=explorationControls(scene);
  if(new Set(controls.map(c=>c.name)).size!==controls.length ||
      new Set(controls.map(c=>c.label.toLowerCase())).size!==controls.length)
    throw new Error("Each exploration control needs a distinct input and label.");
  const handles=controls.flatMap(c=>c.handle?[JSON.stringify(c.handle)]:[]);
  if(new Set(handles).size!==handles.length)throw new Error("Use distinct drag handles.");
  for(const control of controls){
    const input=scene.model?.inputs.find(i=>i.name===control.name);
    if(!input || input.min===undefined || input.max===undefined || input.min>=input.max)
      throw new Error("Exploration requires a model input with distinct minimum and maximum values.");
    if(control.handle)handlePoint(scene,control.handle);
    const count=(input.max-input.min)/control.step;
    const index=(input.value-input.min)/control.step;
    if(count<.99999999 || count>10000.00000001 || Math.abs(count-Math.round(count))>1e-8 ||
        Math.abs(index-Math.round(index))>1e-8)
      throw new Error("Exploration step must reach the current value and both limits in 1 to 10000 intervals.");
    if(scene.lesson?.hold.some(q=>q.name===input.name))
      throw new Error("A protected lesson input cannot be explored.");
  }
  const detail=scene.detail;
  if(detail){
    const reference=scene.timeline?.find(c=>c.id===detail.reference)?.state;
    if((detail.reference || detail.mode==="split") && !reference) throw new Error("Detail requires an existing reference cue.");
    let unit:string|undefined;
    for(const stage of reference?[scene,reference]:[scene]){
      const g=stage.objects.find(o=>o.id===detail.id)?.geometry;
      if(!g || !isCuttable(g) || (g.kind==="generated" && g.recipe.type==="particles"))
        throw new Error("Detail requires a solid with the same ID in each view.");
      if(detail.quantity){
        const model=stage.model;
        const q=model && evaluateModel(model).quantities.find(q=>q.name===detail.quantity);
        if(!q || (unit!==undefined && q.unit!==unit)) throw new Error("Detail requires a matching quantity and unit.");
        unit=q.unit;
      }
    }
  }
  return scene;
}

export function validateStage(scene: StudioStage, preview = false) {
  if (scene.model && !preview) scene.objects = resolveModel(scene).objects;
  if (scene.isolatedId === undefined) delete scene.isolatedId;
  const ids = new Set<string>();
  let faces = 0;
  for (const entry of scene.objects) {
    const shape = entry.geometry;
    if (shape.kind === "generated") {
      const generated = generatedGeometry(shape);
      faces += generated.faces.length || generated.points.length;
    }
    if (shape.kind === "mesh") faces += shape.faces.length;
    if (shape.kind === "sweep") faces += 4 * 32 * (6 * (shape.stations.length - 1) + 1);
    if (faces > 65000) throw new Error("Reduce generated samples, mesh faces or sweep stations in this scene.");
    if (entry.parentId === undefined) delete entry.parentId;
    if (entry.geometry.kind === "note" && entry.geometry.anchor === undefined) delete entry.geometry.anchor;
    if (entry.geometry.kind === "profile" && !entry.geometry.holes?.length) delete entry.geometry.holes;
    if (ids.has(entry.id)) throw new Error(`Object ID '${entry.id}' already exists.`);
    ids.add(entry.id);
    validateObject(entry);
  }
  const graph = createStudioGraph(scene);
  for (const entry of scene.objects) {
    graph.matrix(entry.id);
    if (entry.geometry.kind === "dimension") resolveDimension(scene, entry.geometry, graph);
    if (entry.geometry.kind === "note" && entry.geometry.anchor) graph.anchorPoint(entry.geometry.anchor);
  }
  if (scene.isolatedId && !ids.has(scene.isolatedId)) throw new Error("The isolated object is missing.");
  for(const step of scene.model?.steps??[]){
    if(!scene.model?.formulas.some(f=>f.name===step.quantity))
      throw new Error("Derivation step needs a model formula: "+step.quantity);
    if(step.targets.some(id=>!ids.has(id)) || new Set(step.targets).size!==step.targets.length)
      throw new Error("Derivation targets must be distinct existing IDs.");
  }
  verifyEngineering(scene,graph);
}

type Primitive = Exclude<StudioGeometry, StudioDrawing | { kind: "dimension" | "profile" | "group" | "mesh" | "sweep" | "generated" }>;

function frameRadius(geometry: Primitive): number {
  switch (geometry.kind) {
    case "box": return Math.hypot(...geometry.size) / 2;
    case "cylinder": return Math.hypot(geometry.radius, geometry.length / 2);
    case "tube": return Math.hypot(geometry.outerRadius, geometry.length / 2);
    case "arrow": return Math.hypot(...geometry.vector);
    case "polyline": return Math.max(...geometry.points.map(point => Math.hypot(...point)));
    case "note": return 0.5;
  }
}

type FrameBounds = { target: Vec3; radius: number };

function frameBounds(scene: StudioScene, object: StudioObject, graph: StudioGraph): FrameBounds {
  const { geometry } = object;
  if (geometry.kind === "dimension") {
    const { from, to, distanceM } = resolveDimension(scene, geometry, graph);
    const target: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
    return { target, radius: distanceM / 2 };
  }
  if (geometry.kind === "mesh" || geometry.kind === "sweep" || geometry.kind === "generated") {
    const points = geometry.kind === "generated" ? generatedGeometry(geometry).points : freeformPoints(geometry);
    const center: Vec3 = [0,0,0];
    for (const i of [0,1,2]) {
      const values = points.map(p => p[i]);
      center[i] = (Math.min(...values) + Math.max(...values)) / 2;
    }
    const radius = Math.max(...points.map(([x,y,z]) => Math.hypot(x-center[0],y-center[1],z-center[2])));
    return { target: graph.point(object.id,center), radius };
  }
  if (geometry.kind === "profile") {
    const xs = geometry.outline.map(([x]) => x);
    const ys = geometry.outline.map(([, y]) => y);
    const localCenter: Vec3 = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0];
    const radius = Math.max(...geometry.outline.map(([x, y]) => Math.hypot(x - localCenter[0], y - localCenter[1], geometry.length / 2)));
    return { target: graph.point(object.id, localCenter), radius };
  }
  if (isStudioDrawing(geometry)) {
    const { center, radius } = studioDrawingBounds(geometry);
    return { target: graph.point(object.id, center), radius };
  }
  if (geometry.kind === "group") {
    const bounds = scene.objects
      .filter(child => child.geometry.kind !== "group" && !hasAnchoredPosition(child) && graph.inBranch(child.id, object.id))
      .map(child => frameBounds(scene, child, graph));
    if (!bounds.length) return { target: graph.point(object.id, [0, 0, 0]), radius: 0.5 };

    const target: Vec3 = [0, 0, 0];
    for (const axis of [0, 1, 2] as const) {
      const min = Math.min(...bounds.map(bound => bound.target[axis] - bound.radius));
      const max = Math.max(...bounds.map(bound => bound.target[axis] + bound.radius));
      target[axis] = (min + max) / 2;
    }
    const radius = Math.max(...bounds.map(bound => Math.hypot(
      bound.target[0] - target[0], bound.target[1] - target[1], bound.target[2] - target[2],
    ) + bound.radius));
    return { target, radius };
  }
  const target = geometry.kind === "note" && geometry.anchor
    ? graph.anchorPoint(geometry.anchor) : graph.point(object.id, [0, 0, 0]);
  return { target, radius: frameRadius(geometry) };
}

function frameObject(scene: StudioScene, object: StudioObject, view: keyof typeof frameDirections): StudioCamera {
  const direction = frameDirections[view];
  const { target, radius } = frameBounds(scene, object, createStudioGraph(scene));
  const distance = Math.max(radius * 3.4, 0.3);
  if (distance > 1000) throw new Error("The object is too large to frame at this scale.");
  const scale = distance / Math.hypot(...direction);
  const eye: Vec3 = [
    target[0] + direction[0] * scale,
    target[1] + direction[1] * scale,
    target[2] + direction[2] * scale,
  ];
  return { eye, target };
}

export function applyStudioCommands(previous: StudioScene, request: z.output<typeof studioRequestSchema>): StudioScene {
  const next: StudioScene = {
    ...previous,
    objects: previous.objects.map(item => ({ ...item })),
    revision: previous.revision + 1,
  };
  const lookup = (id: string) => {
    const entry = next.objects.find(item => item.id === id);
    if (!entry) throw new Error(`Object '${id}' does not exist in this scene.`);
    return entry;
  };
  const checkUnused = (id: string) => {
    if (next.objects.some(item => item.id === id)) throw new Error(`Object ID '${id}' already exists.`);
  };
  const remove = (target: StudioObject) => {
    next.objects.splice(next.objects.indexOf(target), 1);
    if (next.isolatedId === target.id) delete next.isolatedId;
  };

  // A focus request applies only to the authored revision, never a later camera edit.
  delete next.inspection;
  let plan:Extract<(typeof request.commands)[number],{op:"lesson"}>|undefined;
  for (const command of request.commands) {
    switch (command.op) {
      case "lesson":
        if(plan)throw new Error("Declare the lesson once per batch.");
        plan=command;
        break;
      case "inspect": {
        const {op,...inspection} = command;
        next.inspection = inspection;
        break;
      }
      case "model":
        if (command.model) next.model = command.model;
        else {
          if (next.model) next.objects = resolveModel(next).objects;
          delete next.model;
        }
        break;
      case "set": {
        if (!next.model?.inputs.some(input => input.name === command.name))
          throw new Error("Unknown or derived input " + command.name);
        next.model = {...next.model,inputs:next.model.inputs.map(input =>
          input.name === command.name ? {...input,value:command.value} : input)};
        break;
      }
      case "title": next.title = command.title; break;
      case "camera": next.camera = command.camera; break;
      case "explore":
        if(command.explore) next.explore=command.explore;
        else delete next.explore;
        break;
      case "detail":
        if(command.detail) next.detail=command.detail;
        else delete next.detail;
        break;
      case "clear": {
        delete next.explore;
        delete next.detail;
        const blank = blankStudio();
        next.objects = blank.objects;
        next.title = blank.title;
        next.camera = blank.camera;
        delete next.isolatedId;
        delete next.timeline;
        delete next.lesson;
        delete next.inspection;
        delete next.model;
        break;
      }
      case "add":
        checkUnused(command.object.id);
        next.objects.push(command.object);
        break;
      case "remove": {
        const target = lookup(command.id);
        if (next.objects.some(item => item.parentId === target.id)) {
          throw new Error("Ungroup the assembly or remove its members first.");
        }
        remove(target);
        break;
      }
      case "group":
        checkUnused(command.id);
        groupObjects(next, command, command.memberIds.map(lookup));
        break;
      case "ungroup": {
        const target = lookup(command.id);
        if (target.geometry.kind !== "group") throw new Error(`Object '${target.id}' is not a group.`);
        const parent = target.parentId ? lookup(target.parentId) : undefined;
        for (const member of next.objects.filter(item => item.parentId === target.id)) {
          changeParent(next, member, parent);
        }
        remove(target);
        break;
      }
      case "reparent":
        changeParent(next, lookup(command.id), command.parentId ? lookup(command.parentId) : undefined);
        break;
      case "duplicate":
        duplicateObjects(next, lookup(command.id), command);
        break;
      case "isolate":
        if (command.id) next.isolatedId = lookup(command.id).id;
        else delete next.isolatedId;
        break;
      case "cue_capture": {
        const timeline = [...next.timeline ?? []];
        const index = timeline.findIndex(item => item.id === command.id);
        if (index === -1 && timeline.length >= maximumStudioCues) {
          throw new Error(`A timeline supports up to ${maximumStudioCues} cues.`);
        }
        const { camera, objects, isolatedId } = next;
        const state = structuredClone({ camera, objects, isolatedId, ...(next.model && {model:next.model}) });
        validateStage(state);
          const cue = { id: command.id, label: command.label, durationMs: command.durationMs,
            ...(command.tracks && {tracks:command.tracks}), ...(command.inputTracks && {inputTracks:command.inputTracks}), state };
        if (index === -1) timeline.push(cue);
        else timeline[index] = cue;
        next.timeline = timeline;
        break;
      }
      case "cue_remove":
        if (!next.timeline?.some(cue => cue.id === command.id)) throw new Error(`Timeline cue '${command.id}' is missing.`);
        next.timeline = next.timeline.filter(cue => cue.id !== command.id);
        break;
      case "frame":
        if (next.model) next.objects = resolveModel(next).objects;
        next.camera = frameObject(next, lookup(command.id), command.view); break;
      case "transform": {
        const target = lookup(command.id);
        target.position = command.position ?? target.position;
        target.rotation = command.rotation ?? target.rotation;
        break;
      }
      case "style": {
        const target = lookup(command.id);
        target.label = command.label ?? target.label;
        target.color = command.color ?? target.color;
          if (command.finish) target.finish = command.finish;
        target.visible = command.visible ?? target.visible;
        target.opacity = command.opacity ?? target.opacity;
        break;
      }
      case "geometry": lookup(command.id).geometry = command.geometry; break;
      case "cut": lookup(command.id).cut = command.cut; break;
    }
  }

  if(previous.lesson && !plan && !next.lesson)
    throw new Error("A lesson is active. Pair clear with a replacement lesson or an explicit null lesson to start over.");
  if(plan?.lesson)next.lesson=captureLesson(plan.lesson,next);
  else if(plan)delete next.lesson;
  else if(next.lesson){
    for(const command of request.commands){
      if((command.op==="remove" || command.op==="ungroup") && next.lesson.focus.some(f=>f.id===command.id))
        throw new Error("Cannot replace lesson object "+command.id+" by reusing its ID.");
    }
    verifyLesson(next.lesson,next,previous);
  }
  return validateStudioScene(next);
}

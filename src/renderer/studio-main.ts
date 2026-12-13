import { evaluateModel } from "../shared/parameters";
import { Vector3 } from "three";
import { studioRequestSchema, finishSchema } from "../shared/studio";
import { createStudioGraph, hasAnchoredPosition } from "../shared/studio-graph";
import { formatDistance, resolveDimension } from "../shared/studio-measurements";
import type {
  StudioAnchor, StudioCommand, StudioCut, StudioGeometry, StudioObject, StudioReceipt, StudioScene, Vec3,
} from "../shared/studio";
import { StudioTimelineControls, type StudioTimelineView } from "./studio-timeline-controls";
import { StudioWorld } from "./studio-world";

function element<T extends HTMLElement>(id: string): T {
  const target = document.getElementById(id);
  if (!target) throw new Error("Missing Scene Studio element " + id);
  return target as T;
}

function input(id: string) {
  return element<HTMLInputElement>(id);
}

function button(id: string) {
  return element<HTMLButtonElement>(id);
}

const bridge = window.studio;
const studio = element("studio");
const editors = document.querySelectorAll<HTMLElement>(".studio-header, .studio-library, .studio-properties");
const viewportCanvas = element<HTMLCanvasElement>("studio-canvas");
const compareView = element("studio-compare-view");
const compareError = element("studio-compare-error");
const compareFirstLabel = element("studio-compare-first-label");
const compareLastLabel = element("studio-compare-last-label");
const title = input("studio-title");
const objectList = element<HTMLUListElement>("studio-object-list");
const emptyObjects = element("studio-objects-empty");
const groupButton = button("studio-group");
const groupHelp = element("studio-group-help");
const ungroupButton = button("studio-ungroup");
const isolateButton = button("studio-isolate");
const isolation = element("studio-isolation");
const isolationLabel = element("studio-isolation-label");
const emptyViewport = element("studio-viewport-empty");
const webglError = element("studio-webgl-error");
const inspector = element("studio-inspector");
const emptyInspector = element("studio-inspector-empty");
const label = input("studio-object-label");
const color = input("studio-color");
const finish = element<HTMLSelectElement>("studio-finish");
for (const name of finishSchema.options) finish.add(new Option(name[0].toUpperCase() + name.slice(1), name));
const opacity = input("studio-opacity");
const visible = input("studio-visible");
const noteField = element("studio-note-field");
const noteText = input("studio-note-text");
const noteAnchor = element("studio-note-anchor");
const noteAnchorObject = element<HTMLSelectElement>("studio-note-anchor-object");
const noteAnchorPoint = element("studio-note-anchor-point");
const noteAnchorFields = ["x", "y", "z"].map(axis => input("studio-note-anchor-" + axis));
const transformSection = element("studio-transform-section");
const positionFields = ["x", "y", "z"].map(axis => input("studio-position-" + axis));
const rotationFields = ["x", "y", "z"].map(axis => input("studio-rotation-" + axis));
const dimensionsSection = element("studio-dimensions-section");
const dimensionFields = [0, 1, 2].map(index => ({
  control: input("studio-dimension-" + index),
  name: element("studio-dimension-label-" + index),
}));
const profileSection = element("studio-profile-section");
const profileOutline = element<HTMLTextAreaElement>("studio-profile-outline");
const profileHoles = element<HTMLTextAreaElement>("studio-profile-holes");
const profileLength = input("studio-profile-length");
const measurementSection = element("studio-dimension-section");
const measurementLength = element<HTMLOutputElement>("studio-dimension-length");
const endpointFields = (["from", "to"] as const).map(end => ({
  end,
  kind: element<HTMLSelectElement>("studio-dimension-" + end + "-kind"),
  object: element<HTMLSelectElement>("studio-dimension-" + end + "-object"),
  objectField: element("studio-dimension-" + end + "-object-field"),
  point: ["x", "y", "z"].map(axis => input("studio-dimension-" + end + "-" + axis)),
}));
const cutSection = element("studio-cut-section");
const cutAxis = element<HTMLSelectElement>("studio-cut-axis");
const cutNormalSection = element("studio-cut-normal-fields");
const cutNormalFields = ["x", "y", "z"].map(axis => input("studio-cut-normal-" + axis));
const cutOffset = input("studio-cut-offset");
const cutKeep = element<HTMLSelectElement>("studio-cut-keep");
const cutRemove = button("studio-cut-remove");
const frameButtons = document.querySelectorAll<HTMLButtonElement>("[data-frame]");
const primitiveButtons = document.querySelectorAll<HTMLButtonElement>("[data-primitive]");
const undo = button("studio-undo");
const redo = button("studio-redo");
const dialogToggle = button("studio-command-toggle");
const dialog = element<HTMLDialogElement>("studio-command-panel");
const commandForm = element<HTMLFormElement>("studio-command-form");
const commandInput = element<HTMLTextAreaElement>("studio-command-input");
const commandError = element("studio-command-error");
const commandRun = button("studio-command-run");
const status = element("studio-status");
const revision = element("studio-revision");
let world: StudioWorld | undefined;
let comparison: StudioWorld | undefined;
let scene: StudioScene | undefined;
let selectedId: string | null = null;
let viewTimer = 0;
let unsubscribe = () => {};
const markedIds = new Set<string>();
let queue: Promise<unknown> = Promise.resolve();
let lastInspector = "";
let lastObjectList = "";
let lastMeasurementOptions = "";
let lastNoteOptions = "";
const timeline = new StudioTimelineControls(commitTimeline, paintTimeline);

const primitives = {
  box: { label: "Box", color: "#74beb5", geometry: { kind: "box", size: [1.5, 0.85, 1.05] } },
  cylinder: { label: "Cylinder", color: "#e1ad79", geometry: { kind: "cylinder", radius: 0.55, length: 1.6 } },
  generated: { label: "Procedural", color: "#80aadb", geometry: { kind:"generated",
    recipe:{type:"surface",xyz:["u","v","0"],rows:4,columns:4} } },
  mesh: { label: "Mesh", color: "#80aadb", geometry: { kind: "mesh", vertices: [[0,0,0],[1,0,0],[0,1,0]], faces: [[0,1,2]] } },
  sweep: { label: "Sweep", color: "#80aadb", geometry: { kind: "sweep", stations: [
    { center: [-1,0,0], radius: .45 }, { center: [1,0,0], radius: .2 },
  ] } },
  tube: { label: "Tube", color: "#80aadb", geometry: { kind: "tube", outerRadius: 0.62, innerRadius: 0.42, length: 1.6 } },
  arrow: { label: "Arrow", color: "#f4bc73", geometry: { kind: "arrow", vector: [0, 1.35, 0] } },
  polyline: { label: "Polyline", color: "#c4a1d8", geometry: { kind: "polyline", points: [[-0.6, 0, 0], [0, 0.55, 0], [0.6, 0, 0]] } },
  curve: {
    label: "Curve", color: "#c4a1d8",
    geometry: { kind: "curve", points: [[-0.6, 0, 0], [0, 0.55, 0], [0.6, 0, 0]], samples: 40 },
  },
  plot: {
    label: "Plot", color: "#8ad6cc",
    geometry: { kind: "plot", width: 1.8, height: 1.25,
      x: { label: "Distance", unit: "m", min: 0, max: 3 }, y: { label: "Elevation", unit: "m", min: 0, max: 2 },
      points: [[0, 0.3], [1, 0.55], [2, 1.1], [3, 1.7]],
    },
  },
  vectorField: {
    label: "Vector field", color: "#8bc6f2",
    geometry: { kind: "vectorField", unit: "m/s", scale: 1, samples: [
      { position: [-0.6, 0, 0], vector: [0.32, 0.3, 0] },
      { position: [0, 0, 0], vector: [0.4, 0.18, 0] },
      { position: [0.6, 0, 0], vector: [0.6, 0.12, 0] },
    ] },
  },
  note: { label: "Note", color: "#d8e7ed", geometry: { kind: "note", text: "Annotation" } },
  profile: {
    label: "Profile", color: "#93b89d",
    geometry: {
      kind: "profile", length: 2.2,
      outline: [[-0.65, -0.65], [0.65, -0.65], [0.65, -0.24], [-0.24, -0.24], [-0.24, 0.65], [-0.65, 0.65]],
    },
  },
  dimension: {
    label: "Dimension", color: "#edc383",
    geometry: { kind: "dimension", from: { kind: "world", point: [0, 0, 0] }, to: { kind: "world", point: [1.4, 0, 0] } },
  },
  group: { label: "Group", color: "#9cb4bf", geometry: { kind: "group" } },
} satisfies Record<StudioGeometry["kind"], { label: string; color: string; geometry: StudioGeometry }>;

type Frame = Extract<StudioCommand, { op: "frame" }>["view"];
type EndpointFields = typeof endpointFields[number];
type ProfileOutline = Extract<StudioGeometry, { kind: "profile" }>["outline"];

function report(message: string, error = false) {
  status.textContent = message;
  status.dataset.error = String(error);
}

function select(id: string | null) {
  if (!timeline.editing) return;
  const next = id && scene?.objects.some(object => object.id === id) ? id : null;
  if (next === selectedId) return;
  selectedId = next;
  paint();
}

function selectedObject() {
  return scene?.objects.find(object => object.id === selectedId);
}

function paintObjectList(current: StudioScene | undefined) {
  const objects = current?.objects ?? [];
  const graph = current && createStudioGraph(current);
  const listKey = JSON.stringify([
    current?.isolatedId,
    objects.map(({ id, label, color, parentId, geometry }) => [id, label, graph?.visible(id), color, parentId, geometry.kind]),
  ]);
  if (listKey !== lastObjectList) {
    const focused = objectList.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset
      : undefined;
    const children = new Map<string | undefined, StudioObject[]>();
    for (const object of objects) {
      const siblings = children.get(object.parentId) ?? [];
      siblings.push(object);
      children.set(object.parentId, siblings);
    }
    function renderChildren(parent?: string): HTMLLIElement[] {
      return (children.get(parent) ?? []).map(renderObject);
    }
    function renderObject(object: StudioObject): HTMLLIElement {
      const item = document.createElement("li");
      item.dataset.depth = String(graph?.depth(object.id) ?? 0);
      const row = document.createElement("div");
      row.className = "studio-object-row";
      const control = document.createElement("button");
      control.type = "button";
      control.dataset.objectId = object.id;
      control.title = object.label;

      const swatch = document.createElement("span");
      swatch.className = "object-swatch";
      if (object.geometry.kind === "group") swatch.classList.add("group");
      swatch.style.backgroundColor = object.color;
      swatch.setAttribute("aria-hidden", "true");

      const name = document.createElement("span");
      name.className = "object-name";
      name.textContent = object.label;
      control.append(swatch, name);
      if (graph && !graph.visible(object.id)) {
        const state = document.createElement("span");
        state.className = "object-state";
        const isolated = current?.isolatedId;
        state.textContent = isolated && !graph.inBranch(object.id, isolated) ? "Outside" : "Hidden";
        control.append(state);
      }
      const mark = document.createElement("input");
      mark.type = "checkbox";
      mark.className = "studio-object-mark";
      mark.dataset.markId = object.id;
      mark.setAttribute("aria-label", "Mark " + object.label + " for grouping");
      row.append(control, mark);
      item.append(row);
      if (children.has(object.id)) {
        const branch = document.createElement("ul");
        branch.className = "studio-object-children";
        branch.setAttribute("aria-label", "Members of " + object.label);
        branch.append(...renderChildren(object.id));
        item.append(branch);
      }
      return item;
    }
    objectList.replaceChildren(...renderChildren());
    lastObjectList = listKey;
    for (const control of objectList.querySelectorAll<HTMLElement>("button, input")) {
      const { objectId, markId } = control.dataset;
      if ((objectId && objectId === focused?.objectId) || (markId && markId === focused?.markId)) {
        control.focus({ preventScroll: true });
      }
    }
  }
  for (const control of objectList.querySelectorAll<HTMLButtonElement>("button")) {
    control.setAttribute("aria-pressed", String(control.dataset.objectId === selectedId));
  }
  for (const mark of objectList.querySelectorAll<HTMLInputElement>("input[data-mark-id]")) {
    mark.checked = markedIds.has(mark.dataset.markId!);
  }
}

function geometryDimensions(geometry: StudioGeometry): [string, number][] {
  switch (geometry.kind) {
    case "box": return [["Width (X)", geometry.size[0]], ["Height (Y)", geometry.size[1]], ["Depth (Z)", geometry.size[2]]];
    case "cylinder": return [["Radius", geometry.radius], ["Length (Z)", geometry.length]];
    case "tube": return [["Outer radius", geometry.outerRadius], ["Inner radius", geometry.innerRadius], ["Length (Z)", geometry.length]];
    case "arrow": return [["Vector X", geometry.vector[0]], ["Vector Y", geometry.vector[1]], ["Vector Z", geometry.vector[2]]];
    default: return [];
  }
}

function paintDimensions(geometry: StudioGeometry) {
  const dimensions = geometryDimensions(geometry);
  dimensionsSection.hidden = dimensions.length === 0;
  const vector = geometry.kind === "arrow";
  for (const [index, { control, name }] of dimensionFields.entries()) {
    const dimension = dimensions[index];
    name.parentElement!.hidden = !dimension;
    control.disabled = !dimension;
    if (!dimension) continue;
    name.textContent = dimension[0];
    control.value = String(dimension[1]);
    control.min = vector ? "-1000" : "0.005";
    control.max = vector ? "1000" : "100";
  }
}

function showAnchorObject(fields: EndpointFields) {
  const local = fields.kind.value === "object";
  fields.objectField.hidden = !local;
  fields.object.disabled = !local;
}

function paintMeasurement(geometry: StudioGeometry, refresh: boolean) {
  measurementSection.hidden = geometry.kind !== "dimension";
  if (!scene || geometry.kind !== "dimension") return;
  const length = formatDistance(resolveDimension(scene, geometry).distanceM);
  if (measurementLength.value !== length) measurementLength.value = length;
  const objects = scene.objects.filter(object => !hasAnchoredPosition(object));
  const optionsKey = JSON.stringify(objects.map(({ id, label }) => [id, label]));
  for (const fields of endpointFields) {
    if (optionsKey !== lastMeasurementOptions) {
      const existingChoice = fields.object.value;
      fields.object.replaceChildren(...objects.map(object => new Option(object.label + " (" + object.id + ")", object.id)));
      if (objects.some(object => object.id === existingChoice)) fields.object.value = existingChoice;
      fields.kind.options[1].disabled = objects.length === 0;
    }
    if (refresh) {
      const anchor = geometry[fields.end];
      fields.kind.value = anchor.kind;
      if (anchor.kind === "object") fields.object.value = anchor.id;
      for (const [index, value] of anchor.point.entries()) fields.point[index].value = String(value);
    }
    showAnchorObject(fields);
  }
  lastMeasurementOptions = optionsKey;
}

function updateNoteAnchorFields() {
  noteAnchorPoint.hidden = !noteAnchorObject.value;
  for (const field of noteAnchorFields) {
    field.disabled = noteAnchorPoint.hidden;
    field.required = !noteAnchorPoint.hidden;
  }
}

function paintNoteAnchor(object: StudioObject, refresh: boolean) {
  const note = object.geometry.kind === "note" ? object.geometry : undefined;
  noteAnchor.hidden = !note;
  if (!scene || !note) return;
  const choices = scene.objects.filter(candidate => candidate.id !== object.id && !hasAnchoredPosition(candidate));
  const optionsKey = JSON.stringify(choices.map(({ id, label }) => [id, label]));
  if (optionsKey !== lastNoteOptions) {
    const existingChoice = noteAnchorObject.value;
    noteAnchorObject.replaceChildren(
      new Option("No attachment", ""),
      ...choices.map(candidate => new Option(candidate.label + " (" + candidate.id + ")", candidate.id)),
    );
    if (choices.some(candidate => candidate.id === existingChoice)) noteAnchorObject.value = existingChoice;
    lastNoteOptions = optionsKey;
  }
  if (refresh) {
    noteAnchorObject.value = note.anchor?.id ?? "";
    for (const [index, control] of noteAnchorFields.entries()) control.value = String(note.anchor?.point[index] ?? 0);
  }
  updateNoteAnchorFields();
}

function paintInspector(object: StudioObject | undefined) {
  const key = JSON.stringify(object ?? null);
  const refresh = key !== lastInspector;
  if (object) {
    paintMeasurement(object.geometry, refresh);
    paintNoteAnchor(object, refresh);
  }
  if (key === lastInspector) return;

  lastInspector = key;
  inspector.hidden = !object;
  emptyInspector.hidden = Boolean(object);
  if (!object) return;

  element("studio-object-kind").textContent = primitives[object.geometry.kind].label;
  element("studio-object-name").textContent = object.label;
  label.value = object.label;
  color.value = object.color;
  finish.value = object.finish ?? "satin";
  opacity.value = String(object.opacity);
  visible.checked = object.visible;
  noteField.hidden = object.geometry.kind !== "note";
  noteText.value = object.geometry.kind === "note" ? object.geometry.text : "";
  transformSection.hidden = hasAnchoredPosition(object);
  for (let index = 0; index < 3; index++) {
    positionFields[index].value = String(object.position[index]);
    rotationFields[index].value = String(Number((object.rotation[index] * 180 / Math.PI).toPrecision(9)));
  }
  paintDimensions(object.geometry);
  const profile = object.geometry.kind === "profile" ? object.geometry : undefined;
  profileSection.hidden = !profile;
  if (profile) {
    profileOutline.value = formatProfileLoop(profile.outline);
    profileHoles.value = (profile.holes ?? []).map(formatProfileLoop).join("\n\n");
    profileLength.value = String(profile.length);
  }
  cutSection.hidden = !["box", "cylinder", "tube", "profile", "sweep", "generated", "mesh"].includes(object.geometry.kind);
  const cut = object.cut;
  cutAxis.value = !cut ? "z" : "normal" in cut ? "custom" : cut.axis;
  const normal = cut && "normal" in cut ? cut.normal : [0, 0, 1];
  for (const [index, field] of cutNormalFields.entries()) field.value = String(normal[index]);
  showCutNormal();
  cutOffset.value = String(cut?.offset ?? 0);
  cutKeep.value = cut?.keep ?? "positive";
  cutRemove.disabled = cut === null;
}

function showCutNormal() {
  cutNormalSection.hidden = cutAxis.value !== "custom";
  for (const field of cutNormalFields) field.disabled = cutNormalSection.hidden;
}

const parameters = element("studio-parameters");
const form = element<HTMLFormElement>("parameter-form");
function paintParameters(current: StudioScene | undefined) {
  const model = current?.model;
  parameters.hidden = !model;
  if (!model || parameters.dataset.revision === String(current.revision)) return;
  parameters.dataset.revision = String(current.revision);
  form.replaceChildren();
  const fields = model.inputs.map(p => {
    const label = document.createElement("label");
    label.className = "field-label";
    label.textContent = p.name + (p.unit ? " · " + p.unit : "");
    const field = document.createElement("input");
    field.type = "number";
    field.step = "any";
    field.required = true;
    field.dataset.parameter = p.name;
    if (p.min !== undefined) field.min = String(p.min);
    if (p.max !== undefined) field.max = String(p.max);
    field.value = String(p.value);
    label.append(field);
    form.append(label);
    return field;
  });
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "primary-action";
  submit.textContent = "Update model";
  form.append(submit);
  form.onsubmit = event => {
    event.preventDefault();
    const changes = model.inputs.flatMap((p,i):StudioCommand[] => p.value === fields[i].valueAsNumber ? []
      : [{op:"set",name:p.name,value:fields[i].valueAsNumber}]);
    void apply(latest => {
      if (latest.revision !== current.revision) throw new Error("Parameters changed. Review the new values.");
      return changes;
    },"Model updated.");
  };
  const results = element("parameter-results");
  results.replaceChildren();
  const {get} = evaluateModel(model);
  for (const p of model.formulas) {
    const row = document.createElement("p");
    const value = document.createElement("strong");
    value.textContent = Number(get(p.name).toPrecision(6)) + " " + p.unit;
    row.append(p.name + " = " + p.expression,value);
    results.append(row);
  }
}

function paint(immediate = false) {
  const objects = scene?.objects ?? [];
  const selected = selectedObject();
  if (!selected) selectedId = null;
  for (const id of markedIds) {
    if (!objects.some(object => object.id === id)) markedIds.delete(id);
  }
  groupButton.disabled = markedIds.size < 2;
  groupHelp.hidden = objects.length < 2;
  ungroupButton.hidden = selected?.geometry.kind !== "group";
  isolateButton.disabled = !selected || selected.id === scene?.isolatedId;
  isolation.hidden = !scene?.isolatedId;
  const isolatedObject = objects.find(object => object.id === scene?.isolatedId);
  isolationLabel.textContent = isolatedObject ? "Isolated " + isolatedObject.label : "";
  if (document.activeElement !== title) title.value = scene?.title ?? "";
  title.disabled = !scene;
  undo.disabled = !scene;
  redo.disabled = !scene;
  commandRun.disabled = !scene;
  for (const control of primitiveButtons) control.disabled = !scene;
  for (const control of frameButtons) control.disabled = !selected;
  emptyObjects.hidden = objects.length > 0;
  if (timeline.editing) {
    emptyViewport.textContent = "Add a primitive to begin.";
    emptyViewport.hidden = objects.length > 0 || !webglError.hidden;
  }
  revision.textContent = scene ? "Revision " + scene.revision : "";
  if (scene) revision.dataset.revision = String(scene.revision);
  paintObjectList(scene);
  paintParameters(scene);
  paintInspector(selected);
  if (scene) {
    timeline.setScene(scene);
    if (timeline.editing) world?.render(scene, selectedId, { immediate });
  }
}

function paintTimeline(view: StudioTimelineView) {
  if (studio.dataset.timelineMode !== view.mode) {
    studio.dataset.timelineMode = view.mode;
    for (const editor of editors) editor.inert = view.mode !== "edit";
    compareView.hidden = view.mode !== "compare";
    compareFirstLabel.hidden = view.mode !== "compare";
    viewportCanvas.setAttribute("aria-label", view.mode === "compare" ? "First cue 3D view"
      : view.mode === "preview" ? "3D cue preview" : "Interactive 3D scene");
    if (view.mode !== "edit") emptyViewport.textContent = "No objects in this cue.";
    if (view.mode !== "compare") {
      comparison?.dispose();
      comparison = undefined;
      compareError.hidden = true;
    }
  }
  if (view.mode === "edit") {
    paint(true);
    return;
  }
  const rendered = view.mode === "preview" ? view.scene : view.first;
  emptyViewport.hidden = rendered.objects.length > 0 || !webglError.hidden;
  const options = { immediate: true, interactive: false, timeMs: view.mode === "preview" ? view.timeMs : 0 };
  world?.render(rendered, null, options);
  if (view.mode === "compare") {
    compareFirstLabel.textContent = "First · " + view.firstLabel;
    compareLastLabel.textContent = "Last · " + view.lastLabel;
    if (!comparison && compareError.hidden) {
      try {
        comparison = new StudioWorld(element<HTMLCanvasElement>("studio-compare-canvas"), element("studio-compare-labels"), {
          select: () => {},
          orbit: () => {},
          unavailable: () => { compareError.hidden = false; },
          onDraw: scheduleObservation,
        });
      } catch {
        compareError.hidden = false;
      }
    }
    comparison?.render(view.last, null, options);
  }
}

function scheduleObservation() {
  if (!bridge || viewTimer) return;
  viewTimer = window.setTimeout(() => {
    viewTimer = 0;
    if (!scene || world?.drawnRevision() !== scene.revision) return;
    const first = world.observe();
    if (!first) return;
    const mode = studio.dataset.timelineMode === "compare" ? "compare"
      : studio.dataset.timelineMode === "preview" ? "preview" : "edit";
    const views = [first];
    if (mode === "compare") {
      const second = comparison?.drawnRevision() === scene.revision ? comparison?.observe() : undefined;
      if (!second) return;
      views.push(second);
    }
    void bridge.reportView({ revision: scene.revision, mode, selectedId: mode === "edit" ? selectedId : null, views })
      .catch(() => { /* View sampling is advisory during shutdown. */ });
  }, 100);
}

function unavailable() {
  webglError.hidden = false;
  emptyViewport.hidden = true;
  studio.dataset.preview = "unavailable";
}

function enqueue(operation: () => Promise<boolean>) {
  if (!timeline.editing) return Promise.resolve(false);
  const request = queue.then(() => timeline.editing ? operation() : false).catch((error: unknown) => {
    report(error instanceof Error ? error.message : "The scene could not be changed.", true);
    return false;
  });
  queue = request;
  return request;
}

function accept(receipt: StudioReceipt, message: string, selectNext?: string) {
  if (scene && receipt.scene.revision < scene.revision) return false;
  scene = receipt.scene;
  if (receipt.ok && selectNext) selectedId = selectNext;
  paint();
  if (receipt.ok) report(message);
  else report(receipt.message, true);
  return receipt.ok;
}

function apply(
  commands: StudioCommand[] | ((current: StudioScene) => StudioCommand[]),
  message: string,
  selectNext?: string,
) {
  return enqueue(async () => {
    if (!scene) return false;
    const batch = typeof commands === "function" ? commands(scene) : commands;
    if (batch.length === 0) return true;
    const receipt = await bridge.apply({ baseRevision: scene.revision, commands: batch });
    return accept(receipt, message, selectNext);
  });
}

function commitTimeline(commands: StudioCommand[], message: string) {
  const camera = commands.some(command => command.op === "cue_capture") ? world?.takePendingCamera() : undefined;
  return apply(camera ? [{ op: "camera", camera }, ...commands] : commands, message);
}

function history(direction: "undo" | "redo") {
  return enqueue(async () => {
    if (!scene) return false;
    const receipt = await bridge.history({ baseRevision: scene.revision, direction });
    return accept(receipt, direction === "undo" ? "Change undone." : "Change redone.");
  });
}

function nextNumber(objects: StudioObject[], prefix: string) {
  const ids = objects.map(object => object.id);
  let number = 1;
  while (ids.some(id => id === prefix + "-" + number || id.startsWith(prefix + "-" + number + "-"))) number++;
  return number;
}

function groupMarked() {
  const memberIds = [...markedIds];
  if (memberIds.length < 2) return;
  void enqueue(async () => {
    if (!scene) return false;
    const number = nextNumber(scene.objects, "group");
    const id = "group-" + number;
    const label = "Group " + number;
    const receipt = await bridge.apply({
      baseRevision: scene.revision,
      commands: [{ op: "group", id, label, memberIds }],
    });
    if (receipt.ok) for (const memberId of memberIds) markedIds.delete(memberId);
    return accept(receipt, label + " created.", id);
  });
}

function duplicateSelected() {
  const id = selectedId;
  if (!id) return;
  void enqueue(async () => {
    const object = scene?.objects.find(candidate => candidate.id === id);
    if (!scene || !object) return false;
    const newId = "copy-" + nextNumber(scene.objects, "copy");
    const offset: Vec3 | undefined = hasAnchoredPosition(object) ? undefined : [0.35, 0, 0];
    const receipt = await bridge.apply({
      baseRevision: scene.revision,
      commands: [{ op: "duplicate", id, newId, offset }],
    });
    return accept(receipt, object.label + " duplicated.", newId);
  });
}

function addPrimitive(kind: StudioGeometry["kind"]) {
  const anchorId = selectedId;
  void enqueue(async () => {
    if (!scene) return false;
    const preset = primitives[kind];
    const number = nextNumber(scene.objects, kind);
    const id = kind + "-" + number;
    const objectLabel = preset.label + " " + number;
    const count = scene.objects.length;
    const position: Vec3 = kind === "dimension"
      ? [0, 0, 0]
      : [(count % 6) * 1.7, kind === "note" ? 0.65 : 0, Math.floor(count / 6) * 1.7];
    const anchor = scene.objects.find(object => object.id === anchorId && !hasAnchoredPosition(object));
    const geometry: StudioGeometry = kind === "dimension" && anchor
      ? { kind, from: { kind: "object", id: anchor.id, point: [0, 0, 0] }, to: { kind: "object", id: anchor.id, point: [1, 0, 0] } }
      : preset.geometry;
    const commands: StudioCommand[] = [
      { op: "add", object: { id, label: objectLabel, geometry, color: preset.color, position } },
    ];
    if (kind !== "dimension" || count === 0) commands.push({ op: "frame", id, view: "iso" });
    const receipt = await bridge.apply({ baseRevision: scene.revision, commands });
    return accept(receipt, objectLabel + " added.", id);
  });
}

function applyTitle() {
  const text = title.value.trim();
  if (!text) {
    title.value = scene?.title ?? "";
    return;
  }
  void apply(current => current.title === text ? [] : [{ op: "title", title: text }], "Scene renamed.");
}

function formatProfileLoop(loop: ProfileOutline) {
  return loop.map(point => point.join(", ")).join("\n");
}

function parseProfileLoops(text: string, label: string, splitOnBlank: boolean): ProfileOutline[] {
  const loops: ProfileOutline[] = [];
  let loop: ProfileOutline = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) {
      if (splitOnBlank && loop.length) {
        loops.push(loop);
        loop = [];
      }
      continue;
    }
    const coordinates = line.split(",").map(value => value.trim());
    const [x, y] = coordinates.map(Number);
    if (coordinates.length !== 2 || coordinates.some(value => !value) || !Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error(label + " line " + (index + 1) + " must contain two numbers separated by a comma.");
    }
    loop.push([x, y]);
  }
  if (loop.length) loops.push(loop);
  return loops;
}

function readAnchor(fields: EndpointFields): StudioAnchor {
  const point = fields.point.map(control => control.valueAsNumber) as Vec3;
  return fields.kind.value === "object"
    ? { kind: "object", id: fields.object.value, point }
    : { kind: "world", point };
}

function openCommands() {
  if (dialog.open || !timeline.editing) return;
  commandError.textContent = "";
  dialog.showModal();
  commandInput.focus();
}

async function submitCommands() {
  if (!scene || commandRun.dataset.submitting === "true") return;
  commandError.textContent = "";
  let data: unknown;
  try {
    data = JSON.parse(commandInput.value);
  } catch {
    commandError.textContent = "Enter valid JSON.";
    return;
  }
  const parsed = studioRequestSchema.safeParse({
    baseRevision: scene.revision,
    commands: Array.isArray(data) ? data : [data],
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const location = issue.path.join(".");
    commandError.textContent = (location ? location + " — " : "") + issue.message;
    return;
  }
  commandRun.dataset.submitting = "true";
  commandRun.disabled = true;
  const accepted = await apply(parsed.data.commands, "Commands applied.");
  commandRun.dataset.submitting = "false";
  commandRun.disabled = !scene;
  if (accepted) dialog.close();
  else commandError.textContent = status.textContent;
}

try {
  world = new StudioWorld(viewportCanvas, element("studio-labels"), {
    select,
    onDraw: scheduleObservation,
    orbit: camera => { void apply([{ op: "camera", camera }], "Camera moved."); },
    unavailable,
  });
} catch {
  unavailable();
}

for (const control of primitiveButtons) {
  control.addEventListener("click", () => { addPrimitive(control.dataset.primitive as StudioGeometry["kind"]); });
}
for (const control of frameButtons) {
  control.addEventListener("click", () => {
    if (selectedId) void apply([{ op: "frame", id: selectedId, view: control.dataset.frame as Frame }], "Camera framed.");
  });
}
objectList.addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const id = event.target.closest<HTMLButtonElement>("button")?.dataset.objectId;
  if (id) select(id);
});
objectList.addEventListener("change", event => {
  const mark = event.target;
  if (!(mark instanceof HTMLInputElement) || !mark.dataset.markId) return;
  if (mark.checked) markedIds.add(mark.dataset.markId);
  else markedIds.delete(mark.dataset.markId);
  groupButton.disabled = markedIds.size < 2;
});
element("studio-title-form").addEventListener("submit", event => {
  event.preventDefault();
  applyTitle();
});
title.addEventListener("change", applyTitle);
undo.addEventListener("click", () => { void history("undo"); });
redo.addEventListener("click", () => { void history("redo"); });
button("studio-remove").addEventListener("click", () => {
  if (selectedId) void apply([{ op: "remove", id: selectedId }], "Object removed.");
});
groupButton.addEventListener("click", groupMarked);
button("studio-duplicate").addEventListener("click", duplicateSelected);
ungroupButton.addEventListener("click", () => {
  if (selectedId) void apply([{ op: "ungroup", id: selectedId }], "Group released.");
});
isolateButton.addEventListener("click", () => {
  if (selectedId) void apply([{ op: "isolate", id: selectedId }], "Selection isolated.");
});
button("studio-clear-isolation").addEventListener("click", () => {
  void apply([{ op: "isolate", id: null }], "Isolation cleared.");
});

visible.addEventListener("change", () => {
  if (selectedId) void apply([{ op: "style", id: selectedId, visible: visible.checked }], "Visibility updated.");
});
noteAnchorObject.addEventListener("change", updateNoteAnchorFields);
element("studio-style-form").addEventListener("submit", event => {
  event.preventDefault();
  const object = selectedObject();
  if (!object || !scene) return;
  const commands: StudioCommand[] = [{
    op: "style", id: object.id, label: label.value.trim(), color: color.value, opacity: opacity.valueAsNumber,
    ...(finish.value === (object.finish ?? "satin") ? {} : {finish: finishSchema.parse(finish.value)}),
  }];
  if (object.geometry.kind === "note") {
    const text = noteText.value.trim();
    const previous = object.geometry.anchor;
    const anchor = noteAnchorObject.value ? {
      kind: "object" as const,
      id: noteAnchorObject.value,
      point: noteAnchorFields.map(field => field.valueAsNumber) as Vec3,
    } : undefined;
    if (text !== object.geometry.text || JSON.stringify(previous) !== JSON.stringify(anchor)) {
      commands.push({ op: "geometry", id: object.id, geometry: { kind: "note", text, anchor } });
    }
    if (anchor && !previous) {
      commands.push({ op: "transform", id: object.id, position: [0, 0, 0], rotation: [0, 0, 0] });
    } else if (previous && !anchor) {
      const graph = createStudioGraph(scene);
      const point = graph.anchorPoint(previous);
      const position = object.parentId
        ? new Vector3(...point).applyMatrix4(graph.matrix(object.parentId).clone().invert()).toArray()
        : point;
      commands.push({ op: "transform", id: object.id, position });
    }
  }
  void apply(commands, "Appearance updated.");
});
element("studio-transform-form").addEventListener("submit", event => {
  event.preventDefault();
  const object = selectedObject();
  if (!object || hasAnchoredPosition(object)) return;
  const position = positionFields.map(field => field.valueAsNumber) as Vec3;
  const rotation = rotationFields.map(field => field.valueAsNumber * Math.PI / 180) as Vec3;
  void apply([{ op: "transform", id: object.id, position, rotation }], "Transform applied.");
});
element("studio-geometry-form").addEventListener("submit", event => {
  event.preventDefault();
  const object = selectedObject();
  if (!object) return;
  const values = dimensionFields.map(({ control }) => control.valueAsNumber) as Vec3;
  const [first, second, third] = values;
  const kind = object.geometry.kind;
  let geometry: StudioGeometry;
  switch (kind) {
    case "box": geometry = { kind, size: values }; break;
    case "cylinder": geometry = { kind, radius: first, length: second }; break;
    case "tube": geometry = { kind, outerRadius: first, innerRadius: second, length: third }; break;
    case "arrow": geometry = { kind, vector: values }; break;
    default: return;
  }
  void apply([{ op: "geometry", id: object.id, geometry }], "Dimensions applied.");
});
element("studio-profile-form").addEventListener("submit", event => {
  event.preventDefault();
  const object = selectedObject();
  if (!object || object.geometry.kind !== "profile") return;
  try {
    const [outline = []] = parseProfileLoops(profileOutline.value, "Outline", false);
    const holes = parseProfileLoops(profileHoles.value, "Holes", true);
    const geometry: StudioGeometry = {
      kind: "profile", outline, length: profileLength.valueAsNumber, ...(holes.length ? { holes } : {}),
    };
    void apply([{ op: "geometry", id: object.id, geometry }], "Profile applied.");
  } catch (error) {
    report(error instanceof Error ? error.message : "The profile coordinates are invalid.", true);
  }
});
for (const fields of endpointFields) {
  fields.kind.addEventListener("change", () => { showAnchorObject(fields); });
}
element("studio-dimension-form").addEventListener("submit", event => {
  event.preventDefault();
  const object = selectedObject();
  if (!object || object.geometry.kind !== "dimension") return;
  const [from, to] = endpointFields.map(readAnchor);
  void apply([{ op: "geometry", id: object.id, geometry: { kind: "dimension", from, to } }], "Measurement updated.");
});
cutAxis.addEventListener("change", showCutNormal);
element("studio-cut-form").addEventListener("submit", event => {
  event.preventDefault();
  if (!selectedId) return;
  const plane = cutAxis.value === "custom"
    ? { normal: cutNormalFields.map(field => field.valueAsNumber) as Vec3 }
    : { axis: cutAxis.value as "x" | "y" | "z" };
  const cut: StudioCut = { ...plane, offset: cutOffset.valueAsNumber, keep: cutKeep.value as StudioCut["keep"] };
  void apply([{ op: "cut", id: selectedId, cut }], "Cut applied.");
});
cutRemove.addEventListener("click", () => {
  if (selectedId) void apply([{ op: "cut", id: selectedId, cut: null }], "Cut cleared.");
});

dialogToggle.addEventListener("click", openCommands);
button("studio-command-close").addEventListener("click", () => { dialog.close(); });
commandForm.addEventListener("submit", event => {
  event.preventDefault();
  void submitCommands();
});
dialog.addEventListener("close", () => { dialogToggle.focus({ preventScroll: true }); });
window.addEventListener("keydown", event => {
  if (event.isComposing || event.repeat) return;
  if (!timeline.editing) {
    if (event.key === "Escape") {
      event.preventDefault();
      timeline.returnToEdit();
    }
    return;
  }
  const modifier = event.ctrlKey || event.metaKey;
  if (event.code === "Backquote" && !modifier && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    if (dialog.open) dialog.close();
    else openCommands();
    return;
  }
  if (dialog.open) {
    if (modifier && event.key === "Enter") {
      event.preventDefault();
      commandForm.requestSubmit();
    }
    return;
  }
  const editable = event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]");
  if (modifier && !editable && !event.altKey && ["z", "y"].includes(event.key.toLowerCase())) {
    event.preventDefault();
    void history(event.shiftKey || event.key.toLowerCase() === "y" ? "redo" : "undo");
  }
});
window.addEventListener("pagehide", () => {
  window.clearTimeout(viewTimer);
  unsubscribe();
  timeline.dispose();
  comparison?.dispose();
  world?.dispose();
}, { once: true });

paint();
if (bridge) {
  unsubscribe = bridge.subscribe(updated => {
    if (scene && updated.revision <= scene.revision) return;
    scene = updated;
    if (!timeline.editing) timeline.returnToEdit();
    else paint();
    report("Scene updated by the operator.");
  });
  void bridge.load().then(loaded => {
    if (scene && loaded.revision < scene.revision) return;
    scene = loaded;
    paint();
    report("Scene ready.");
  }).catch((error: unknown) => {
    report(error instanceof Error ? error.message : "The scene could not be loaded.", true);
  });
} else {
  report("Open Scene Studio in the AXIOM desktop app to edit a scene.", true);
}

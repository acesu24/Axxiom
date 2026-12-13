import { Euler, Matrix4, Vector3 } from "three";
import { createStudioGraph, hasAnchoredPosition } from "./studio-graph.js";
import type { StudioAnchor, StudioCommand, StudioObject, StudioScene, Vec3 } from "./studio.js";

type GroupCommand = Extract<StudioCommand, { op: "group" }>;
type DuplicateCommand = Extract<StudioCommand, { op: "duplicate" }>;

export function groupObjects(scene: StudioScene, command: GroupCommand, members: StudioObject[]) {
  if (new Set(command.memberIds).size !== members.length) throw new Error("A group can contain each object only once.");
  const parentId = members[0].parentId;
  if (members.some(member => member.parentId !== parentId)) {
    throw new Error("Group objects that share a parent. Move them to the same parent first.");
  }
  const physical = members.filter(member => !hasAnchoredPosition(member));
  const center: Vec3 = [0, 0, 0];
  for (const member of physical) {
    center[0] += member.position[0] / physical.length;
    center[1] += member.position[1] / physical.length;
    center[2] += member.position[2] / physical.length;
  }
  for (const member of members) {
    member.parentId = command.id;
    if (!hasAnchoredPosition(member)) {
      member.position = [
        member.position[0] - center[0], member.position[1] - center[1], member.position[2] - center[2],
      ];
    }
  }
  scene.objects.push({
    id: command.id, label: command.label, parentId, geometry: { kind: "group" },
    position: center, rotation: [0, 0, 0], color: "#70c7bd", visible: true, opacity: 1, cut: null,
  });
}

export function changeParent(scene: StudioScene, object: StudioObject, parent: StudioObject | undefined) {
  if (object.parentId === parent?.id) return;
  const graph = createStudioGraph(scene);
  if (parent && parent.geometry.kind !== "group") throw new Error(`Parent '${parent.id}' must be a group.`);
  if (parent && graph.inBranch(parent.id, object.id)) throw new Error("A group cannot contain itself through its descendants.");

  if (!hasAnchoredPosition(object)) {
    const root = parent ? graph.matrix(parent.id).clone().invert() : new Matrix4();
    const local = root.multiply(graph.matrix(object.id));
    const rotation = new Euler().setFromRotationMatrix(local, "XYZ");
    const clean = (value: number) => Math.abs(value) < 1e-12 ? 0 : value;
    const position = new Vector3().setFromMatrixPosition(local);
    object.position = [clean(position.x), clean(position.y), clean(position.z)];
    object.rotation = [clean(rotation.x), clean(rotation.y), clean(rotation.z)];
  }
  object.parentId = parent?.id;
}

function copyAnchor<T extends StudioAnchor>(anchor: T, copies: Map<string, string>): T {
  if (anchor.kind !== "object") return anchor;
  return { ...anchor, id: copies.get(anchor.id) ?? anchor.id };
}

export function duplicateObjects(scene: StudioScene, original: StudioObject, command: DuplicateCommand) {
  const graph = createStudioGraph(scene);
  const descendants = scene.objects.filter(item => item.id !== original.id && graph.inBranch(item.id, original.id));
  const copies = new Map<string, string>([[original.id, command.newId]]);
  // Leave room for a numbered suffix and keep a shortened ID distinct from its full root ID.
  const prefix = command.newId.length <= 44 ? command.newId : command.newId.slice(0, 40);
  descendants.forEach((item, index) => {
    copies.set(item.id, prefix + "-" + (index + 1));
  });
  const ids = new Set(scene.objects.map(item => item.id));
  for (const id of copies.values()) {
    if (ids.has(id)) throw new Error(`Object ID '${id}' already exists.`);
    ids.add(id);
  }

  const offset = command.offset ?? [0, 0, 0];
  const groupCopies = [original, ...descendants].map(item => {
    let geometry = item.geometry;
    if (geometry.kind === "dimension") {
      geometry = { ...geometry, from: copyAnchor(geometry.from, copies), to: copyAnchor(geometry.to, copies) };
    } else if (geometry.kind === "note" && geometry.anchor) {
      geometry = { ...geometry, anchor: copyAnchor(geometry.anchor, copies) };
    }
    const position: Vec3 = item === original ? [
      item.position[0] + offset[0], item.position[1] + offset[1], item.position[2] + offset[2],
    ] : item.position;
    return {
      ...item, id: copies.get(item.id)!, geometry, position,
      label: item === original ? `${item.label.slice(0, 75)} copy` : item.label,
      parentId: item.parentId ? copies.get(item.parentId) ?? item.parentId : undefined,
    };
  });
  scene.objects.push(...groupCopies);
}

import { Euler, Matrix4, Vector3 } from "three";
import type { StudioAnchor, StudioObject, StudioStage, Vec3 } from "./studio.js";

export function hasAnchoredPosition(object: StudioObject) {
  return object.geometry.kind === "dimension" || (object.geometry.kind === "note" && Boolean(object.geometry.anchor));
}

function references(object: StudioObject): string[] {
  const geometry = object.geometry;
  if (geometry.kind === "note") return geometry.anchor ? [geometry.anchor.id] : [];
  if (geometry.kind !== "dimension") return [];
  return [geometry.from, geometry.to].flatMap(anchor => anchor.kind === "object" ? [anchor.id] : []);
}

export function createStudioGraph(scene: StudioStage) {
  const index = new Map(scene.objects.map(object => [object.id, object]));
  const matrices = new Map<string, Matrix4>();
  const lineages = new Map<string, string[]>();

  function object(id: string) {
    const result = index.get(id);
    if (!result) throw new Error(`Object '${id}' does not exist in this scene.`);
    return result;
  }

  function lineage(id: string) {
    const cached = lineages.get(id);
    if (cached) return cached;
    const visited = new Set<string>();
    let entry = object(id);
    while (true) {
      if (visited.has(entry.id)) throw new Error("A group cannot contain itself through its descendants.");
      visited.add(entry.id);
      if (!entry.parentId) break;
      const parent = object(entry.parentId);
      if (parent.geometry.kind !== "group") throw new Error(`Parent '${parent.id}' must be a group.`);
      entry = parent;
    }
    const result = [...visited];
    lineages.set(id, result);
    return result;
  }

  function matrix(id: string): Matrix4 {
    const cached = matrices.get(id);
    if (cached) return cached;
    lineage(id);
    const entry = object(id);
    const local = new Matrix4().makeRotationFromEuler(new Euler(...entry.rotation, "XYZ")).setPosition(...entry.position);
    if (entry.parentId) local.premultiply(matrix(entry.parentId));
    matrices.set(id, local);
    return local;
  }

  function point(id: string, localPoint: Vec3): Vec3 {
    return new Vector3(...localPoint).applyMatrix4(matrix(id)).toArray();
  }

  function inBranch(id: string, ancestor: string) {
    return lineage(id).includes(ancestor);
  }

  function enabled(id: string) {
    return lineage(id).every(ancestor => object(ancestor).visible);
  }

  function visible(id: string) {
    const targets = references(object(id));
    if (!enabled(id) || !targets.every(enabled)) return false;
    const isolated = scene.isolatedId;
    if (!isolated || inBranch(id, isolated)) return true;
    return targets.length > 0 && targets.every(anchor => inBranch(anchor, isolated));
  }

  function opacity(id: string) {
    return lineage(id).reduce((alpha, ancestor) => alpha * object(ancestor).opacity, 1);
  }

  function anchorPoint(anchor: StudioAnchor): Vec3 {
    if (anchor.kind === "world") return anchor.point;
    const target = index.get(anchor.id);
    if (!target) throw new Error(`The anchor refers to missing object '${anchor.id}'.`);
    if (hasAnchoredPosition(target)) {
      throw new Error(`Anchor '${anchor.id}' must refer to a scene object with its own transform.`);
    }
    return point(anchor.id, anchor.point);
  }

  return { matrix, point, anchorPoint, inBranch, visible, opacity, depth: (id: string) => lineage(id).length - 1 };
}

export type StudioGraph = ReturnType<typeof createStudioGraph>;

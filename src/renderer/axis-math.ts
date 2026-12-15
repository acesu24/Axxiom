import type { StudioCamera } from "../shared/studio.js";

export type AxisKey = "x" | "y" | "z" | "-x" | "-y" | "-z";

export interface ProjectedAxis {
  key: AxisKey;
  label: string;
  positive: boolean;
  /** Screen-space x relative to center in [-1, 1] */
  sx: number;
  /** Screen-space y relative to center in [-1, 1] (downward positive for SVG) */
  sy: number;
  /** Depth along camera view direction (positive = closer to viewer) */
  depth: number;
}

const AXES: ReadonlyArray<{ key: AxisKey; label: string; positive: boolean; vec: readonly [number, number, number] }> = [
  { key: "x", label: "X", positive: true, vec: [1, 0, 0] },
  { key: "z", label: "Z", positive: true, vec: [0, 1, 0] },
  { key: "y", label: "Y", positive: true, vec: [0, 0, 1] },
  { key: "-x", label: "−X", positive: false, vec: [-1, 0, 0] },
  { key: "-z", label: "−Z", positive: false, vec: [0, -1, 0] },
  { key: "-y", label: "−Y", positive: false, vec: [0, 0, -1] },
];

function normalize(v: readonly [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross(a: readonly [number, number, number], b: readonly [number, number, number]): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Projects world X/Y/Z unit vectors onto the camera's screen basis and
 * sorts them back-to-front so overlapping axes render with true 3D depth.
 */
export function projectAxes(camera: StudioCamera): ProjectedAxis[] {
  const back = normalize([
    camera.eye[0] - camera.target[0],
    camera.eye[1] - camera.target[1],
    camera.eye[2] - camera.target[2],
  ]);
  const worldUp: [number, number, number] = Math.abs(back[1]) > 0.985 ? [0, 0, -1] : [0, 1, 0];
  const right = normalize(cross(worldUp, back));
  const up = normalize(cross(back, right));

  return AXES.map(({ key, label, positive, vec }) => ({
    key,
    label,
    positive,
    sx: dot(vec, right),
    sy: -dot(vec, up),
    depth: dot(vec, back),
  })).sort((a, b) => a.depth - b.depth);
}

/**
 * Computes a clean camera eye direction along the requested axis.
 */
export function axisSnapDirection(axis: AxisKey): [number, number, number] {
  switch (axis) {
    case "x": return [1, 0.08, 0];
    case "-x": return [-1, 0.08, 0];
    case "z": return [0.001, 1, 0.08];
    case "-z": return [0.001, -1, 0.08];
    case "y": return [0, 0.08, 1];
    case "-y": return [0, 0.08, -1];
  }
}

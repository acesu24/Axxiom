import { createStudioGraph } from "./studio-graph.js";
import type { StudioGeometry, StudioStage } from "./studio.js";

type Dimension = Extract<StudioGeometry, { kind: "dimension" }>;

export function resolveDimension(scene: StudioStage, geometry: Dimension, graph = createStudioGraph(scene)) {
  const from = graph.anchorPoint(geometry.from);
  const to = graph.anchorPoint(geometry.to);
  return { from, to, distanceM: Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) };
}

export function formatDistance(metres: number) {
  return Number(metres.toPrecision(6)) + " m";
}

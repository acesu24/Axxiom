import { CatmullRomCurve3, Vector3 } from "three";
import type { StudioGeometry, Vec3 } from "./studio.js";

export type StudioDrawing = Extract<StudioGeometry, { kind: "curve" | "plot" | "vectorField" }>;
type Curve = Extract<StudioDrawing, { kind: "curve" }>;
type Plot = Extract<StudioDrawing, { kind: "plot" }>;
type VectorField = Extract<StudioDrawing, { kind: "vectorField" }>;

export function isStudioDrawing(geometry: StudioGeometry): geometry is StudioDrawing {
  return geometry.kind === "curve" || geometry.kind === "plot" || geometry.kind === "vectorField";
}

export function studioCurvePoints(curve: Curve): Vec3[] {
  const spline = new CatmullRomCurve3(curve.points.map(point => new Vector3(...point)), false, "centripetal");
  const points = spline.getPoints(curve.samples - 1).map(point => point.toArray());
  points[0] = [...curve.points[0]];
  points[points.length - 1] = [...curve.points[curve.points.length - 1]];
  return points;
}

// Interpolate the displayed segments only. Keep both ordinates at a jump.
export function plotReading(plot:Plot,x:number):number[]{
  const i=plot.points.findIndex(p=>p[0]>=x);
  if(i<0)return [];
  const [b,y]=plot.points[i];
  if(b===x)return plot.points[i+1]?.[0]===x?[y,plot.points[i+1][1]]:[y];
  if(!i)return [];
  const [a,v]=plot.points[i-1];
  return [v+(y-v)*((x-a)/(b-a))];
}

export function studioPlotPoints(plot: Plot): Vec3[] {
  const xSpan = plot.x.max - plot.x.min;
  const ySpan = plot.y.max - plot.y.min;
  return plot.points.map(([x, y]) => [
    ((x - plot.x.min) / xSpan) * plot.width,
    ((y - plot.y.min) / ySpan) * plot.height,
    0,
  ]);
}

export function studioVectorArrows(field: VectorField): { position: Vec3; vector: Vec3 }[] {
  return field.samples.map(({ position, vector: [x, y, z] }) => ({
    position: [...position],
    vector: [x * field.scale, y * field.scale, z * field.scale],
  }));
}

function arrowTip(position: Vec3, vector: Vec3): Vec3 {
  return [position[0] + vector[0], position[1] + vector[1], position[2] + vector[2]];
}

export function validateStudioDrawing(geometry: StudioDrawing): void {
  switch (geometry.kind) {
    case "curve": {
      const { points } = geometry;
      for (let index = 1; index < points.length; index++) {
        if (points[index].every((coordinate, axis) => coordinate === points[index - 1][axis])) {
          throw new Error("Consecutive curve controls must be distinct.");
        }
      }
      if (studioCurvePoints(geometry).some(point => !point.every(Number.isFinite))) {
        throw new Error("The curve produced a non-finite sample.");
      }
      return;
    }
    case "plot": {
      const { x, y, points, allowJumps } = geometry;
      if (!(x.min < x.max && y.min < y.max)) {
        throw new Error("Both plot axis minima must be smaller than their maxima.");
      }
      let previousX = -Infinity;
      let previousWasJump = false;
      for (const [pointX, pointY] of points) {
        if (!(pointX >= x.min && pointX <= x.max && pointY >= y.min && pointY <= y.max)) {
          throw new Error("Plot points must lie within the declared axis ranges.");
        }
        const sameX = pointX === previousX;
        if (pointX < previousX || (sameX && (!allowJumps || previousWasJump))) {
          throw new Error(allowJumps ? "Plot X values must increase apart from a single pair at each jump." : "Plot X values must increase strictly.");
        }
        previousWasJump = sameX;
        previousX = pointX;
      }
      return;
    }
    case "vectorField": {
      const positions = new Set<string>();
      for (const { position, vector } of studioVectorArrows(geometry)) {
        const key = position.join(",");
        if (positions.has(key)) throw new Error("Vector field sample positions must be distinct.");
        positions.add(key);
        if (!arrowTip(position, vector).every(coordinate => Math.abs(coordinate) <= 1000)) {
          throw new Error("Scaled vector field arrow tips must stay within ±1,000 metres on each local axis.");
        }
      }
    }
  }
}

export function studioDrawingBounds(geometry: StudioDrawing): { center: Vec3; radius: number } {
  if (geometry.kind === "plot") {
    const center: Vec3 = [geometry.width / 2, geometry.height / 2, 0];
    return { center, radius: Math.hypot(center[0], center[1]) };
  }
  const points = geometry.kind === "curve"
    ? studioCurvePoints(geometry)
    : studioVectorArrows(geometry).flatMap(({ position, vector }) => [position, arrowTip(position, vector)]);
  const center: Vec3 = [0, 0, 0];
  for (const axis of [0, 1, 2] as const) {
    const coordinates = points.map(point => point[axis]);
    center[axis] = (Math.min(...coordinates) + Math.max(...coordinates)) / 2;
  }
  const radius = Math.max(...points.map(([x, y, z]) => Math.hypot(x - center[0], y - center[1], z - center[2])));
  return { center, radius };
}

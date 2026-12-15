import type { StudioCamera } from "../shared/studio.js";
import { axisSnapDirection, projectAxes, type AxisKey, type ProjectedAxis } from "./axis-math.js";

export { axisSnapDirection, projectAxes, type AxisKey, type ProjectedAxis };

const SVG_NS = "http://www.w3.org/2000/svg";
const AXIS_COLORS: Record<AxisKey, string> = {
  x: "#ff6b7a",
  "-x": "#ff6b7a",
  y: "#62e89d",
  "-y": "#62e89d",
  z: "#67b8ff",
  "-z": "#67b8ff",
};

export class AxisGizmo {
  private readonly svg: SVGSVGElement;
  private readonly itemsGroup: SVGGElement;
  private enabled = true;
  private lastCamera: StudioCamera = { eye: [6, 4, 8], target: [0, 0, 0] };

  constructor(
    private readonly host: HTMLElement,
    private readonly onSnap?: (axis: AxisKey) => void,
    private readonly onReset?: () => void,
  ) {
    this.svg = document.createElementNS(SVG_NS, "svg");
    this.svg.setAttribute("viewBox", "-44 -44 88 88");
    this.svg.setAttribute("class", "axis-gizmo-svg");
    this.svg.setAttribute("role", "img");
    this.svg.setAttribute("aria-label", "3D orientation axes (X, Y, Z). Click an axis to snap view.");

    const ring = document.createElementNS(SVG_NS, "circle");
    ring.setAttribute("cx", "0");
    ring.setAttribute("cy", "0");
    ring.setAttribute("r", "38");
    ring.setAttribute("class", "axis-gizmo-ring");

    this.itemsGroup = document.createElementNS(SVG_NS, "g");

    const origin = document.createElementNS(SVG_NS, "circle");
    origin.setAttribute("cx", "0");
    origin.setAttribute("cy", "0");
    origin.setAttribute("r", "3.2");
    origin.setAttribute("class", "axis-gizmo-origin");
    origin.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      this.onReset?.();
    });

    this.svg.append(ring, this.itemsGroup, origin);
    this.host.replaceChildren(this.svg);
    this.update(this.lastCamera);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.host.hidden = !enabled;
  }

  update(camera: StudioCamera): void {
    this.lastCamera = camera;
    if (!this.enabled) return;
    const projected = projectAxes(camera);
    const radius = 25;
    const nodes: SVGElement[] = [];

    for (const axis of projected) {
      const x2 = axis.sx * radius;
      const y2 = axis.sy * radius;
      const color = AXIS_COLORS[axis.key];
      const opacity = axis.positive
        ? (0.48 + 0.52 * ((axis.depth + 1) / 2)).toFixed(2)
        : (0.16 + 0.24 * ((axis.depth + 1) / 2)).toFixed(2);

      const group = document.createElementNS(SVG_NS, "g");
      group.setAttribute("class", axis.positive ? "axis-gizmo-item pos" : "axis-gizmo-item neg");
      group.setAttribute("opacity", opacity);

      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", "0");
      line.setAttribute("y1", "0");
      line.setAttribute("x2", (axis.positive ? x2 * 0.78 : x2 * 0.56).toFixed(2));
      line.setAttribute("y2", (axis.positive ? y2 * 0.78 : y2 * 0.56).toFixed(2));
      line.setAttribute("stroke", color);
      line.setAttribute("stroke-width", axis.positive ? "2" : "1.2");
      line.setAttribute("stroke-linecap", "round");
      group.append(line);

      const tip = document.createElementNS(SVG_NS, "circle");
      tip.setAttribute("cx", (axis.positive ? x2 : x2 * 0.62).toFixed(2));
      tip.setAttribute("cy", (axis.positive ? y2 : y2 * 0.62).toFixed(2));
      tip.setAttribute("r", axis.positive ? "7.4" : "3.6");
      tip.setAttribute("fill", axis.positive ? color : "rgba(8, 16, 28, 0.8)");
      tip.setAttribute("stroke", color);
      tip.setAttribute("stroke-width", axis.positive ? "0" : "1.1");
      group.append(tip);

      if (axis.positive) {
        const label = document.createElementNS(SVG_NS, "text");
        label.setAttribute("x", x2.toFixed(2));
        label.setAttribute("y", (y2 + 3.1).toFixed(2));
        label.setAttribute("text-anchor", "middle");
        label.setAttribute("class", "axis-gizmo-label");
        label.textContent = axis.label;
        group.append(label);
      }

      if (this.onSnap) {
        group.addEventListener("click", (e) => {
          e.stopPropagation();
          this.onSnap?.(axis.key);
        });
      }
      nodes.push(group);
    }

    this.itemsGroup.replaceChildren(...nodes);
  }
}

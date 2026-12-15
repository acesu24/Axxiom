import { z } from "zod";
import { createStudioGraph } from "../shared/studio-graph.js";
import { evaluateModel } from "../shared/parameters.js";
import { explorationControls, maximumStudioCues, type StudioScene } from "../shared/studio.js";
import { worldBounds } from "./scene-measure.js";

export type ReflectionDomain = "geometry" | "procedural" | "solvers" | "reactivity" | "animation" | "camera";

export interface EngineCapability {
  name: string;
  domain: ReflectionDomain;
  signature: string;
  summary: string;
  params?: Record<string, string>;
  example?: string;
}

export const reflectInputSchema = z.strictObject({
  tier: z.enum(["discovery", "signatures", "detail", "scene_query"]).default("discovery"),
  domain: z.enum(["geometry", "procedural", "solvers", "reactivity", "animation", "camera"]).optional(),
  names: z.array(z.string().min(1).max(48)).max(12).optional(),
  query: z.strictObject({
    ids: z.array(z.string().min(1).max(48)).max(24).optional(),
    kind: z.string().max(32).optional(),
    includeBounds: z.boolean().optional(),
    includeQuantities: z.boolean().optional(),
  }).optional(),
});

export type ReflectInput = z.input<typeof reflectInputSchema>;

const BUILTIN_CAPABILITIES: readonly EngineCapability[] = [
  // Geometry
  { name: "ax.box", domain: "geometry", signature: "ax.box(id, [sx,sy,sz], opts?)", summary: "Solid box centered at opts.at; supports finish, color, opacity, rot, tag, pin, parentId.", example: `ax.box("beam", [6, 0.4, 0.3], { at: [0, 0.2, 0], finish: "steel", tag: "Beam" })` },
  { name: "ax.cyl", domain: "geometry", signature: "ax.cyl(id, r, len, opts?)", summary: "Solid cylinder; pass axis:'y' for vertical +Y or axis:'x' for horizontal +X (default local Z).", example: `ax.cyl("col", 0.25, 3, { at: [0, 1.5, 0], axis: "y", finish: "concrete" })` },
  { name: "ax.tube", domain: "geometry", signature: "ax.tube(id, rOut, rIn, len, opts?)", summary: "Hollow cylindrical tube/pipe; pass axis:'x'|'y'|'z'." },
  { name: "ax.sphere", domain: "geometry", signature: "ax.sphere(id, r, opts?)", summary: "Smooth revolved 3D sphere of radius r centered at opts.at." },
  { name: "ax.cone", domain: "geometry", signature: "ax.cone(id, r, height, opts?)", summary: "Revolved 3D cone with base radius r and height along +Y." },
  { name: "ax.arrow", domain: "geometry", signature: "ax.arrow(id, [vx,vy,vz], opts?)", summary: "3D vector arrow from opts.at along vector; auto-registered as overlay arrow." },
  { name: "ax.line", domain: "geometry", signature: "ax.line(id, [[x,y,z],...], opts?)", summary: "3D polyline through 2-256 vertices." },
  { name: "ax.curve", domain: "geometry", signature: "ax.curve(id, controls, opts?)", summary: "Smooth interpolated 3D curve (2-32 control points, opts.samples up to 128)." },
  { name: "ax.profile", domain: "geometry", signature: "ax.profile(id, outline2D, len, opts?)", summary: "Extruded 2D polygon profile (e.g. I-beam, T-beam, weir wall) with optional opts.holes." },
  { name: "ax.mesh", domain: "geometry", signature: "ax.mesh(id, vertices, faces, opts?)", summary: "Arbitrary custom 3D triangle mesh (up to 512 vertices, 1024 faces)." },
  { name: "ax.sweep", domain: "geometry", signature: "ax.sweep(id, stations, opts?)", summary: "Swept tubular path through 2-17 {center:[x,y,z], radius, bore?} stations." },
  { name: "ax.surface", domain: "geometry", signature: "ax.surface(id, {xyz:[ex,ey,ez], rows?, columns?, args?, field?}, opts?)", summary: "Parametric 3D surface from u,v in [0,1] expressions; supports scalar heatmap field & displacement." },
  { name: "ax.loft", domain: "geometry", signature: "ax.loft(id, sections, opts?)", summary: "Lofted 3D solid along Z sections [{z, outline}]; supports opts.bend & opts.twist (rad/m)." },
  { name: "ax.revolve", domain: "geometry", signature: "ax.revolve(id, [[r,y],...], opts?)", summary: "Solid/shell of revolution around Y axis (2-48 profile points, opts.segments)." },
  { name: "ax.boolean", domain: "geometry", signature: "ax.boolean(id, 'union'|'difference'|'intersection', left, right, opts?)", summary: "CSG solid boolean (up to 6 chained opts.steps)." },
  { name: "ax.particles", domain: "geometry", signature: "ax.particles(id, count, [ex,ey,ez], opts?)", summary: "GPU particle cloud (up to 4096 points) from expressions of u,v,i." },
  { name: "ax.vectorField", domain: "geometry", signature: "ax.vectorField(id, samples, opts?)", summary: "3D vector field (up to 64 {position, vector} arrows) with optional opts.pulseHz." },
  { name: "ax.plot", domain: "geometry", signature: "ax.plot(id, {width,height,x,y,points}, opts?)", summary: "Live 2D analytical chart in 3D space (bindable via model.traces or model.beam)." },
  { name: "ax.dim", domain: "geometry", signature: "ax.dim(id, from, to, label?, opts?)", summary: "3D engineering dimension line between two [x,y,z] world points or object anchors." },
  { name: "ax.note", domain: "geometry", signature: "ax.note(id, text, [x,y,z]|anchor, opts?)", summary: "Floating callout note at world XYZ or anchored to an object." },
  { name: "ax.group", domain: "geometry", signature: "ax.group(id, memberIds, label?)", summary: "Hierarchical parent group of 2+ existing objects." },

  // Procedural & Math
  { name: "ax.ring", domain: "procedural", signature: "ax.ring(count, radius, (i, angle, x, z) => ...)", summary: "Iterate count evenly spaced points around a circle of given radius (up to 120)." },
  { name: "ax.grid", domain: "procedural", signature: "ax.grid(nx, nz, dx, dz, (idx, ix, iz, x, z) => ...)", summary: "Iterate centered 2D grid positions." },
  { name: "ax.linspace", domain: "procedural", signature: "ax.linspace(a, b, n) -> number[]", summary: "Return n evenly spaced numbers from a to b." },
  { name: "ax.vec", domain: "procedural", signature: "ax.vec.{add,sub,scale,dot,cross,len,dist,norm,lerp}", summary: "Pure 3D vector math utilities." },
  { name: "ax.rand", domain: "procedural", signature: "ax.rand() -> [0,1)", summary: "Deterministic seeded pseudo-random generator." },
  { name: "ax.explode", domain: "procedural", signature: "ax.explode(ids, factor?, durationMs?)", summary: "Auto-generate assembled + exploded view animation cues." },

  // Deterministic Engineering Solvers
  { name: "ax.solveBeam", domain: "solvers", signature: "ax.solveBeam({spanM, loads:[{kind:'point',xM,forceKN}|{kind:'uniform',fromM,toM,loadKNPerM}]})", summary: "Exact static simply-supported beam reactions, shear, and peak bending moment." },
  { name: "ax.solveCele", domain: "solvers", signature: "ax.solveCele({domain:'weir'|'hydrostatic'|'rankine'|'mohr'|'truss2d'|'vertical_curve'|'horizontal_curve', ...})", summary: "Exact SI CELE solver for HGE, PSAD, and MSTE problems." },
  { name: "ax.measure", domain: "solvers", signature: "ax.measure({ids?, from?, to?})", summary: "World bounding boxes, center distance, surface clearance, and collision report." },

  // Reactivity & Models
  { name: "ax.model", domain: "reactivity", signature: "ax.model({inputs, formulas, bindings, traces?, beam?, checks?, steps?})", summary: "Reactive parametric dependency graph with unit-checked formulas, 3D bindings, and step-locked derivations." },
  { name: "ax.explore", domain: "reactivity", signature: "ax.explore({name, label, step, handle?, additional?})", summary: "Expose 1-4 live learner sliders + optional 3D drag handles." },
  { name: "ax.set", domain: "reactivity", signature: "ax.set(inputName, value)", summary: "Recompute all dependent formulas and geometry from an input." },
  { name: "ax.detail", domain: "reactivity", signature: "ax.detail({id, title, reference?, quantity?, mode?}|null)", summary: "Open or clear a split/overlay close-up view of one solid." },
  { name: "ax.lesson", domain: "reactivity", signature: "ax.lesson({goal, assumptions?, focus, hold?, checks?}|null)", summary: "Persist teaching objective and held engineering invariants across follow-ups." },

  // Animation & Edits
  { name: "ax.cue", domain: "animation", signature: "ax.cue(id, label, durationMs?, {tracks?, inputTracks?}?)", summary: "Capture timeline keyframe state; animate physics via inputTracks." },
  { name: "ax.transform", domain: "animation", signature: "ax.transform(id, {position?, rotation?})", summary: "Move or rotate an existing object." },
  { name: "ax.cut", domain: "animation", signature: "ax.cut(id, {normal:[x,y,z], offset, keep?:'positive'|'negative'}|null)", summary: "Slice a solid with a local plane (with solid cap rendering)." },
  { name: "ax.style", domain: "animation", signature: "ax.style(id, {color?, finish?, opacity?, visible?})", summary: "Update material/visibility of an existing object." },

  // Camera & Framing
  { name: "ax.camera", domain: "camera", signature: "ax.camera([ex,ey,ez], [tx,ty,tz])", summary: "Set 3D camera eye and look-at target." },
  { name: "ax.inspect", domain: "camera", signature: "ax.inspect(targetIds, {allowOrbit?, diagram?, overlayArrows?, pins?}?)", summary: "Verify final camera framing and visibility of 1-8 physical targets." },
  { name: "ax.clear", domain: "camera", signature: "ax.clear()", summary: "Clear previous scene before starting a new topic." },
  { name: "ax.say", domain: "camera", signature: "ax.say(text)", summary: "Set concise floating explanation (<=320 chars, supports inline $LaTeX$)." },
];

export class EngineReflectionRegistry {
  readonly version = "2.0.0";
  private readonly capabilities = new Map<string, EngineCapability>();
  private cachedSignatureDigest?: string;

  constructor(initial: readonly EngineCapability[] = BUILTIN_CAPABILITIES) {
    for (const cap of initial) this.capabilities.set(cap.name, cap);
  }

  register(cap: EngineCapability): void {
    this.capabilities.set(cap.name, cap);
    this.cachedSignatureDigest = undefined;
  }

  /** Ultra-compact stable API summary cached for prompt injection (<280 tokens). */
  compactCoreInterface(): string {
    if (this.cachedSignatureDigest) return this.cachedSignatureDigest;
    const byDomain = new Map<ReflectionDomain, string[]>();
    for (const cap of this.capabilities.values()) {
      const list = byDomain.get(cap.domain) ?? [];
      list.push(cap.signature);
      byDomain.set(cap.domain, list);
    }
    const lines = [`AXIOM Spatial Engine v${this.version} (sandboxed JS via "ax" global, +Y up, metres, radians):`];
    for (const [domain, sigs] of byDomain) {
      lines.push(`- ${domain}: ${sigs.join(" | ")}`);
    }
    this.cachedSignatureDigest = lines.join("\n");
    return this.cachedSignatureDigest;
  }

  reflect(raw: unknown, scene: StudioScene, snapshots: string[] = []) {
    const input = reflectInputSchema.parse(raw ?? {});
    if (input.tier === "discovery") {
      const domains: Record<string, { count: number; names: string[] }> = {};
      for (const cap of this.capabilities.values()) {
        if (input.domain && cap.domain !== input.domain) continue;
        const entry = domains[cap.domain] ?? { count: 0, names: [] };
        entry.count++;
        entry.names.push(cap.name);
        domains[cap.domain] = entry;
      }
      return {
        version: this.version,
        tier: "discovery" as const,
        limits: { maxObjects: 120, maxCommands: 160, maxCues: maximumStudioCues, maxControls: 4, scriptTimeoutMs: 750, scriptMemoryMB: 16 },
        domains,
        active: {
          revision: scene.revision,
          objectCount: scene.objects.length,
          controls: explorationControls(scene).map(c => c.name),
          cues: (scene.timeline ?? []).map(c => c.id),
          snapshots,
        },
      };
    }

    if (input.tier === "signatures") {
      const list = [...this.capabilities.values()]
        .filter(c => !input.domain || c.domain === input.domain)
        .map(c => ({ name: c.name, domain: c.domain, signature: c.signature }));
      return { version: this.version, tier: "signatures" as const, capabilities: list };
    }

    if (input.tier === "detail") {
      const requested = new Set(input.names ?? []);
      const matched = [...this.capabilities.values()].filter(c =>
        requested.size ? (requested.has(c.name) || requested.has(c.name.replace(/^ax\./, "")))
          : (!input.domain || c.domain === input.domain),
      );
      return { version: this.version, tier: "detail" as const, capabilities: matched };
    }

    // tier === "scene_query": live object property introspection without dumping giant arrays
    const q = input.query ?? {};
    const graph = createStudioGraph(scene);
    const idFilter = q.ids?.length ? new Set(q.ids) : undefined;
    const objects = scene.objects
      .filter(o => (!idFilter || idFilter.has(o.id)) && (!q.kind || o.geometry.kind === q.kind))
      .slice(0, 48)
      .map(o => ({
        id: o.id,
        label: o.label,
        kind: o.geometry.kind,
        position: o.position,
        rotation: o.rotation,
        color: o.color,
        finish: o.finish,
        opacity: o.opacity,
        visible: graph.visible(o.id),
        parentId: o.parentId ?? null,
        ...(q.includeBounds ? { bounds: worldBounds(scene, o, graph) } : {}),
      }));
    const quantities = q.includeQuantities && scene.model
      ? evaluateModel(scene.model).quantities
      : undefined;
    return {
      version: this.version,
      tier: "scene_query" as const,
      revision: scene.revision,
      camera: scene.camera,
      objectCount: scene.objects.length,
      objects,
      ...(quantities ? { quantities } : {}),
    };
  }
}

export const defaultEngineRegistry = new EngineReflectionRegistry();

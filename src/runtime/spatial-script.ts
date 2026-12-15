import { getQuickJS, type QuickJSContext, type QuickJSHandle, type QuickJSWASMModule } from "quickjs-emscripten";
import { analyzeStudioBeam, beamAnalysisInput } from "./studio-calculations.js";
import { measureScene } from "./scene-measure.js";
import { compactSceneForCoach, expandCommands } from "./visual-revision.js";
import { celeInputSchema, solveCele } from "../shared/engineering-cele.js";
import type { StudioScene } from "../shared/studio.js";

export interface SpatialScriptOptions {
  timeoutMs?: number;
  memoryLimitBytes?: number;
  maxStackBytes?: number;
  maxCommands?: number;
  maxSolverCalls?: number;
  seed?: number;
}

export interface SpatialScriptResult {
  ok: true;
  commands: unknown[];
  text?: string;
  computed: Record<string, unknown>;
  commandCount: number;
  execMs: number;
  solverCalls: number;
}

export interface SpatialScriptFailure {
  ok: false;
  error: string;
  stage: "size" | "timeout" | "memory" | "runtime" | "budget" | "output";
  execMs: number;
}

export type SpatialScriptOutcome = SpatialScriptResult | SpatialScriptFailure;

const MAX_CODE_CHARS = 24_000;
const MAX_SOLVER_PAYLOAD_BYTES = 32_768;
const MAX_OUTPUT_BYTES = 262_144;
const MAX_COMPUTED_BYTES = 16_384;
const MAX_COMPUTED_KEYS = 24;
const DEFAULT_TIMEOUT_MS = 750;
const DEFAULT_MEMORY_BYTES = 16 * 1024 * 1024;
const DEFAULT_STACK_BYTES = 512 * 1024;
const DEFAULT_MAX_COMMANDS = 160;
const DEFAULT_MAX_SOLVERS = 8;

let quickjsPromise: Promise<QuickJSWASMModule> | undefined;
function loadQuickJS(): Promise<QuickJSWASMModule> {
  if (!quickjsPromise) {
    quickjsPromise = getQuickJS().catch(err => {
      quickjsPromise = undefined;
      throw err;
    });
  }
  return quickjsPromise;
}

function safeDispose(handle?: QuickJSHandle): void {
  if (handle && handle.alive) {
    try { handle.dispose(); } catch { /* ignore */ }
  }
}

function extractErrorMessage(context: QuickJSContext, errHandle: QuickJSHandle): string {
  try {
    const t = context.typeof(errHandle);
    if (t === "string") return context.getString(errHandle);
    if (t === "object") {
      const msgHandle = context.getProp(errHandle, "message");
      try {
        if (context.typeof(msgHandle) === "string") return context.getString(msgHandle);
      } finally {
        safeDispose(msgHandle);
      }
      const nameHandle = context.getProp(errHandle, "name");
      try {
        if (context.typeof(nameHandle) === "string") return context.getString(nameHandle);
      } finally {
        safeDispose(nameHandle);
      }
    }
    return `Script threw ${t}`;
  } catch {
    return "Script execution error";
  }
}

function buildGuestPrelude(maxCommands: number, seed: number): string {
  return `
"use strict";
(() => {
  const __stringify = JSON.stringify;
  const __parse = JSON.parse;
  const __hostSolve = globalThis.__hostSolve;
  delete globalThis.__hostSolve;

  const __cmds = [];
  const __computed = Object.create(null);
  let __computedKeys = 0;
  const __physicalIds = [];
  const __autoSurfaceTags = [];
  let __text = "";
  let __hasInspect = false;
  let __seed = (${Math.trunc(seed)} >>> 0) || 1337;

  function __push(cmd) {
    if (__cmds.length >= ${maxCommands}) {
      throw new Error("Command budget exceeded (max ${maxCommands}).");
    }
    __cmds.push(cmd);
    if (cmd && cmd.op === "inspect") __hasInspect = true;
  }

  function __round(n) {
    return typeof n === "number" && Number.isFinite(n) ? Number(n.toFixed(5)) : n;
  }

  function __vec3(v, fallback) {
    const src = Array.isArray(v) && v.length === 3 ? v : fallback;
    return src ? [__round(src[0]), __round(src[1]), __round(src[2])] : undefined;
  }

  function __anchor(a) {
    if (Array.isArray(a) && a.length === 3) return { kind: "world", point: __vec3(a) };
    if (a && typeof a === "object") {
      if (a.kind === "world" && Array.isArray(a.point)) return { kind: "world", point: __vec3(a.point) };
      if (a.kind === "object" && typeof a.id === "string") return { kind: "object", id: a.id, ...(a.point ? { point: __vec3(a.point) } : {}) };
      if (typeof a.id === "string") return { kind: "object", id: a.id, ...(a.point ? { point: __vec3(a.point) } : {}) };
      if (Array.isArray(a.point)) return { kind: "world", point: __vec3(a.point) };
    }
    return { kind: "world", point: [0, 0, 0] };
  }

  function __axisRot(axis, explicitRot) {
    if (Array.isArray(explicitRot) && explicitRot.length === 3) return __vec3(explicitRot);
    if (axis === "y" || axis === "Y") return [1.5708, 0, 0];
    if (axis === "x" || axis === "X") return [0, 1.5708, 0];
    return undefined;
  }

  function __addObj(id, geometry, opts) {
    const o = opts || {};
    const obj = { id: String(id), label: String(o.label || o.tag || id).slice(0, 80), geometry };
    const pos = __vec3(o.at || o.position);
    if (pos) obj.position = pos;
    const rot = __axisRot(o.axis, o.rot || o.rotation);
    if (rot) obj.rotation = rot;
    if (o.color) obj.color = String(o.color);
    if (o.finish) obj.finish = String(o.finish);
    if (typeof o.opacity === "number") obj.opacity = o.opacity;
    if (o.visible === false) obj.visible = false;
    if (o.parentId) obj.parentId = String(o.parentId);
    __push({ op: "add", object: obj });
    if (geometry.kind !== "note" && geometry.kind !== "dimension" && geometry.kind !== "group") {
      __physicalIds.push(obj.id);
    }
    if (o.tag) {
      const mid = geometry.kind === "arrow" && Array.isArray(geometry.vector)
        ? [__round(geometry.vector[0] / 2), __round(geometry.vector[1] / 2), __round(geometry.vector[2] / 2)]
        : [0, 0, 0];
      const pin = __vec3(o.pin, mid);
      const tagId = obj.id + "_tag";
      const isOpaqueSolid = (typeof o.opacity !== "number" || o.opacity >= 0.99)
        && !["arrow", "note", "dimension", "group", "polyline", "curve", "vectorField", "plot"].includes(geometry.kind)
        && !(geometry.kind === "generated" && geometry.recipe && geometry.recipe.type === "particles");
      if (!o.pin && isOpaqueSolid) {
        __autoSurfaceTags.push(tagId);
      }
      __push({
        op: "add",
        object: {
          id: tagId,
          label: String(o.tag).slice(0, 80),
          ...(o.color ? { color: String(o.color) } : {}),
          geometry: { kind: "note", text: String(o.tag).slice(0, 180), anchor: { kind: "object", id: obj.id, point: pin } },
        },
      });
    }
    return obj.id;
  }

  globalThis.ax = Object.freeze({
    rand() {
      __seed = (__seed + 0x6D2B79F5) >>> 0;
      let t = Math.imul(__seed ^ (__seed >>> 15), 1 | __seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    vec: Object.freeze({
      add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
      sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
      scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
      dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
      cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      len: (a) => Math.hypot(a[0], a[1], a[2]),
      dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
      norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
      lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    }),
    linspace(a, b, n) {
      const count = Math.max(2, Math.min(256, Math.trunc(n)));
      const out = [];
      for (let i = 0; i < count; i++) out.push(a + ((b - a) * i) / (count - 1));
      return out;
    },
    ring(count, radius, fn) {
      const n = Math.max(1, Math.min(120, Math.trunc(count)));
      for (let i = 0; i < n; i++) {
        const angle = (2 * Math.PI * i) / n;
        fn(i, angle, __round(Math.cos(angle) * radius), __round(Math.sin(angle) * radius));
      }
    },
    grid(nx, nz, dx, dz, fn) {
      const cx = Math.max(1, Math.min(24, Math.trunc(nx)));
      const cz = Math.max(1, Math.min(24, Math.trunc(nz)));
      const ox = ((cx - 1) * dx) / 2;
      const oz = ((cz - 1) * dz) / 2;
      let idx = 0;
      for (let ix = 0; ix < cx; ix++) {
        for (let iz = 0; iz < cz; iz++) {
          fn(idx++, ix, iz, __round(ix * dx - ox), __round(iz * dz - oz));
        }
      }
    },
    clear() { __push({ op: "clear" }); },
    title(t) { __push({ op: "title", title: String(t).slice(0, 80) }); },
    say(t) { __text = String(t).slice(0, 640); },
    log(key, val) {
      const k = String(key).slice(0, 48);
      if (!(k in __computed)) {
        if (__computedKeys >= ${MAX_COMPUTED_KEYS}) return;
        __computedKeys++;
      }
      __computed[k] = val;
    },
    camera(eye, target) { __push({ op: "camera", camera: { eye: __vec3(eye), target: __vec3(target) } }); },
    box(id, size, opts) { return __addObj(id, { kind: "box", size: __vec3(size) }, opts); },
    cyl(id, radius, length, opts) { return __addObj(id, { kind: "cylinder", radius: __round(radius), length: __round(length) }, opts); },
    tube(id, outerRadius, innerRadius, length, opts) {
      return __addObj(id, { kind: "tube", outerRadius: __round(outerRadius), innerRadius: __round(innerRadius), length: __round(length) }, opts);
    },
    sphere(id, radius, opts) {
      const r = Math.max(0.01, Number(radius));
      const segs = (opts && opts.segments) || 20;
      const profile = [];
      for (let i = 0; i <= 14; i++) {
        const theta = -Math.PI / 2 + (Math.PI * i) / 14;
        profile.push([__round(Math.max(0.002, Math.cos(theta) * r)), __round(Math.sin(theta) * r)]);
      }
      return __addObj(id, { kind: "generated", recipe: { type: "revolve", profile, solid: true, segments: segs } }, opts);
    },
    cone(id, radius, height, opts) {
      const r = Math.max(0.01, Number(radius));
      const h = Math.max(0.01, Number(height));
      const segs = (opts && opts.segments) || 20;
      const profile = [[0.002, -h / 2], [__round(r), -h / 2], [0.002, h / 2]];
      return __addObj(id, { kind: "generated", recipe: { type: "revolve", profile, solid: true, segments: segs } }, opts);
    },
    arrow(id, vector, opts) { return __addObj(id, { kind: "arrow", vector: __vec3(vector) }, opts); },
    line(id, points, opts) {
      const pts = Array.isArray(points) ? points : (points && Array.isArray(points.points) ? points.points : []);
      if (pts.length < 2) throw new Error("ax.line requires an array of >=2 [x,y,z] points.");
      return __addObj(id, { kind: "polyline", points: pts.slice(0, 256).map(p => __vec3(p)) }, opts);
    },
    curve(id, points, opts) {
      const pts = Array.isArray(points) ? points : (points && Array.isArray(points.points) ? points.points : []);
      if (pts.length < 2) throw new Error("ax.curve requires an array of >=2 [x,y,z] points.");
      if (pts.length > 32) {
        return __addObj(id, { kind: "polyline", points: pts.slice(0, 256).map(p => __vec3(p)) }, opts);
      }
      const samples = (opts && opts.samples) || 48;
      return __addObj(id, { kind: "curve", points: pts.map(p => __vec3(p)), samples }, opts);
    },
    profile(id, outline, length, opts) {
      const pts = Array.isArray(outline) ? outline : (outline && Array.isArray(outline.outline) ? outline.outline : []);
      if (pts.length < 3) throw new Error("ax.profile requires an array of >=3 [x,y] points.");
      const g = { kind: "profile", outline: pts.map(p => [__round(p[0]), __round(p[1])]), length: __round(length) };
      if (opts && opts.holes) g.holes = opts.holes.map(h => h.map(p => [__round(p[0]), __round(p[1])]));
      return __addObj(id, g, opts);
    },
    mesh(id, vertices, faces, opts) {
      if (!Array.isArray(vertices) || !Array.isArray(faces)) throw new Error("ax.mesh requires vertices and faces arrays.");
      return __addObj(id, { kind: "mesh", vertices: vertices.map(v => __vec3(v)), faces }, opts);
    },
    sweep(id, stations, opts) {
      const list = Array.isArray(stations) ? stations : [];
      if (list.length < 2) throw new Error("ax.sweep requires >=2 {center,radius} stations.");
      const clean = list.map(s => ({
        center: __vec3(s.center),
        radius: __round(s.radius),
        ...(s.bore !== undefined ? { bore: __round(s.bore) } : {}),
      }));
      return __addObj(id, { kind: "sweep", stations: clean }, opts);
    },
    surface(id, spec, opts) {
      const g = {
        kind: "generated",
        recipe: {
          type: "surface",
          xyz: spec.xyz || [spec.x, spec.y, spec.z],
          rows: Math.max(1, Math.min(48, Math.trunc(spec.rows || spec.uSteps || 20))),
          columns: Math.max(1, Math.min(48, Math.trunc(spec.columns || spec.vSteps || 20))),
        },
        ...(spec.args ? { args: spec.args } : {}),
        ...(spec.field ? { field: spec.field } : {}),
        bend: typeof spec.bend === "number" ? spec.bend : 0,
        twist: typeof spec.twist === "number" ? spec.twist : 0,
      };
      return __addObj(id, g, opts);
    },
    loft(id, sections, opts) {
      const list = Array.isArray(sections) ? sections : [];
      if (list.length < 2) throw new Error("ax.loft requires >=2 {z, outline} sections.");
      const g = {
        kind: "generated",
        recipe: {
          type: "loft",
          sections: list.map(s => ({
            z: __round(s.z),
            outline: (s.outline || s.points || []).map(p => [__round(p[0]), __round(p[1])]),
          })),
          subdivisions: (opts && opts.subdivisions) || 12,
        },
        bend: typeof (opts && opts.bend) === "number" ? opts.bend : 0,
        twist: typeof (opts && opts.twist) === "number" ? opts.twist : 0,
      };
      return __addObj(id, g, opts);
    },
    revolve(id, profile, opts) {
      const g = {
        kind: "generated",
        recipe: {
          type: "revolve",
          profile: profile.map(p => [__round(p[0]), __round(p[1])]),
          solid: opts && opts.solid === false ? false : true,
          segments: (opts && opts.segments) || 24,
        },
      };
      return __addObj(id, g, opts);
    },
    boolean(id, operation, left, right, opts) {
      const normOp = (op) => {
        if (op && typeof op === "object" && op.shape && typeof op.shape === "object") {
          return { center: __vec3(op.center, [0, 0, 0]), ...(op.rotation ? { rotation: __vec3(op.rotation) } : {}), shape: op.shape };
        }
        const o = op || {};
        const t = String(o.type || o.shape || "box");
        const shape = t === "cylinder"
          ? { type: "cylinder", radius: __round(o.radius || 0.5), length: __round(o.length || 1) }
          : t === "sphere"
            ? { type: "sphere", radius: __round(o.radius || 0.5) }
            : { type: "box", size: __vec3(o.size, [1, 1, 1]) };
        return { center: __vec3(o.center || o.at, [0, 0, 0]), ...(o.rotation || o.rot ? { rotation: __vec3(o.rotation || o.rot) } : {}), shape };
      };
      const steps = opts && Array.isArray(opts.steps)
        ? opts.steps.map(s => ({ operation: s.operation, operand: normOp(s.operand) }))
        : undefined;
      const recipe = { type: "boolean", operation, left: normOp(left), right: normOp(right), ...(steps ? { steps } : {}) };
      return __addObj(id, { kind: "generated", recipe }, opts);
    },
    particles(id, count, xyz, opts) {
      if (Array.isArray(xyz) && xyz.length >= 2 && Array.isArray(xyz[0])) {
        return __addObj(id, { kind: "polyline", points: xyz.slice(0, 256).map(p => __vec3(p)) }, opts);
      }
      const exprs = Array.isArray(xyz) && xyz.length === 3
        ? xyz.map(e => String(e))
        : (xyz && typeof xyz === "object" && "x" in xyz ? [String(xyz.x), String(xyz.y), String(xyz.z)] : ["0", "0", "0"]);
      const g = {
        kind: "generated",
        recipe: { type: "particles", xyz: exprs, count: Math.min(4096, Math.max(1, Math.trunc(count))), size: (opts && opts.size) || 0.06 },
        ...(opts && opts.args ? { args: opts.args } : {}),
      };
      return __addObj(id, g, opts);
    },
    vectorField(id, samples, opts) {
      const list = Array.isArray(samples) ? samples : [];
      if (!list.length) throw new Error("ax.vectorField requires a non-empty array of {position,vector} samples.");
      const g = {
        kind: "vectorField",
        unit: (opts && opts.unit) || "",
        scale: (opts && opts.scale) || 1,
        samples: list.slice(0, 64).map(s => ({ position: __vec3(s.position), vector: __vec3(s.vector) })),
        ...(opts && opts.pulseHz ? { pulseHz: opts.pulseHz } : {}),
      };
      return __addObj(id, g, opts);
    },
    plot(id, spec, opts) {
      const s = spec || {};
      const pts = Array.isArray(s.points) && s.points.length >= 2
        ? s.points.map(p => [__round(p[0]), __round(p[1])])
        : [[0, 0], [1, 0]];
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const xMinAuto = Math.min(...xs), xMaxAuto = Math.max(...xs);
      const yMinAuto = Math.min(...ys), yMaxAuto = Math.max(...ys);
      const mkAxis = (raw, fbLabel, fbUnit, lo, hi) => {
        const a = (raw && typeof raw === "object") ? raw : {};
        let min = typeof a.min === "number" ? Math.min(a.min, lo) : lo;
        let max = typeof a.max === "number" ? Math.max(a.max, hi) : hi;
        if (!(max > min)) { min = min - 1; max = min + 2; }
        return {
          label: String(a.label || fbLabel).slice(0, 32),
          unit: String(a.unit !== undefined ? a.unit : fbUnit).slice(0, 24),
          min: __round(min),
          max: __round(max),
        };
      };
      const x = mkAxis(s.x || s.xAxis, s.xLabel || "x", s.xUnit || "", typeof s.xMin === "number" ? s.xMin : xMinAuto, typeof s.xMax === "number" ? s.xMax : xMaxAuto);
      const y = mkAxis(s.y || s.yAxis, s.yLabel || "y", s.yUnit || "", typeof s.yMin === "number" ? s.yMin : yMinAuto, typeof s.yMax === "number" ? s.yMax : yMaxAuto);
      return __addObj(id, {
        kind: "plot",
        width: __round(typeof s.width === "number" ? s.width : 4),
        height: __round(typeof s.height === "number" ? s.height : 2.2),
        x,
        y,
        points: pts,
      }, opts);
    },
    dim(id, from, to, label, opts) {
      const isObjLabel = label && typeof label === "object";
      const o = isObjLabel ? { ...label } : { ...(opts || {}), ...(label ? { label: String(label) } : {}) };
      return __addObj(id, { kind: "dimension", from: __anchor(from), to: __anchor(to) }, o);
    },
    note(id, text, atOrAnchor, opts) {
      const cleanText = String(text).slice(0, 180);
      if (Array.isArray(atOrAnchor)) {
        return __addObj(id, { kind: "note", text: cleanText }, { ...(opts || {}), at: atOrAnchor });
      }
      if (atOrAnchor && typeof atOrAnchor === "object") {
        if (typeof atOrAnchor.id === "string") {
          return __addObj(id, {
            kind: "note",
            text: cleanText,
            anchor: { kind: "object", id: atOrAnchor.id, point: __vec3(atOrAnchor.point, [0, 0, 0]) },
          }, opts);
        }
        const worldPt = Array.isArray(atOrAnchor.point)
          ? atOrAnchor.point
          : Array.isArray(atOrAnchor.at)
            ? atOrAnchor.at
            : Array.isArray(atOrAnchor.position)
              ? atOrAnchor.position
              : undefined;
        if (worldPt) {
          return __addObj(id, { kind: "note", text: cleanText }, { ...(opts || {}), at: worldPt });
        }
      }
      return __addObj(id, { kind: "note", text: cleanText }, opts);
    },
    group(id, memberIds, label) {
      __push({ op: "group", id: String(id), label: String(label || id).slice(0, 80), memberIds: memberIds.map(String) });
      return String(id);
    },
    transform(id, t) {
      const cmd = { op: "transform", id: String(id) };
      if (t.position || t.at) cmd.position = __vec3(t.position || t.at);
      if (t.rotation || t.rot) cmd.rotation = __vec3(t.rotation || t.rot);
      __push(cmd);
    },
    style(id, s) { __push({ op: "style", id: String(id), ...s }); },
    cut(id, cut) {
      if (cut === null) { __push({ op: "cut", id: String(id), cut: null }); return; }
      const c = { ...cut };
      if (c.side !== undefined && c.keep === undefined) { c.keep = c.side; delete c.side; }
      __push({ op: "cut", id: String(id), cut: c });
    },
    remove(id) { __push({ op: "remove", id: String(id) }); },
    duplicate(id, newId, offset) { __push({ op: "duplicate", id: String(id), newId: String(newId), ...(offset ? { offset: __vec3(offset) } : {}) }); },
    reparent(id, parentId) { __push({ op: "reparent", id: String(id), parentId: parentId === null ? null : String(parentId) }); },
    set(name, value) { __push({ op: "set", name: String(name), value: Number(value) }); },
    model(spec) { __push({ op: "model", model: spec }); },
    explore(spec) {
      if (spec && typeof spec === "object") {
        const cleaned = { ...spec };
        delete cleaned.min;
        delete cleaned.max;
        delete cleaned.unit;
        delete cleaned.value;
        __push({ op: "explore", explore: cleaned });
        return;
      }
      __push({ op: "explore", explore: spec });
    },
    detail(spec) { __push({ op: "detail", detail: spec }); },
    lesson(spec) { __push({ op: "lesson", lesson: spec }); },
    cue(id, label, durationMs, extra) {
      __push({ op: "cue_capture", id: String(id), label: String(label || id).slice(0, 80), durationMs: durationMs || 1400, ...(extra || {}) });
    },
    explode(ids, factor, durationMs) {
      __push({ op: "explode", ids: ids.map(String), ...(factor !== undefined ? { factor } : {}), ...(durationMs !== undefined ? { durationMs } : {}) });
    },
    inspect(targets, opts) {
      const list = (Array.isArray(targets) ? targets : [targets]).map(String).slice(0, 8);
      const o = { ...(opts || {}) };
      if (__autoSurfaceTags.length) {
        const pins = Array.isArray(o.pins) ? o.pins.slice() : [];
        const seen = new Set(pins.map(p => p && p.id));
        for (const tagId of __autoSurfaceTags) {
          if (pins.length >= 8) break;
          if (!seen.has(tagId)) { pins.push({ id: tagId, surface: true }); seen.add(tagId); }
        }
        if (pins.length) o.pins = pins;
      }
      __push({ op: "inspect", targets: list, ...o });
    },
    cmd(raw) { __push(raw); },
    solveBeam(input) { return __parse(__hostSolve("beam", __stringify(input))); },
    solveCele(input) {
      const payload = input && typeof input === "object" && !("domain" in input) && "kind" in input
        ? { ...input, domain: input.kind, kind: undefined }
        : input;
      return __parse(__hostSolve("cele", __stringify(payload)));
    },
    measure(input) { return __parse(__hostSolve("measure", __stringify(input || {}))); },
  });

  return function __collectResult() {
    if (!__hasInspect && __physicalIds.length) {
      const pins = __autoSurfaceTags.slice(0, 8).map(id => ({ id, surface: true }));
      __cmds.push({ op: "inspect", targets: __physicalIds.slice(0, 6), ...(pins.length ? { pins } : {}) });
    }
    return __stringify({ commands: __cmds, text: __text, computed: __computed });
  };
})()
`;
}

export async function executeSpatialScript(
  code: string,
  currentScene: StudioScene,
  options: SpatialScriptOptions = {},
): Promise<SpatialScriptOutcome> {
  if (typeof code !== "string" || !code.trim()) {
    return { ok: false, stage: "size", error: "Spatial script must be a non-empty string.", execMs: 0 };
  }
  if (code.length > MAX_CODE_CHARS) {
    return { ok: false, stage: "size", error: `Spatial script exceeds ${MAX_CODE_CHARS} character limit.`, execMs: 0 };
  }

  const timeoutMs = Math.max(50, Math.min(5000, options.timeoutMs ?? DEFAULT_TIMEOUT_MS));
  const memoryLimitBytes = Math.max(2 * 1024 * 1024, Math.min(64 * 1024 * 1024, options.memoryLimitBytes ?? DEFAULT_MEMORY_BYTES));
  const maxStackBytes = Math.max(64 * 1024, Math.min(2 * 1024 * 1024, options.maxStackBytes ?? DEFAULT_STACK_BYTES));
  const maxCommands = Math.max(1, Math.min(160, options.maxCommands ?? DEFAULT_MAX_COMMANDS));
  const maxSolverCalls = Math.max(0, Math.min(16, options.maxSolverCalls ?? DEFAULT_MAX_SOLVERS));

  const QuickJS = await loadQuickJS();
  const evalStarted = Date.now();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(memoryLimitBytes);
  runtime.setMaxStackSize(maxStackBytes);

  let timedOut = false;
  let interruptTicks = 0;
  const maxTicks = Math.max(5_000, timeoutMs * 250);
  runtime.setInterruptHandler(() => {
    interruptTicks++;
    if (Date.now() - evalStarted > timeoutMs || interruptTicks > maxTicks) {
      timedOut = true;
      return true;
    }
    return false;
  });

  const context = runtime.newContext();
  let collectorHandle: QuickJSHandle | undefined;
  let solverCalls = 0;

  try {
    // 1. Inject frozen read-only compact scene snapshot
    const { timeline: _tl, ...sceneWithoutTimeline } = currentScene;
    const compactJson = JSON.stringify(compactSceneForCoach(sceneWithoutTimeline));
    const sceneSetup = context.evalCode(`globalThis.scene = Object.freeze(${compactJson});`);
    if (sceneSetup.error) {
      runtime.removeInterruptHandler();
      runtime.setMemoryLimit(-1);
      const msg = extractErrorMessage(context, sceneSetup.error);
      safeDispose(sceneSetup.error);
      return { ok: false, stage: "runtime", error: msg, execMs: Date.now() - evalStarted };
    }
    safeDispose(sceneSetup.value);

    // 2. Bind bounded deterministic solver bridge (immediately removed from globalThis by prelude)
    const hostSolveHandle = context.newFunction("__hostSolve", (kindHandle, payloadHandle) => {
      if (++solverCalls > maxSolverCalls) {
        throw new Error(`Solver call budget exceeded (max ${maxSolverCalls}).`);
      }
      const kind = context.getString(kindHandle);
      const rawJson = context.getString(payloadHandle);
      if (Buffer.byteLength(rawJson, "utf8") > MAX_SOLVER_PAYLOAD_BYTES) {
        throw new Error(`Solver payload exceeds ${MAX_SOLVER_PAYLOAD_BYTES} bytes.`);
      }
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      let output: unknown;
      if (kind === "beam") {
        const normalized = parsed && typeof parsed === "object" && "beam" in parsed ? parsed : { beam: parsed };
        const solved = analyzeStudioBeam(beamAnalysisInput.parse(normalized));
        output = { ...solved, ...solved.result };
      } else if (kind === "cele") {
        const normalized = parsed && typeof parsed === "object" && "input" in parsed ? parsed.input : parsed;
        output = solveCele(celeInputSchema.parse(normalized));
      } else if (kind === "measure") {
        output = measureScene(currentScene, parsed);
      } else {
        throw new Error(`Unknown solver kind: ${kind}`);
      }
      return context.newString(JSON.stringify(output));
    });
    try {
      context.setProp(context.global, "__hostSolve", hostSolveHandle);
    } finally {
      safeDispose(hostSolveHandle);
    }

    // 3. Evaluate encapsulated prelude separately; keep collector handle strictly on host side
    const preludeRes = context.evalCode(buildGuestPrelude(maxCommands, options.seed ?? 1337), "axiom-prelude.js");
    if (preludeRes.error) {
      runtime.removeInterruptHandler();
      runtime.setMemoryLimit(-1);
      const msg = extractErrorMessage(context, preludeRes.error);
      safeDispose(preludeRes.error);
      return { ok: false, stage: "runtime", error: msg, execMs: Date.now() - evalStarted };
    }
    collectorHandle = preludeRes.value;

    // 4. Execute user script in its own separate evalCode call (cannot access prelude closure vars)
    const evalRes = context.evalCode(code, "axiom-spatial-program.js");
    if (evalRes.error) {
      runtime.removeInterruptHandler();
      runtime.setMemoryLimit(-1);
      const msg = extractErrorMessage(context, evalRes.error);
      safeDispose(evalRes.error);
      const lower = msg.toLowerCase();
      const stage = timedOut || lower.includes("interrupted")
        ? "timeout"
        : lower.includes("out of memory") || lower.includes("memory") || lower.includes("stack overflow")
          ? "memory"
          : lower.includes("budget exceeded")
            ? "budget"
            : "runtime";
      return { ok: false, stage, error: msg.slice(0, 480), execMs: Date.now() - evalStarted };
    }
    safeDispose(evalRes.value);

    // 5. Extract serialized output using pristine captured JSON.stringify inside collector closure
    runtime.removeInterruptHandler();
    runtime.setMemoryLimit(-1);
    const collected = context.callFunction(collectorHandle, context.undefined);
    if (collected.error) {
      const msg = extractErrorMessage(context, collected.error);
      safeDispose(collected.error);
      return { ok: false, stage: "output", error: msg.slice(0, 480), execMs: Date.now() - evalStarted };
    }
    let rawOut: string;
    try {
      rawOut = context.getString(collected.value);
    } finally {
      safeDispose(collected.value);
    }

    if (Buffer.byteLength(rawOut, "utf8") > MAX_OUTPUT_BYTES) {
      return { ok: false, stage: "budget", error: `Spatial script output exceeds ${MAX_OUTPUT_BYTES} byte limit.`, execMs: Date.now() - evalStarted };
    }

    let parsedOut: { commands?: unknown[]; text?: string; computed?: Record<string, unknown> };
    try {
      parsedOut = JSON.parse(rawOut) as { commands?: unknown[]; text?: string; computed?: Record<string, unknown> };
    } catch {
      return { ok: false, stage: "output", error: "Spatial script did not produce valid JSON output.", execMs: Date.now() - evalStarted };
    }

    let safeComputed: Record<string, unknown> = {};
    if (parsedOut.computed && typeof parsedOut.computed === "object" && !Array.isArray(parsedOut.computed)) {
      const serializedComputed = JSON.stringify(parsedOut.computed);
      if (Buffer.byteLength(serializedComputed, "utf8") <= MAX_COMPUTED_BYTES) {
        safeComputed = parsedOut.computed;
      } else {
        safeComputed = { truncated: true, reason: `computed exceeded ${MAX_COMPUTED_BYTES} bytes` };
      }
    }

    const rawCommands = Array.isArray(parsedOut.commands) ? parsedOut.commands : [];
    const expanded = expandCommands({
      ...(parsedOut.text?.trim() ? { text: parsedOut.text.trim() } : {}),
      commands: rawCommands,
    }) as { commands: unknown[]; text?: string };

    return {
      ok: true,
      commands: expanded.commands,
      ...(expanded.text ? { text: expanded.text } : {}),
      computed: safeComputed,
      commandCount: expanded.commands.length,
      execMs: Date.now() - evalStarted,
      solverCalls,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      stage: timedOut ? "timeout" : "runtime",
      error: msg.slice(0, 480),
      execMs: Date.now() - evalStarted,
    };
  } finally {
    safeDispose(collectorHandle);
    try { runtime.removeInterruptHandler(); } catch { /* ignore */ }
    try { runtime.setMemoryLimit(-1); } catch { /* ignore */ }
    try { context.dispose(); } catch { /* ignore */ }
    try { runtime.dispose(); } catch { /* ignore */ }
  }
}

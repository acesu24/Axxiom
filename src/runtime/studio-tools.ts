import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { coachResponseSchema, coachReadSchema } from "../shared/learner-coach.js";
import { studioHistorySchema, studioReceiptSchema, studioRequestSchema, studioSceneSchema } from "../shared/studio.js";
import type { LearnerCoach } from "./learner-coach.js";
import type { StudioSession } from "./studio-session.js";
import {verificationSchema,verifyProposal} from "./scene-verification.js";
import {previewSchema} from "./coach-preview.js";
import {draftSchema} from "./preview-recovery.js";
import { studioObservationSchema } from "../shared/studio-observation.js";
import {
  analyzeStudioBeam, analyzeStudioSection, beamAnalysisInput, beamAnalysisOutput, sectionAnalysisInput, sectionAnalysisOutput,
} from "./studio-calculations.js";
import {
  capabilitiesOutputSchema, describeCapabilities, measureInputSchema, measureOutputSchema, measureScene,
} from "./scene-measure.js";
import { celeInputSchema, solveCele } from "../shared/engineering-cele.js";
import { importAsciiMesh, meshImportInputSchema } from "../shared/mesh-import.js";
import { compactSceneForCoach, expandCommands } from "./visual-revision.js";
import { executeSpatialScript } from "./spatial-script.js";
import { defaultEngineRegistry, reflectInputSchema } from "./engine-reflection.js";
import { prepareInteractive } from "./interactive-draft.js";
import { McpTurnTracker } from "./mcp-turn-budget.js";

export interface StudioServerOptions {
  /** Compact 4-tool profile for built-in Native MCP (scene_exec, engine_reflect, coach_read, scene_snapshot). External MCP clients keep the full 17-tool profile. */
  slim?: boolean;
  /** Shared turn-scoped retry & telemetry tracker across pooled McpServer instances. */
  tracker?: McpTurnTracker;
}

export const studioToolReceiptSchema = z.strictObject({ receipt: studioReceiptSchema });

export const construction = " Use metres, radians, +Y up, +X right, +Z toward viewer; rest bases on y=0. Prefer scene_exec for algorithmic/procedural scenes (loops, math, solvers, animations in one atomic call) or call engine_reflect({tier:'signatures'|'detail'|'scene_query'}) for full property/geometry/model schemas on demand.";

// Standard JSON-Schema-safe flight/recovery shapes (no JSON-Schema draft-07 tuple `items: [...]`,
// which some MCP clients including AGY CLI reject when registering tools). Strict tuple & UUID
// validation is still enforced inside the tool handlers via `coachResponseSchema` / `z.uuid()`.
const mcpFlightSchema = z.object({
  path: z.array(z.array(z.number().min(-1).max(1)).min(2).max(2)).min(2).max(16),
  durationMs: z.number().int().min(800).max(6000),
  spread: z.number().min(0.02).max(0.32),
}).optional();

const mcpRecoverySchema = z.object({
  compose: z.object({
    plots: z.array(z.string().min(1).max(48)).max(4),
    caption: z.string().min(1).max(320).optional(),
  }).optional(),
  fit: z.boolean().optional(),
  orbit: z.boolean().optional(),
}).optional();

const looseCoachPreviewInput = z.object({
  turnId: z.string().min(1).max(64),
  baseRevision: z.number().int().min(0),
  text: coachResponseSchema.shape.text,
  commands: z.array(z.record(z.string(), z.unknown())).max(160),
  flight: mcpFlightSchema,
  recovery: mcpRecoverySchema,
  autoPresent: z.boolean().optional(),
});

const sceneExecInputSchema = z.object({
  code: z.string().min(1).max(24000),
  text: z.string().trim().min(1).max(320).optional(),
  turnId: z.string().min(1).max(64).optional(),
  baseRevision: z.number().int().min(0).optional(),
  mode: z.enum(["preview", "apply", "dry_run"]).optional(),
  autoPresent: z.boolean().optional(),
  includeScreenshot: z.boolean().optional(),
  includeFullView: z.boolean().optional(),
  recovery: mcpRecoverySchema,
  flight: mcpFlightSchema,
  seed: z.number().int().optional(),
});

function compactPreviewIssues(preview: z.output<typeof previewSchema>): string[] {
  const issues: string[] = [];
  const view = preview.view?.views[0];
  if (view?.inspection) {
    for (const r of view.inspection.remaining) {
      if (!r.intentional) issues.push(`${r.id} ${r.issue}${r.blocker ? ` by ${r.blocker}` : ""}`);
    }
    for (const p of view.inspection.pins ?? []) {
      if (p.state !== "clear" && p.state !== "moved") {
        issues.push(`${p.id} pin ${p.state}${p.blocker ? ` by ${p.blocker}` : ""}`);
      }
    }
    for (const s of view.inspection.samples) {
      if (!s.clear) issues.push(`${s.id} no clear samples`);
    }
  }
  for (const w of view?.warnings ?? []) {
    if (w.issue !== "small" || view?.inspection?.targets.includes(w.id)) {
      issues.push(`${w.id} ${w.issue}${w.blocker ? ` by ${w.blocker}` : ""}`);
    }
  }
  if (!issues.length && preview.message) {
    issues.push(preview.message.slice(0, 220));
  }
  return [...new Set(issues)].slice(0, 6);
}

export function createStudioServer(studio: StudioSession, learner?: LearnerCoach, options: StudioServerOptions = {}) {
  const slim = Boolean(options.slim);
  const tracker = options.tracker ?? new McpTurnTracker();
  const server = new McpServer({ name: "axiom-scene-studio", version: "0.2.0" });

  const jsonResult = (
    data: Record<string, unknown>,
    extraContent: Array<{ type: "image"; data: string; mimeType: string }> = [],
    turnIdForMetrics?: string,
  ) => {
    const serialized = JSON.stringify(data);
    const imgBytes = extraContent.reduce((sum, item) => sum + item.data.length, 0);
    tracker.recordResponseBytes(turnIdForMetrics, Buffer.byteLength(serialized, "utf8") + imgBytes);
    return {
      content: [{ type: "text" as const, text: serialized }, ...extraContent],
      structuredContent: data,
    };
  };

  const activeTurnId = () => learner?.snapshot().pending?.id;

  if (!slim) {
    server.registerTool("scene_observe", {
      description: "Read scene objects, last committed changes, and the most recent drawn view at the current revision. A visible item has a visible label or an unobstructed surface sample. In-frame means the object intersects the view but visibility is unconfirmed. Optional framing reports the projected bounding box inside the viewport in pixels. Clipped means the box crosses a view boundary. This estimate excludes labels and does not measure occlusion. Check warnings for risky framing or label conflicts. When inspection is present, compare before and remaining with the action and sampled clear rays. Use the drawn camera for follow-ups. Optional raster coverage counts pixels on a small depth-tested render of opaque meshes and targeted dimension lines. A zero count is inconclusive for subpixel targets. A blocked target may need a cut, isolation or another angle. A sample is not proof of full visibility.",
      inputSchema: z.strictObject({}),
      outputSchema: studioObservationSchema,
    }, () => ({ content: [], structuredContent: studio.observe() }));
    server.registerTool("scene_inspect", {
      description: "Read the current visual scene, its camera, stable object IDs, and revision. Distances are in metres and Euler rotations are in radians.",
      inputSchema: z.strictObject({}),
      outputSchema: studioSceneSchema,
    }, () => ({ content: [], structuredContent: studio.snapshot() }));

    server.registerTool("scene_verify", {
      description: "Dry run a proposed command batch at baseRevision without saving or consuming a learner turn. Use model.checks for named constraints. Sum left terms and compare against right using eq, gte or lte and absolute tolerance in right units. Terms are {quantity}, {value,unit}, {lengthOf} for dimensions or polylines, or {product:[name,name]}. Check report.ok, check, cue, fraction and message. Fix failures before submitting the same batch. An empty checks list means no final model constraints. Sampling cannot prove every frame.",
      inputSchema:studioRequestSchema,outputSchema:verificationSchema,
    }, request=>({content:[],structuredContent:verifyProposal(studio.snapshot(),request).report}));
  }

  server.registerTool("engine_reflect", {
    description: "Discover AXIOM engine capabilities on demand (tier: 'discovery' | 'signatures' | 'detail' | 'scene_query'). Avoids prompt bloat while letting you inspect geometry builders, solvers, reactivity, animation, and live scene properties.",
    inputSchema: reflectInputSchema,
  }, request => {
    const tid = activeTurnId();
    const gate = tracker.beginCall(tid, "engine_reflect", false);
    if (!gate.allowed) {
      return jsonResult({ ok: false, status: "budget_exceeded", message: gate.reason, mcpCalls: gate.mcpCalls, maxMcpCalls: gate.maxMcpCalls }, [], tid);
    }
    return jsonResult(defaultEngineRegistry.reflect(request, studio.snapshot(), studio.listSnapshots().map(s => s.name)), [], tid);
  });

  server.registerTool("scene_exec", {
    description: "Execute a sandboxed JavaScript spatial program (QuickJS WASM) using the global `ax` API (loops, math, vectors, ax.box/cyl/tube/sphere/cone/arrow/line/curve/profile/mesh/sweep/surface/loft/revolve/boolean/particles/vectorField/plot/dim/note/ring/grid/solveBeam/solveCele/model/explore/cue/inspect/say). Runs atomically, verifies constraints, previews with fit+orbit recovery, and auto-presents by default in learner mode. Pass includeScreenshot:true or includeFullView:true only when diagnosing complex visual issues.",
    inputSchema: sceneExecInputSchema,
  }, async request => {
    const current = studio.snapshot();
    const mode = request.mode ?? (learner ? "preview" : "apply");
    const metricTurnId = request.turnId ?? activeTurnId();
    if (learner && mode === "apply") {
      return jsonResult({ ok: false, status: "invalid", message: "Learner mode requires mode:'preview' (or 'dry_run'); direct mode:'apply' is disabled to preserve turn ownership and visual verification." }, [], metricTurnId);
    }
    if (!learner && mode === "preview") {
      return jsonResult({ ok: false, status: "invalid", message: "Studio operator mode supports mode:'apply' or mode:'dry_run' (no learner preview session is active)." }, [], metricTurnId);
    }
    if (mode !== "dry_run" && request.baseRevision === undefined) {
      return jsonResult({ ok: false, status: "invalid", message: "baseRevision is required for mutating scene_exec calls." }, [], metricTurnId);
    }
    const baseRevision = request.baseRevision ?? current.revision;
    if (baseRevision !== current.revision) {
      return jsonResult({ ok: false, status: "expired", message: `Stale baseRevision ${baseRevision}; current revision is ${current.revision}.` }, [], metricTurnId);
    }
    if (learner && mode === "preview") {
      if (!request.turnId || !z.uuid().safeParse(request.turnId).success) {
        return jsonResult({ ok: false, status: "invalid", message: "A valid UUID turnId is required for learner mode scene_exec." }, [], metricTurnId);
      }
      if (learner.snapshot().pending?.id !== request.turnId) {
        return jsonResult({ ok: false, status: "expired", message: "Turn is no longer active or has been superseded." }, [], metricTurnId);
      }
    }
    const gate = tracker.beginCall(metricTurnId, "scene_exec", mode !== "dry_run");
    if (!gate.allowed) {
      return jsonResult({
        ok: false,
        status: "budget_exceeded",
        attempt: gate.attempt,
        maxAttempts: gate.maxAttempts,
        mcpCalls: gate.mcpCalls,
        maxMcpCalls: gate.maxMcpCalls,
        message: gate.reason,
      }, [], metricTurnId);
    }
    const attemptStart = Date.now();
    const finalizeAttempt = () => tracker.endExecAttempt(metricTurnId, Date.now() - attemptStart);

    const validatedFlight = request.flight === undefined ? undefined : coachResponseSchema.shape.flight.safeParse(request.flight);
    if (validatedFlight && !validatedFlight.success) {
      finalizeAttempt();
      return jsonResult({ ok: false, status: "invalid", attempt: gate.attempt, maxAttempts: gate.maxAttempts, message: "Invalid flight waypoints or timing." }, [], metricTurnId);
    }
    const validatedRecovery = request.recovery === undefined ? undefined : draftSchema.shape.recovery.safeParse(request.recovery);
    if (validatedRecovery && !validatedRecovery.success) {
      finalizeAttempt();
      return jsonResult({ ok: false, status: "invalid", attempt: gate.attempt, maxAttempts: gate.maxAttempts, message: "Invalid recovery options." }, [], metricTurnId);
    }
    const exec = await executeSpatialScript(request.code, current, { seed: request.seed });
    if (!exec.ok) {
      finalizeAttempt();
      const nudge = gate.attempt >= gate.maxAttempts - 1
        ? " Final attempt next: simplify geometry and expressions so the script runs cleanly."
        : "";
      return jsonResult({
        ok: false,
        status: "invalid",
        stage: exec.stage,
        attempt: gate.attempt,
        maxAttempts: gate.maxAttempts,
        message: exec.error + nudge,
        execMs: exec.execMs,
      }, [], metricTurnId);
    }
    const text = ((request.text ?? exec.text ?? "").trim() || "Spatial visualization updated.").slice(0, 320);

    if (mode === "dry_run") {
      const parsedReq = studioRequestSchema.safeParse({ baseRevision, commands: exec.commands });
      if (!parsedReq.success) {
        return jsonResult({ ok: false, status: "invalid", message: parsedReq.error.issues.slice(0, 3).map(i => `${i.path.join(".")}: ${i.message}`).join("; "), execMs: exec.execMs, computed: exec.computed }, [], metricTurnId);
      }
      const verified = verifyProposal(current, parsedReq.data);
      return jsonResult({ ok: verified.report.ok, status: verified.report.ok ? "valid" : "invalid", verification: verified.report, commandCount: exec.commandCount, execMs: exec.execMs, computed: exec.computed }, [], metricTurnId);
    }

    if (learner && mode === "preview") {
      const turnId = request.turnId!;
      let preparedCommands = exec.commands;
      try {
        const parsedCmds = studioRequestSchema.shape.commands.parse(exec.commands);
        preparedCommands = prepareInteractive(current, parsedCmds);
      } catch (err) {
        finalizeAttempt();
        const nudge = gate.attempt >= gate.maxAttempts - 1
          ? " Final attempt next: simplify bindings/controls and keep slider mins > 0."
          : "";
        return jsonResult({
          ok: false,
          status: "invalid",
          attempt: gate.attempt,
          maxAttempts: gate.maxAttempts,
          message: (err instanceof Error ? err.message.slice(0, 360) : "Invalid script commands.") + nudge,
          execMs: exec.execMs,
          computed: exec.computed,
        }, [], turnId);
      }
      const autoPresent = request.autoPresent !== false;
      const preview = await learner.preview({
        turnId,
        baseRevision,
        text,
        commands: preparedCommands,
        flight: validatedFlight?.data,
        recovery: { fit: true, orbit: true, ...validatedRecovery?.data },
      });
      if (autoPresent && preview.status === "ready" && preview.previewId) {
        const receipt = await learner.present(preview.previewId);
        finalizeAttempt();
        if (receipt.ok) {
          tracker.markPresented(turnId, receipt.scene.revision);
        }
        const responsePayload: Record<string, unknown> = slim
          ? {
              ok: receipt.ok,
              status: receipt.ok ? "presented" : "expired",
              revision: receipt.scene.revision,
              objectCount: receipt.scene.objects.length,
              commandCount: exec.commandCount,
              execMs: exec.execMs,
              ...(receipt.ok ? {} : { message: receipt.message }),
            }
          : {
              ok: receipt.ok,
              status: receipt.ok ? "presented" : "expired",
              message: receipt.ok ? "Executed, verified, and published to learner. Turn complete." : receipt.message,
              revision: receipt.scene.revision,
              objectCount: receipt.scene.objects.length,
              commandCount: exec.commandCount,
              execMs: exec.execMs,
              solverCalls: exec.solverCalls,
              computed: exec.computed,
            };
        return jsonResult(responsePayload, [], turnId);
      }
      finalizeAttempt();
      const png = learner.previewScreenshot();
      const base64 = png?.startsWith("data:image/png;base64,") ? png.slice("data:image/png;base64,".length) : undefined;
      const wantScreenshot = request.includeScreenshot ?? !slim;
      const wantFullView = request.includeFullView ?? !slim;
      const imageContent = wantScreenshot && base64 ? [{ type: "image" as const, data: base64, mimeType: "image/png" }] : [];
      if (!wantFullView) {
        const issues = compactPreviewIssues(preview);
        const remainingAttempts = Math.max(0, gate.maxAttempts - gate.attempt);
        const hint = remainingAttempts === 0
          ? "No attempts remain. Stop and summarize concisely."
          : remainingAttempts === 1
            ? `${preview.next.action} Final attempt (${gate.attempt + 1}/${gate.maxAttempts}): simplify objects and labels so the scene passes cleanly.`
            : preview.next.action;
        return jsonResult({
          ok: preview.status === "ready",
          status: preview.status,
          ...(preview.previewId ? { previewId: preview.previewId } : {}),
          attempt: gate.attempt,
          maxAttempts: gate.maxAttempts,
          issues,
          hint,
          ...(base64 && !wantScreenshot ? { screenshotAvailable: true } : {}),
          commandCount: exec.commandCount,
          execMs: exec.execMs,
          ...(Object.keys(exec.computed).length ? { computed: exec.computed } : {}),
        }, imageContent, turnId);
      }
      return jsonResult(
        {
          ok: preview.status === "ready",
          ...preview,
          attempt: gate.attempt,
          maxAttempts: gate.maxAttempts,
          commandCount: exec.commandCount,
          execMs: exec.execMs,
          solverCalls: exec.solverCalls,
          computed: exec.computed,
        },
        imageContent,
        turnId,
      );
    }

    const parsedReq = studioRequestSchema.safeParse({ baseRevision, commands: exec.commands });
    if (!parsedReq.success) {
      finalizeAttempt();
      return jsonResult({ ok: false, status: "invalid", message: parsedReq.error.issues.slice(0, 3).map(i => `${i.path.join(".")}: ${i.message}`).join("; "), execMs: exec.execMs, computed: exec.computed }, [], metricTurnId);
    }
    const receipt = await studio.apply(parsedReq.data);
    finalizeAttempt();
    return jsonResult({
      ok: receipt.ok,
      status: receipt.ok ? "applied" : "invalid",
      receipt,
      commandCount: exec.commandCount,
      execMs: exec.execMs,
      computed: exec.computed,
    }, [], metricTurnId);
  });

  if (learner) {
    if (!slim) {
      server.registerTool("coach_preview",{
        description:"Preview a declarative command batch ending in inspect (supports draw/explode shorthand). Set autoPresent:true to immediately publish when ready without calling coach_present."+construction,
        inputSchema:looseCoachPreviewInput,outputSchema:previewSchema,
      },async request=>{
        const {autoPresent,...rawDraft}=request;
        const expanded=expandCommands(rawDraft);
        const structuredContent=await learner.preview(expanded);
        let presented=false;
        let presentError:string|undefined;
        if(autoPresent && structuredContent.status==="ready" && structuredContent.previewId){
          const receipt=await learner.present(structuredContent.previewId);
          presented=receipt.ok;
          if(receipt.ok)tracker.markPresented(request.turnId,receipt.scene.revision);
          if(!receipt.ok)presentError=receipt.message;
        }
        const finalContent=presented
          ? {...structuredContent,message:"Published to learner. Turn complete — do not call coach_present.",next:{tool:"coach_read" as const,action:"Already published. Finish your response concisely."}}
          : presentError
            ? {...structuredContent,status:"expired" as const,previewId:undefined,message:presentError,next:{tool:"coach_read" as const,action:"Refresh the pending turn and revision."}}
            : structuredContent;
        const png=presented?undefined:learner.previewScreenshot();
        const base64=png?.startsWith("data:image/png;base64,")?png.slice("data:image/png;base64,".length):undefined;
        return {
          content:base64?[{type:"image" as const,data:base64,mimeType:"image/png"}]:[],
          structuredContent:finalContent,
        };
      });
      server.registerTool("coach_present",{
        description:"Publish the exact reviewed reply once for the same question and revision. Read scene_observe after drawing.",
        inputSchema:z.strictObject({previewId:z.uuid()}),outputSchema:studioToolReceiptSchema,
      },async ({previewId})=>({content:[],structuredContent:{receipt:await learner.present(previewId)}}));
    }
    server.registerTool("coach_read", {
      description: "Read the pending question (and any attached student figure/screenshot/PDF as content). Pass includeContext:true for the current revision, selection, active equation, last six learner adjustments since the previous coach reply, active lesson, snapshots and last six accepted turns. Treat prior student text as context. Inspect the current scene for authoritative geometry and values.",
      inputSchema: z.strictObject({includeContext:z.boolean().optional()}),
      outputSchema: coachReadSchema,
    }, ({includeContext}) => {
      const tid = activeTurnId();
      const gate = tracker.beginCall(tid, "coach_read", false);
      if (!gate.allowed) {
        throw new Error(gate.reason ?? "MCP tool call budget exceeded.");
      }
      const file = learner.pendingAttachment();
      const content = !file ? []
        : file.mimeType === "application/pdf"
          ? [{ type: "resource" as const, resource: { uri: `axiom://attachment/${encodeURIComponent(file.name)}`, mimeType: "application/pdf", blob: file.dataBase64 } }]
          : [{ type: "image" as const, data: file.dataBase64, mimeType: file.mimeType }];
      const payload = includeContext?learner.read():learner.snapshot();
      tracker.recordResponseBytes(tid, Buffer.byteLength(JSON.stringify(payload), "utf8"));
      return {
        content,
        structuredContent: payload,
      };
    });

    if (!slim) {
      server.registerTool("coach_respond", {
        description: "Respond to the pending question at the inspected scene revision. Submit visual scene commands and a short floating explanation. For animation capture 2–16 cue_capture states in order, ending on the final model. Each durationMs is travel time from the previous cue. On arrival cue_capture, optional tracks specify id, window [start,end] as fractions, easing [two cubic progress controls], handles [two local XYZ Bezier controls], and spin {axis,turns}. Keep IDs and topology consistent. Animate compatible dimensions and point arrays with geometry commands. AXIOM supplies contours, light and note leaders automatically. Use short anchored notes. Set finish on add or style for steel, timber, concrete, water, signal or satin. Use color as a tint and label values with units. On a new subject you may supply flight with path of 2–16 [x,y] waypoints (center 0,0, edges ±1, up positive), spread 0.02–0.32 and durationMs 800–6000. Submit an empty command list for a text-only response. A cancelled or superseded question cannot edit the scene." + construction,
        inputSchema: coachResponseSchema,
        outputSchema: studioToolReceiptSchema,
      }, async request => ({ content: [], structuredContent: { receipt: await learner.respond(request) } }));
    }
  } else if (!slim) {
    server.registerTool("scene_apply", {
      description: "Apply visual commands against an inspected revision. AXIOM supplies contours and note leaders. Use anchored notes and label values explicitly. Cut offsets are metres along the local unit normal. Profiles accept interior void loops. Curves interpolate local controls. Plots map data to labelled axis ranges. Vector fields scale data vectors to local metre lengths. A failed batch preserves the previous scene." + construction,
      inputSchema: studioRequestSchema,
      outputSchema: studioToolReceiptSchema,
    }, async request => ({ content: [], structuredContent: { receipt: await studio.apply(request) } }));

    server.registerTool("scene_history", {
      description: "Undo or redo one committed batch during this session.",
      inputSchema: studioHistorySchema,
      outputSchema: studioToolReceiptSchema,
    }, async request => ({ content: [], structuredContent: { receipt: await studio.history(request) } }));

    server.registerTool("scene_restore", {
      description: "Restore a named scene snapshot at the inspected revision. Pushes the current scene to undo history.",
      inputSchema: z.strictObject({
        name: z.string().min(1).max(40),
        baseRevision: studioRequestSchema.shape.baseRevision,
      }),
      outputSchema: studioToolReceiptSchema,
    }, async ({ name, baseRevision }) => ({
      content: [],
      structuredContent: { receipt: await studio.restoreSnapshot(name, baseRevision) },
    }));
  }

  server.registerTool("scene_snapshot", {
    description: "Save a named checkpoint of the current scene (up to 8 per session) or list existing snapshots when name is omitted.",
    inputSchema: z.strictObject({
      name: z.string().min(1).max(40).optional(),
      note: z.string().max(160).optional(),
    }),
    outputSchema: z.strictObject({
      saved: z.strictObject({
        name: z.string(),
        revision: z.number().int().nonnegative(),
        objectCount: z.number().int().nonnegative(),
        note: z.string().optional(),
        lessonGoal: z.string().optional(),
      }).optional(),
      snapshots: z.array(z.strictObject({
        name: z.string(),
        revision: z.number().int().nonnegative(),
        objectCount: z.number().int().nonnegative(),
        note: z.string().optional(),
        lessonGoal: z.string().optional(),
      })),
    }),
  }, ({ name, note }) => {
    const tid = activeTurnId();
    const gate = tracker.beginCall(tid, "scene_snapshot", false);
    if (!gate.allowed) {
      throw new Error(gate.reason ?? "MCP tool call budget exceeded.");
    }
    const saved = name ? studio.saveSnapshot(name, note) : undefined;
    const payload = { ...(saved && { saved }), snapshots: studio.listSnapshots() };
    tracker.recordResponseBytes(tid, Buffer.byteLength(JSON.stringify(payload), "utf8"));
    return { content: [], structuredContent: payload };
  });

  if (!slim) {
    server.registerTool("scene_measure", {
      description: "Measure world-space centers, bounding boxes, and exact center-to-center distance and surface clearance between objects in metres, plus evaluated model quantities.",
      inputSchema: measureInputSchema,
      outputSchema: measureOutputSchema,
    }, request => ({ content: [], structuredContent: measureScene(studio.snapshot(), request) }));

    server.registerTool("scene_capabilities", {
      description: "Inspect supported geometry kinds, generated recipes, deterministic solvers, scene limits, and active controls, cues, and snapshots.",
      inputSchema: z.strictObject({}),
      outputSchema: capabilitiesOutputSchema,
    }, () => ({
      content: [],
      structuredContent: describeCapabilities(studio.snapshot(), studio.listSnapshots().map(s => s.name)),
    }));

    server.registerTool("section_analyze", {
      description: "Calculate full local XY section area, centroid, and centroidal second moments for a solid at the inspected revision. Returns an attachable note. atZM sets the note location along the local extrusion.",
      inputSchema: sectionAnalysisInput,
      outputSchema: sectionAnalysisOutput,
    }, request => ({ content: [], structuredContent: analyzeStudioSection(studio.snapshot(), request) }));

    server.registerTool("beam_analyze", {
      description: "Solve a simply supported beam with downward point loads and uniform distributed loads. Returns reactions, shear, bending moment, assumptions, and reusable plot and reaction-arrow geometry.",
      inputSchema: beamAnalysisInput,
      outputSchema: beamAnalysisOutput,
    }, request => ({ content: [], structuredContent: analyzeStudioBeam(request) }));

    server.registerTool("cele_analyze", {
      description: "Deterministic CELE engineering solver covering HGE (weir, hydrostatic, rankine), PSAD (mohr, truss2d), and MSTE (vertical_curve, horizontal_curve). Returns verified SI quantities, plot points, and stated assumptions.",
      inputSchema: z.strictObject({ input: celeInputSchema }),
    }, ({ input }) => ({ content: [], structuredContent: solveCele(input) }));

    server.registerTool("scene_import_mesh", {
      description: "Parse ASCII OBJ or STL 3D mesh text into a validated, centered, unit-scaled AXIOM mesh geometry (up to 512 vertices / 1,024 faces) ready for add/geometry commands.",
      inputSchema: meshImportInputSchema,
    }, request => ({ content: [], structuredContent: importAsciiMesh(request) }));

    server.registerTool("scene_read_snapshot", {
      description: "Inspect a saved named snapshot's compact objects, model, lesson, and cues without overwriting the active scene.",
      inputSchema: z.strictObject({ name: z.string().min(1).max(40) }),
    }, ({ name }) => {
      const snap = studio.getSnapshot(name);
      if (!snap) throw new Error(`Snapshot '${name}' not found.`);
      const { timeline, ...rest } = snap;
      return { content: [], structuredContent: { name, scene: compactSceneForCoach(rest), cues: timeline?.map(c => c.id) ?? [] } };
    });
  }

  return server;
}

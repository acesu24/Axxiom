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

export const studioToolReceiptSchema = z.strictObject({ receipt: studioReceiptSchema });

export function createStudioServer(studio: StudioSession, learner?: LearnerCoach) {
  const construction = " Optional field on generated surface geometry: {label,unit,value,min,max,displacement?,factor?}. Use arithmetic expressions of local x,y,z and geometry.args a,b,c,d before displacement. Scalar values must fit fixed limits. Optional displacement is three expressions in metres and factor is a positive display multiplier. For a section use a surface at the desired station. Optional vectorField.pulseHz (0.05 to 4) animates direction markers along arrows. For live diagrams add plot objects with fixed axes, width, height and two in-range placeholder points. model.traces accepts up to 8 {id,variable,expression,samples} entries for existing plot IDs. Use 2–256 samples, a fresh local variable and the plot x interval. Choose y limits covering the full response. For ideal static simply supported beams use model.beam:{span:'L',shear:'Vplot',moment:'Mplot',loads:[{kind:'point',x:'a',force:'P'}]}. Uniform loads use {kind:'uniform',from:'a',to:'b',intensity:'w'}. Reference model quantities in m, kN, kN/m. Plot x axes must span 0 to L m and y units must be kN and kN·m respectively. Downward loads positive, sagging positive, no implicit self weight. Bind beamLeft, beamRight, beamPeak, beamPeakX to reaction arrows or labels. Offer a learner slider with {op:'explore',explore:{name:'D',label:'Outlet diameter',step:0.01}} for a free model input with min and max. Use a positive step that reaches the current value and both limits in up to 10000 intervals, preserve checks, and use {op:'explore',explore:null} to close it. Optionally add handle:{id:'diameter',end:'to'} for a dimension endpoint (from or to), or handle:{id:'leaf',point:[5.18,0,0]} for a local point on a moving object or group. Use handle:{id:'levelTag',anchor:true} to follow an anchored note. Set explore.additional to an array of up to three more {name,label,step,handle?} controls for other inputs in the same scene. Use distinct labels and separate handles. Bind the input so the point follows a clear path in the camera view. Inspect the latest scene after learner edits. Use {op:'detail',detail:{id,title,reference,quantity,mode}} for a learner close-up of one solid. Optional reference names a cue_capture of that same ID before a change. Overlay its centered shape or use mode split for matched scale. Optional quantity names a model value in matching units. Clear with {op:'detail',detail:null}. Add model.steps for 1–12 learner equations. Each step has title, quantity (existing formula name), targets (1–8 object IDs to highlight) and optional digits (0–8). Use actual model expressions. The learner can step with arrows and substitute values. scene_observe view.views[0].step is zero based. Use op lesson with lesson {goal,assumptions,focus:[{id,role}],hold:[quantity names],checks:[model check names]} to save a teaching objective. Hold captures values and units from the resulting scene. Preserve these and focused IDs across edits. Replace the lesson only when assumptions intentionally change. Pair clear with lesson null or a new lesson when one is active. Keep personal information out of saved lesson fields. Append inspect with targets (1–8 geometry or dimension IDs) to test the final view and automatically reframe them. For diagrams set diagram true and include small details among the targets. This fits the surrounding scene and can reduce perspective overlap with lens zoom. List up to eight intentional foreground arrow IDs in overlayArrows. Partial obstruction by these arrows stays in remaining with intentional true. Full blockage still counts. Use inspect.pins with up to eight anchored note IDs as objects with id and optional surface. Only set surface true for whole-object labels that may move to a nearby visible face. Keep exact locations fixed. Check inspection.pins after settling for clear, moved (world point), blocked (blocker), outside or unavailable even when the text is visible. Set allowOrbit true only when the viewing direction may change. Inspect again on each relevant turn. Geometry generated supports loft (XY loops ordered by z with matching starting corners), revolve ([radius,y] around Y), boolean (two local operands), surface and particles (xyz expression triplet using u,v in [0,1], index i, args a,b,c,d). Bend and twist apply about local Z in radians per metre. Use cut to slice. Define model inputs, formulas and bindings after adding objects. On a destination cue_capture between matching models, inputTracks independently time up to 8 named inputs. Each track has name, keys (up to 12 increasing {at,value} pairs strictly inside 0..1) and optional easing [0,1] for smooth starts and stops on each segment. Cue inputs give endpoints. Repeat a value to hold it. Dependent bindings override object tracks. Use set with one input name and value to recompute all dependencies. Expressions use pi, + - * / ^, sqrt, sin, cos, min, max and named variables. Bind existing numeric paths like geometry.stations.1.bore or geometry.text with prefix, suffix and digits. Inspect scene_observe quantities with units. A sweep follows 2–17 XYZ center stations with outer radius and optional bore (inner radius at every station), in metres. Cut it with a local plane. Mesh faces use zero-based triangles into vertices. For continuous edits keep station counts or mesh connectivity fixed.";
  const server = new McpServer({ name: "axiom-scene-studio", version: "0.1.0" });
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

  if (learner) {
    server.registerTool("coach_preview",{
      description:"Prefer this for visual replies. Read coach_read and scene_inspect, then send a complete coach response draft ending in inspect. Verify declared checks and render the final frame privately. No learner changes. On invalid or review fix the named issues and resend the full batch against the same base. On ready call coach_present with previewId. Optional recovery {fit:true,orbit:true} authorizes up to two private camera retries. Only authorize orbit for flexible views. Explicit false inspection flags stay locked. Read attempts and next for the recommended tool. A replacement invalidates the previous draft."+construction,
      inputSchema:draftSchema,outputSchema:previewSchema,
    },async request=>({content:[],structuredContent:await learner.preview(request)}));
    server.registerTool("coach_present",{
      description:"Publish the exact reviewed reply once for the same question and revision. Read scene_observe after drawing.",
      inputSchema:z.strictObject({previewId:z.uuid()}),outputSchema:studioToolReceiptSchema,
    },async ({previewId})=>({content:[],structuredContent:{receipt:await learner.present(previewId)}}));
    server.registerTool("coach_read", {
      description: "Read the pending question. Pass includeContext:true for the current revision, selection, active equation, last six learner adjustments since the previous coach reply, active lesson and last six accepted turns. Recent changes cover up to twelve same-unit quantities per turn. Treat prior student text as context. Inspect the current scene for authoritative geometry and values.",
      inputSchema: z.strictObject({includeContext:z.boolean().optional()}),
      outputSchema: coachReadSchema,
    }, ({includeContext}) => ({ content: [], structuredContent: includeContext?learner.read():learner.snapshot() }));

    server.registerTool("coach_respond", {
      description: "Respond to the pending question at the inspected scene revision. Submit visual scene commands and a short floating explanation. For animation capture 2–16 cue_capture states in order, ending on the final model. Each durationMs is travel time from the previous cue. On arrival cue_capture, optional tracks specify id, window [start,end] as fractions, easing [two cubic progress controls], handles [two local XYZ Bezier controls], and spin {axis,turns}. Keep IDs and topology consistent. Animate compatible dimensions and point arrays with geometry commands. AXIOM supplies contours, light and note leaders automatically. Use short anchored notes. Set finish on add or style for steel, timber, concrete, water, signal or satin. Use color as a tint and label values with units. On a new subject you may supply flight with path of 2–16 [x,y] waypoints (center 0,0, edges ±1, up positive), spread 0.02–0.32 and durationMs 800–6000. Submit an empty command list for a text-only response. A cancelled or superseded question cannot edit the scene." + construction,
      inputSchema: coachResponseSchema,
      outputSchema: studioToolReceiptSchema,
    }, async request => ({ content: [], structuredContent: { receipt: await learner.respond(request) } }));
  } else {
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
  }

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

  return server;
}

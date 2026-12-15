import {compactSceneForCoach,parseProgramResponse,parseToolRequest,revise,revisionPrompt,visualEvidence} from "./visual-revision.js";
import {prepareInteractive} from "./interactive-draft.js";
import {localControl} from "./local-control.js";
import {buildCoachInstructions,buildWarmDeltaInstructions} from "./prompt-builder.js";
import {executeSpatialScript} from "./spatial-script.js";
import {defaultEngineRegistry} from "./engine-reflection.js";
import {PedagogyTracker} from "./pedagogy.js";
import {generateVisual,type VisualAttachment} from "./live-cli.js";
import type {McpTurnResult} from "./live-mcp-session.js";
import type {McpTurnTracker} from "./mcp-turn-budget.js";
import {analyzeStudioBeam,analyzeStudioSection,beamAnalysisInput,sectionAnalysisInput} from "./studio-calculations.js";
import {solveCele} from "../shared/engineering-cele.js";
import {describeCapabilities,measureScene} from "./scene-measure.js";
import {verifyProposal} from "./scene-verification.js";
import {studioRequestSchema} from "../shared/studio.js";
import {TurnTimer,type TurnTelemetry} from "./telemetry.js";
import type {LearnerCoach} from "./learner-coach.js";
import type {StudioSession} from "./studio-session.js";

export class LiveCoach {
  private active?:AbortController;
  private pedagogy=new PedagogyTracker();
  private unitSystem:"SI"|"Imperial"="SI";
  private history:{turnId:string;attempt:number;stage:string;detail:string;ms:number;tokens?:number}[]=[];
  private telemetryLog:TurnTelemetry[]=[];
  diagnostics(){return this.history.slice()}
  telemetry(){return this.telemetryLog.slice()}
  private recordTelemetry(entry:TurnTelemetry){
    this.telemetryLog.push(entry);
    if(this.telemetryLog.length>24)this.telemetryLog.shift();
  }
  pedagogyState(){return this.pedagogy.snapshot()}
  setPreferences(prefs:{unitSystem?:"SI"|"Imperial"}){
    if(prefs.unitSystem==="SI" || prefs.unitSystem==="Imperial")this.unitSystem=prefs.unitSystem;
  }
  private record(turnId:string,attempt:number,stage:string,detail:string,start:number,tokens?:number){
    this.history.push({turnId,attempt,stage,detail:detail.slice(0,600),ms:Date.now()-start,tokens});
    if(this.history.length>18)this.history.shift();
  }
  constructor(private learner:LearnerCoach,private studio:StudioSession,
    private generate:(prompt:string,signal:AbortSignal,attachments?:VisualAttachment[],onProgress?:(stage:string)=>void)=>ReturnType<typeof generateVisual>,
    private mcpTurn?:(prompt:string,signal:AbortSignal,onProgress?:(stage:string)=>void,turnId?:string)=>Promise<McpTurnResult>,
    private warmControls?:{hasCore():boolean;markCore():void;recycleIfBloated():void;recycleMcp?:()=>void;activeModel?:()=>string;mcpTracker?:McpTurnTracker}){
    this.pedagogy.restore(studio.pedagogyState());
  }
  stop(){this.active?.abort();this.active=undefined}

  async ask(question:unknown){
    const state=await this.learner.ask(question);
    this.stop();
    const controller=this.active=new AbortController();
    const turnId=state.pending!.id;
    void this.run(turnId,controller.signal).catch(()=>{
      if(!controller.signal.aborted)void this.learner.fail(turnId,
        "AGY could not complete the request. Check agy login, usage and the installed model, then retry.");
    });
    return state;
  }

  private async run(turnId:string,signal:AbortSignal){
    const {pending,context}=this.learner.read();
    if(pending?.id!==turnId)return;
    const started=Date.now();
    const trimmedQ=pending.question.trim();
    if(/^(?:please\s+)?(?:undo|go\s+back|previous\s+(?:view|step|state))\.?$/i.test(trimmedQ)){
      const receipt=await this.learner.undo(turnId);
      if(receipt.ok){
        this.record(turnId,1,"local-undo","Restored previous edit locally",started,0);
        return;
      }
    }
    const restoreMatch=/^(?:please\s+)?(?:restore|go\s+back\s+to|load)\s+(?:snapshot\s+)?([a-zA-Z0-9][a-zA-Z0-9_-]{0,39})\.?$/i.exec(trimmedQ);
    if(restoreMatch){
      const matchName=this.studio.listSnapshots().find(s=>s.name.toLowerCase()===restoreMatch[1].toLowerCase())?.name;
      if(matchName){
        const receipt=await this.learner.restoreSnapshot(turnId,matchName);
        if(receipt.ok){
          this.record(turnId,1,"local-restore","Restored snapshot "+matchName+" locally",started,0);
          return;
        }
      }
    }
    const local=localControl(this.studio.snapshot(),pending.question);
    if(local){
      const fail=(detail:string)=>{
        this.record(turnId,1,"local-review",detail,started,0);
        return this.learner.fail(turnId,detail.slice(0,240));
      };
      if(!local.request)return fail(local.error);
      const check=await this.learner.preview({...local.request,turnId,text:local.text,recovery:{fit:true}});
      signal.throwIfAborted();
      if(check.status!=="ready" || !check.previewId)return fail(check.message);
      const result=await this.learner.present(check.previewId);
      if(!result.ok)return fail(result.message);
      this.record(turnId,1,"local-control","Verified and presented locally",started,0);
      return;
    }
    const {timeline,...scene}=this.studio.snapshot();
    const baseRevision=scene.revision;
    const attachment=this.learner.pendingAttachment();
    const pedagogyCheck=this.pedagogy.observeQuestion(pending.question);
    this.studio.setPedagogyState(this.pedagogy.snapshot());
    if(this.mcpTurn){
      const timer=new TurnTimer(turnId,"native-mcp",this.warmControls?.activeModel?.());
      const mcpStart=Date.now();
      const trigger=[
        `New learner question (turnId="${turnId}", baseRevision=${baseRevision}): "${pending.question}"`,
        ...(attachment?[`An attached problem figure/document ("${attachment.name}", ${attachment.mimeType}) is included in coach_read.`]:[]),
        attachment
          ?"Call coach_read({includeContext:true}) on server axiom_axiom first to inspect the attachment, then call scene_exec({turnId, baseRevision, autoPresent:true, code:...})."
          :`Call scene_exec directly on server axiom_axiom with turnId="${turnId}", baseRevision=${baseRevision}, autoPresent:true, and a compact ax.* JS program (use ax.solveBeam/ax.solveCele inside the script if calculations apply). When presented, reply only "Done.".`,
        ...(pedagogyCheck.hint?[pedagogyCheck.hint]:[]),
      ].join("\n");
      let res:McpTurnResult;
      try{
        res=await this.mcpTurn(trigger,signal,(stage)=>{
          void this.learner.setStage?.(turnId,stage);
        },turnId);
      }catch(err){
        signal.throwIfAborted();
        const stats=this.warmControls?.mcpTracker?.snapshot(turnId);
        if(stats){
          timer.data.mcpCallCount=stats.mcpCalls;
          timer.data.execAttempts=stats.execAttempts;
          timer.data.retryMs=stats.retryMs;
          timer.data.toolDefinitionBytes=stats.toolDefinitionBytes;
          timer.data.toolDefinitionEstTokens=Math.ceil(stats.toolDefinitionBytes/4);
          timer.data.toolResponseBytes=stats.toolResponseBytes;
          timer.data.toolResponseEstTokens=Math.ceil(stats.toolResponseBytes/4);
        }
        const msg=err instanceof Error?err.message:"AGY MCP turn failed.";
        this.recordTelemetry(timer.finish("failed",msg));
        this.record(turnId,1,"mcp-error",msg,mcpStart);
        await this.learner.fail(turnId,msg);
        return;
      }
      signal.throwIfAborted();
      timer.data.agyInitMs=res.agyInitMs??0;
      timer.data.model=res.model??timer.data.model;
      timer.data.earlyCompleted=res.earlyCompleted;
      timer.data.recycledBeforeTurn=res.recycledBeforeTurn;
      const stats=this.warmControls?.mcpTracker?.snapshot(turnId);
      if(stats){
        timer.data.mcpCallCount=stats.mcpCalls;
        timer.data.execAttempts=stats.execAttempts;
        timer.data.retryMs=stats.retryMs;
        if(stats.toolDefinitionBytes>0){
          timer.data.toolDefinitionBytes=stats.toolDefinitionBytes;
          timer.data.toolDefinitionEstTokens=Math.ceil(stats.toolDefinitionBytes/4);
        }
        timer.data.toolResponseBytes=stats.toolResponseBytes;
        timer.data.toolResponseEstTokens=Math.ceil(stats.toolResponseBytes/4);
        if(stats.firstVerifiedPresentAt!==undefined){
          timer.markFirstVerifiedPresent(stats.firstVerifiedPresentAt);
        }
      }else{
        timer.data.mcpCallCount=res.toolCalls;
      }
      if(res.firstVerifiedPresentMs!==undefined && timer.data.firstVerifiedPresentMs===undefined){
        timer.data.firstVerifiedPresentMs=res.firstVerifiedPresentMs;
      }
      timer.addRound({
        round:1,
        kind:"mcp",
        cause:"native-mcp-turn",
        inferenceMs:res.inferenceMs??(Date.now()-mcpStart),
        ttftMs:res.ttftMs,
        inputTokens:res.inputTokens,
        outputTokens:res.outputTokens,
        reasoningTokens:res.reasoningTokens,
        cachedTokens:res.cachedTokens,
        totalTokens:res.tokens,
        remoteInferenceRounds:res.remoteInferenceRounds??1,
        warm:res.warm,
      });
      if(this.learner.snapshot().pending?.id!==turnId){
        this.recordTelemetry(timer.finish("presented"));
        this.record(turnId,1,"mcp-presented",`tools=${timer.data.mcpCallCount} exec=${timer.data.execAttempts??1} warm=${res.warm} early=${Boolean(res.earlyCompleted)}`,mcpStart,res.tokens);
        return;
      }
      this.recordTelemetry(timer.finish("failed","AGY finished without publishing a view."));
      this.record(turnId,1,"mcp-incomplete",`tools=${res.toolCalls} (${(res.toolNames??[]).join(",")}) warm=${res.warm} reply=${res.response.slice(0,180)}`,mcpStart,res.tokens);
      this.warmControls?.recycleMcp?.();
      await this.learner.fail(turnId,"AGY finished without publishing a view. Retry or rephrase the question.");
      return;
    }
    const compact=compactSceneForCoach(scene);
    const unitHint=this.unitSystem==="Imperial"
      ?"Unit preference: use US Imperial units (ft, in, kip, psi, ksi) in explanations and labels unless the student asks for SI."
      :undefined;
    const combinedHint=[pedagogyCheck.hint,unitHint].filter(Boolean).join("\n")||undefined;
    const fullHeader=buildCoachInstructions(pending.question,scene,combinedHint,Boolean(attachment));
    const deltaHeader=buildWarmDeltaInstructions(pending.question,scene,combinedHint,Boolean(attachment));
    const pedSnap=this.pedagogy.snapshot();
    const activeTopic=pedSnap.topics.find(t=>t.concept===pedSnap.activeConcept);
    const slimPedagogy={
      strategy:pedSnap.strategy,
      depth:pedSnap.depth,
      ...(pedSnap.confusionStreak>0?{confusionStreak:pedSnap.confusionStreak}:{}),
      ...(activeTopic?{topic:activeTopic}:{}),
    };
    const slimContext={
      revision:context.revision,
      ...(context.lesson?{lesson:context.lesson}:{}),
      ...(context.selectedId?{selectedId:context.selectedId}:{}),
      ...(context.adjustment?{adjustment:context.adjustment}:{}),
      ...(context.equation?{equation:context.equation}:{}),
      ...(context.snapshots?.length?{snapshots:context.snapshots}:{}),
      ...(context.recent.length?{recent:context.recent}:{}),
    };
    const data=JSON.stringify({
      question:pending.question,
      ...(attachment?{attachment:{name:attachment.name,mimeType:attachment.mimeType}}:{}),
      context:slimContext,
      pedagogy:slimPedagogy,
      ...(scene.objects.length?{scene:compact}:{sceneEmpty:true}),
      ...(timeline?.length?{cues:timeline.map(c=>c.id)}:{}),
    });
    if(data.length>100000)return this.learner.fail(turnId,"Scene too large for live coaching. Simplify the scene first.");
    const timer=new TurnTimer(turnId,"warm-json",this.warmControls?.activeModel?.());
    let feedback="",previous:unknown;
    let lastPreviewPng:string|undefined;
    let reason="No usable visual draft.";
    let toolCalls=0;
    const maxToolCalls=2;
    let attempt=1;
    let providerRetried=false;
    let roundCause="initial";
    while(attempt<=3){
      if(attempt>1 && !await this.learner.retry(turnId,attempt===2?2:3))return;
      signal.throwIfAborted();
      const start=Date.now();
      const turnAttachments:VisualAttachment[]=[];
      if(attachment && (attempt===1 || !previous)){
        turnAttachments.push({...attachment,role:"problem"});
      }
      if(attempt>1 && lastPreviewPng){
        turnAttachments.push({name:"private-preview.png",mimeType:"image/png",dataBase64:lastPreviewPng,role:"preview"});
      }
      let reply:Awaited<ReturnType<typeof generateVisual>>;
      const useWarmDelta=Boolean(this.warmControls?.hasCore());
      const outgoingPrompt=attempt>1 && useWarmDelta && feedback
        ? feedback
        : (useWarmDelta ? deltaHeader : fullHeader) + "\nLesson data: " + data + feedback;
      try{
        reply=await this.generate(outgoingPrompt,signal,turnAttachments.length?turnAttachments:undefined,(stage)=>{
          void this.learner.setStage?.(turnId,stage);
        });
        if(reply.metrics?.warm || this.warmControls)this.warmControls?.markCore();
      }
      catch(err){
        const errMsg=err instanceof Error?err.message:"";
        if(!signal.aborted && errMsg.includes("AGY CLI not found")){
          this.recordTelemetry(timer.finish("failed",errMsg));
          this.record(turnId,attempt,"provider",errMsg,start);
          this.learner.fail(turnId,errMsg);
          return;
        }
        if(!signal.aborted && attempt===1 && !providerRetried){
          providerRetried=true;
          roundCause="provider-stream-drop";
          this.record(turnId,attempt,"provider-retry","AGY stream dropped on attempt 1; retrying once.",start);
          continue;
        }
        if(!signal.aborted){
          this.recordTelemetry(timer.finish("failed","AGY did not return a usable stream."));
          this.record(turnId,attempt,"provider","AGY did not return a usable stream.",start);
        }
        throw new Error("Live generation failed");
      }
      signal.throwIfAborted();
      if(this.learner.snapshot().pending?.id!==turnId)return;
      if(reply.metrics){
        if(!reply.metrics.warm && timer.data.mode==="warm-json" && timer.data.rounds.length===0 && reply.metrics.agyInitMs>0){
          timer.data.mode="cold-json";
        }
        timer.data.agyInitMs+=reply.metrics.agyInitMs;
      }
      timer.addRound({
        round:timer.data.rounds.length+1,
        kind:attempt>1?"retry":(toolCalls>0?"tool":"initial"),
        cause:roundCause,
        inferenceMs:reply.metrics?.inferenceMs??(Date.now()-start),
        ttftMs:reply.metrics?.ttftMs,
        inputTokens:reply.usage?.input_tokens,
        outputTokens:reply.usage?.output_tokens,
        reasoningTokens:reply.usage?.thinking_tokens,
        cachedTokens:reply.usage?.cache_read_tokens,
        totalTokens:reply.usage?.total_tokens,
        remoteInferenceRounds:reply.num_turns??1,
        warm:reply.metrics?.warm,
      });
      const record=(stage:string,detail:string)=>this.record(turnId,attempt,stage,detail,start,reply.usage?.total_tokens);
      const toolRequest=parseToolRequest(reply.response);
      if(toolRequest){
        if(toolCalls>=maxToolCalls){
          reason="Tool step budget reached. Return a visual proposal now.";
          roundCause="tool-limit";
          record("tool-limit",reason);
          feedback+="\nTool step limit reached ("+maxToolCalls+"). Now return a single JSON visual proposal {\"text\":\"...\",\"commands\":[...]}.";
          attempt++;
          continue;
        }
        toolCalls++;
        if(!toolRequest.ok){
          roundCause="tool-schema-error";
          record("tool-error",toolRequest.reason);
          feedback+="\nTool call invalid: "+toolRequest.reason+". Fix the tool call or return a visual proposal.";
          continue;
        }
        const toolStart=Date.now();
        const toolResult=this.runTool(toolRequest.tool,toolRequest.args);
        timer.data.toolExecMs+=Date.now()-toolStart;
        roundCause="after-tool:"+toolRequest.tool;
        record("tool:"+toolRequest.tool,toolResult.ok?"ok":toolResult.error);
        feedback+="\nTool result ("+toolRequest.tool+"): "+JSON.stringify(toolResult).slice(0,12000)+
          "\nUse these verified results to return your visual proposal {\"text\":\"...\",\"commands\":[...]} (or at most "+(maxToolCalls-toolCalls)+" more tool step).";
        continue;
      }
      const progReq=parseProgramResponse(reply.response);
      let parsed:ReturnType<typeof revise>;
      let evidence:unknown;
      if(progReq){
        void this.learner.setStage?.(turnId,"Executing spatial program");
        const scriptStart=Date.now();
        const exec=await executeSpatialScript(progReq.program,this.studio.snapshot());
        timer.data.scriptExecMs+=Date.now()-scriptStart;
        signal.throwIfAborted();
        if(this.learner.snapshot().pending?.id!==turnId)return;
        if(!exec.ok){
          parsed={ok:false as const,stage:"script",reason:`Spatial script ${exec.stage} error: ${exec.error}`,raw:progReq.raw};
        }else{
          timer.markFirstVisual();
          void this.learner.setStage?.(turnId,`Built ${exec.commandCount} ops (${exec.execMs} ms) · Verifying`);
          const text=((progReq.text??exec.text??"").trim()||"Spatial visualization updated.").slice(0,320);
          parsed=revise(JSON.stringify({
            text,
            commands:exec.commands,
            ...(progReq.recovery?{recovery:progReq.recovery}:{}),
            ...(progReq.flight?{flight:progReq.flight}:{}),
          }));
        }
      }else{
        const parseStart=Date.now();
        parsed=revise(reply.response,previous);
        timer.data.geometryBuildMs+=Date.now()-parseStart;
        if(parsed.ok && parsed.proposal.commands.length){
          timer.markFirstVisual();
          void this.learner.setStage?.(turnId,`Prepared ${parsed.proposal.commands.length} ops · Verifying`);
        }
      }
      if(!parsed.ok){
        reason=parsed.reason;
        roundCause="parse:"+parsed.stage;
        record(parsed.stage,reason);
        previous=parsed.raw;
      }else{
        previous=parsed.raw;
        const {commands,text,recovery,flight}=parsed.proposal;
        if(!commands.length){
          if(attempt>1){
            reason="The correction omitted the drawing.";
            record("empty",reason);
            break;
          }
          const receipt=await this.learner.respond({turnId,baseRevision,text,commands});
          if(receipt.ok){
            this.recordTelemetry(timer.finish("verbal"));
            record("verbal","Clarification or verbal reply");
            this.warmControls?.recycleIfBloated();
            return;
          }
          reason=receipt.message;
          record("commit",reason);
          break;
        }
        let prepared;
        const valStart=Date.now();
        try{prepared=prepareInteractive(this.studio.snapshot(),commands)}
        catch(error){
          timer.data.validationMs+=Date.now()-valStart;
          reason=error instanceof Error?error.message.slice(0,550):"Invalid control";
          roundCause="control-validation";
          record("control",reason);
          feedback=revisionPrompt(previous,reason,undefined,attempt===2,Boolean(this.warmControls?.hasCore()));
          attempt++;
          continue;
        }
        timer.data.validationMs+=Date.now()-valStart;
        const prevStart=Date.now();
        const preview=await this.learner.preview({turnId,baseRevision,text,commands:prepared,flight,
          recovery:{fit:true,orbit:true,...recovery}});
        timer.data.previewRenderMs+=Date.now()-prevStart;
        signal.throwIfAborted();
        if(preview.status==="ready" && preview.previewId){
          const receipt=await this.learner.present(preview.previewId);
          if(receipt.ok){
            this.recordTelemetry(timer.finish("presented"));
            record("presented",preview.attempts.map(a=>a.strategy).join(" → "));
            this.warmControls?.recycleIfBloated();
            return;
          }
          reason=receipt.message;
          record("commit",reason);
          break;
        }
        reason=preview.message;
        roundCause="preview:"+preview.status;
        record(preview.status,reason);
        if(preview.status==="expired" || (preview.status==="unavailable" && attempt>1))break;
        const shotStart=Date.now();
        const shot=this.learner.previewScreenshot();
        lastPreviewPng=shot?.startsWith("data:image/png;base64,")?shot.slice("data:image/png;base64,".length):undefined;
        timer.data.screenshotMs+=Date.now()-shotStart;
        evidence=visualEvidence(preview);
        reason+=" "+preview.next.action;
      }
      feedback=revisionPrompt(previous,reason,evidence,attempt===2,Boolean(this.warmControls?.hasCore()));
      attempt++;
    }
    const detail=reason.replace(/^Revise the draft and preview again\. /,"").slice(0,170);
    this.recordTelemetry(timer.finish("failed",detail));
    this.warmControls?.recycleIfBloated();
    await this.learner.fail(turnId,"Could not show this view. "+detail);
  }

  private runTool(tool:"engine_reflect"|"section_analyze"|"beam_analyze"|"cele_analyze"|"scene_measure"|"scene_verify"|"scene_capabilities"|"scene_snapshot"|"scene_read_snapshot",args:Record<string,unknown>){
    try{
      const scene=this.studio.snapshot();
      switch(tool){
        case "engine_reflect":
          return {ok:true as const,result:defaultEngineRegistry.reflect(args,scene,this.studio.listSnapshots().map(s=>s.name))};
        case "section_analyze":
          return {ok:true as const,result:analyzeStudioSection(scene,sectionAnalysisInput.parse(args))};
        case "beam_analyze":
          return {ok:true as const,result:analyzeStudioBeam(beamAnalysisInput.parse(normalizeBeamArgs(args)))};
        case "cele_analyze":
          return {ok:true as const,result:solveCele("input" in args ? args.input : args)};
        case "scene_measure":
          return {ok:true as const,result:measureScene(scene,args)};
        case "scene_verify":
          return {ok:true as const,result:verifyProposal(scene,studioRequestSchema.parse(args)).report};
        case "scene_capabilities":
          return {ok:true as const,result:describeCapabilities(scene,this.studio.listSnapshots().map(s=>s.name))};
        case "scene_snapshot": {
          const name=typeof args.name==="string"?args.name:undefined;
          const note=typeof args.note==="string"?args.note:undefined;
          const saved=name?this.studio.saveSnapshot(name,note):undefined;
          return {ok:true as const,result:{...(saved && {saved}),snapshots:this.studio.listSnapshots()}};
        }
        case "scene_read_snapshot": {
          const name=typeof args.name==="string"?args.name:"";
          const snap=this.studio.getSnapshot(name);
          if(!snap)return {ok:false as const,error:"Snapshot '"+name+"' not found."};
          const {timeline,...rest}=snap;
          return {ok:true as const,result:{name,scene:compactSceneForCoach(rest),cues:timeline?.map(c=>c.id)}};
        }
      }
    }catch(error){
      return {ok:false as const,error:(error instanceof Error?error.message:"Tool execution failed").slice(0,400)};
    }
  }
}

function normalizeBeamArgs(raw:Record<string,unknown>):Record<string,unknown>{
  const source=(raw.beam && typeof raw.beam==="object" && !Array.isArray(raw.beam))
    ?(raw.beam as Record<string,unknown>)
    :raw;
  const spanM=typeof source.spanM==="number"?source.spanM:typeof source.span==="number"?source.span:undefined;
  const rawLoads=Array.isArray(source.loads)?source.loads:[];
  const loads=rawLoads.map(item=>{
    if(!item || typeof item!=="object")return item;
    const l=item as Record<string,unknown>;
    if(l.kind==="point"){
      return {
        kind:"point",
        xM:typeof l.xM==="number"?l.xM:l.x,
        forceKN:typeof l.forceKN==="number"?l.forceKN:l.force,
      };
    }
    if(l.kind==="uniform"){
      return {
        kind:"uniform",
        fromM:typeof l.fromM==="number"?l.fromM:l.from,
        toM:typeof l.toM==="number"?l.toM:l.to,
        loadKNPerM:typeof l.loadKNPerM==="number"?l.loadKNPerM:typeof l.intensityKNPerM==="number"?l.intensityKNPerM:l.intensity,
      };
    }
    return l;
  });
  const beam:Record<string,unknown>={...(spanM!==undefined?{spanM}:{}),loads};
  return {
    beam,
    ...(typeof raw.widthM==="number"?{widthM:raw.widthM}:{}),
    ...(typeof raw.heightM==="number"?{heightM:raw.heightM}:{}),
  };
}

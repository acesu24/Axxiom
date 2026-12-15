import {execFile,spawn,type ChildProcessWithoutNullStreams} from "node:child_process";
import {mkdir,mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {basename,isAbsolute,join,resolve} from "node:path";
import {z} from "zod";
import {AI_MODEL_ID_PATTERN,DEFAULT_AI_MODEL,type AgyModelInfo} from "../shared/learner-coach.js";

const agent="axiom-visual";
const identity=z.object({cwd:z.string(),agent:z.literal(agent),permission_mode:z.literal("request-review"),
  tools:z.array(z.string()),model:z.string().regex(AI_MODEL_ID_PATTERN)});

export function effortForModel(modelId:string):"low"|"medium"|"high"|"xhigh"{
  if(/-xhigh$/i.test(modelId))return "xhigh";
  if(/-high$/i.test(modelId))return "high";
  if(/-medium$/i.test(modelId))return "medium";
  return "low";
}

export function parseAgyModelsOutput(stdout:string):AgyModelInfo[]{
  const out:AgyModelInfo[]=[];
  const seen=new Set<string>();
  for(const rawLine of stdout.split(/\r?\n/)){
    const line=rawLine.trim();
    if(!line || /^fetching\b/i.test(line))continue;
    const tabIdx=line.indexOf("\t");
    const id=(tabIdx>=0?line.slice(0,tabIdx):line.split(/\s+/)[0]).trim();
    const label=(tabIdx>=0?line.slice(tabIdx+1):line.slice(id.length)).trim()||id;
    if(!AI_MODEL_ID_PATTERN.test(id) || seen.has(id))continue;
    seen.add(id);
    out.push({id,label});
  }
  return out;
}

const FALLBACK_MODELS:AgyModelInfo[]=[
  {id:"gemini-4-neon-low",label:"Gemini 4 Neon (Low)"},
  {id:"gemini-4-neon-medium",label:"Gemini 4 Neon (Medium)"},
  {id:"gemini-4-neon-high",label:"Gemini 4 Neon (High)"},
  {id:"gemini-4-hydrogen-low",label:"Gemini 4 Hydrogen (Low)"},
  {id:"gemini-4-hydrogen-medium",label:"Gemini 4 Hydrogen (Medium)"},
  {id:"gemini-4-carbon-low",label:"Gemini 4 Carbon (Low)"},
  {id:"claude-sonnet-5-5-low",label:"Claude Sonnet 5.5 (Low)"},
  {id:"claude-sonnet-5-5-medium",label:"Claude Sonnet 5.5 (Medium)"},
  {id:"claude-opus-5-5-low",label:"Claude Opus 5.5 (Low)"},
];

export async function listAgyModels(executable:string):Promise<AgyModelInfo[]>{
  if(!isAbsolute(executable) || basename(executable).toLowerCase()!=="agy.exe")return FALLBACK_MODELS;
  const env:NodeJS.ProcessEnv={};
  for(const name of ["USERPROFILE","APPDATA","LOCALAPPDATA","TEMP","TMP","SystemRoot","WINDIR","COMSPEC",
    "USERNAME","HOMEDRIVE","HOMEPATH","ProgramData","ProgramFiles","SystemDrive"]){
    if(process.env[name])env[name]=process.env[name];
  }
  env.Path=join(env.SystemRoot??"C:\\Windows","System32");
  return new Promise<AgyModelInfo[]>((done)=>{
    execFile(executable,["models"],{env,windowsHide:true,timeout:12_000,maxBuffer:256*1024},(err,stdout)=>{
      if(err){done(FALLBACK_MODELS);return}
      const parsed=parseAgyModelsOutput(stdout);
      done(parsed.length?parsed:FALLBACK_MODELS);
    });
  });
}
const result=z.object({status:z.literal("SUCCESS"),response:z.string().min(1).max(100000),
  num_turns:z.number().int().nonnegative().optional(),
  usage:z.object({
    total_tokens:z.number().int().nonnegative(),
    input_tokens:z.number().int().nonnegative().optional(),
    output_tokens:z.number().int().nonnegative().optional(),
    thinking_tokens:z.number().int().nonnegative().optional(),
    cache_read_tokens:z.number().int().nonnegative().optional(),
  }).passthrough().optional()});

export interface VisualGenerationMetrics {
  agyInitMs: number;
  ttftMs?: number;
  inferenceMs: number;
  warm: boolean;
}

export type VisualGenerationResult = z.output<typeof result> & {
  metrics?: VisualGenerationMetrics;
};
const settings={toolPermission:"request-review",allowNonWorkspaceAccess:false,
  permissions:{allow:[],ask:[],deny:["command(*)","read_file(*)","write_file(*)",
    "read_url(*)","execute_url(*)","mcp(*)"]}};
const visionSettings={toolPermission:"request-review",allowNonWorkspaceAccess:false,
  permissions:{allow:["read_file(*)"],ask:[],deny:["command(*)","write_file(*)",
    "read_url(*)","execute_url(*)","mcp(*)"]}};

export interface VisualAttachment {
  name: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
  dataBase64: string;
  role?: "problem" | "preview";
}

function extensionForMime(mimeType: VisualAttachment["mimeType"]): string {
  switch (mimeType) {
    case "image/png": return ".png";
    case "image/jpeg": return ".jpg";
    case "image/webp": return ".webp";
    case "application/pdf": return ".pdf";
  }
}

async function stageAttachments(cwd: string, attachments: VisualAttachment[]): Promise<{ dir: string; prefix: string }> {
  const dir = join(cwd, "attachments");
  await rm(dir, { recursive: true, force: true }).catch(() => {});
  await mkdir(dir, { recursive: true });
  const notes: string[] = [];
  for (let i = 0; i < attachments.length; i++) {
    const item = attachments[i];
    const role = item.role ?? "problem";
    const filePath = join(dir, `${role}-${i + 1}${extensionForMime(item.mimeType)}`);
    await writeFile(filePath, Buffer.from(item.dataBase64, "base64"));
    const label = role === "preview"
      ? `Rendered private preview screenshot ("${item.name}")`
      : item.mimeType === "application/pdf"
        ? `Student-attached PDF problem sheet ("${item.name}", may have multiple pages — if a specific problem/page is requested, extract only that problem's exact dimensions, supports, loads, and units)`
        : `Student-attached problem figure ("${item.name}", ${item.mimeType})`;
    notes.push(`- ${label}: call read_file on exact path "${filePath}"`);
  }
  const prefix = [
    "ATTACHED VISUAL FILES (inspect them with read_file BEFORE answering):",
    ...notes,
    "Do not call any tool other than read_file on the listed path(s), then return the single raw JSON response.",
    "",
  ].join("\n");
  return { dir, prefix };
}

// In signed-in mode init.tools reports the CLI catalog even with a custom
// agent. Never use this validator for the isolated, empty-catalog adapter.
export class VisualStream {
  started=false;
  answer?:z.output<typeof result>;
  private toolSteps=0;
  constructor(private cwd:string,private allowReadFile=false,private expectedModel=DEFAULT_AI_MODEL){}
  accept(line:string){
    const frame=JSON.parse(line);
    if(!this.started){
      const init=identity.parse(frame.init);
      if(frame.event!=="init" || resolve(init.cwd).toLowerCase()!==resolve(this.cwd).toLowerCase() || init.model!==this.expectedModel)
        throw new Error("Unexpected AGY session");
      this.started=true;
      return true;
    }
    if(this.answer)throw new Error("Unexpected AGY event");
    if(frame.event==="result"){
      this.answer=result.parse(frame.result);
      return false;
    }
    if(frame.event==="step_update"){
      const step=frame.step_update as {step_type?:string;tool_name?:string}|undefined;
      if(step?.step_type && ["user_input","agent_response","finish"].includes(step.step_type))return false;
      if(this.allowReadFile && step?.step_type==="tool" && step.tool_name==="read_file" && ++this.toolSteps<=6)return false;
    }
    throw new Error("Unexpected AGY event");
  }
}

export async function generateVisual(
  executable:string,
  prompt:string,
  signal:AbortSignal,
  attachments?:VisualAttachment[],
  onProgress?:(stage:string)=>void,
  modelId=DEFAULT_AI_MODEL,
):Promise<VisualGenerationResult>{
  if(!isAbsolute(executable) || basename(executable).toLowerCase()!=="agy.exe")throw new Error("Invalid AGY executable");
  const chosenModel=AI_MODEL_ID_PATTERN.test(modelId)?modelId:DEFAULT_AI_MODEL;
  signal.throwIfAborted();
  const spawnStarted=Date.now();
  const cwd=await mkdtemp(join(tmpdir(),"axiom-visual-"));
  const hasAttachments=Boolean(attachments?.length);
  try{
    const agents=join(cwd,".agents","agents");
    await mkdir(agents,{recursive:true});
    await writeFile(join(agents,agent+".md"),[
      "---","name: "+agent,"description: AXIOM visual coach","mainAgent: true","subagent: false",
      hasAttachments?'tools: ["read_file", "finish"]':'tools: ["finish"]',
      "inheritMcp: false","inheritCustomizations: false","excludeDefaultComponents: true",
      "commandExecutionPolicy: off","---",
      hasAttachments
        ?"If attached visual file paths are listed in the prompt, call read_file on those exact paths first, then return only the requested JSON. Never invoke any other tool."
        :"Return only requested JSON. Do not invoke tools or access files.",
    ].join("\n"));
    const config=join(cwd,"session.json");
    await writeFile(config,JSON.stringify(hasAttachments?visionSettings:settings));
    const finalPrompt=hasAttachments?(await stageAttachments(cwd,attachments!)).prefix+prompt:prompt;
    signal.throwIfAborted();
    // Keep ordinary Windows profile sign-in, without inheriting API keys or operator tokens.
    const env:NodeJS.ProcessEnv={};
    for(const name of ["USERPROFILE","APPDATA","LOCALAPPDATA","TEMP","TMP","SystemRoot","WINDIR","COMSPEC",
      "USERNAME","HOMEDRIVE","HOMEPATH","ProgramData","ProgramFiles","SystemDrive"]){
      if(process.env[name])env[name]=process.env[name];
    }
    env.Path=join(env.SystemRoot??"C:\\Windows","System32");
    const child=spawn(executable,["--agent",agent,"--settings",config,"--model",chosenModel,"--effort",effortForModel(chosenModel),
      "--disable-slash-commands","--input-format","stream-json","--output-format","stream-json",
      "--print-timeout","100s"],{cwd,env,windowsHide:true,shell:false,stdio:"pipe"});
    const closed=new Promise<number|null>(done=>child.once("close",done));
    child.on("error",()=>{});
    child.stdin.on("error",()=>{});
    child.stderr.resume();
    const stop=()=>{child.kill()};
    signal.addEventListener("abort",stop,{once:true});
    const timeout=setTimeout(stop,110000);
    const stream=new VisualStream(cwd,hasAttachments,chosenModel);
    let agyInitMs=0,promptSentAt=0,ttftMs:number|undefined;
    try{
      let bytes=0,buffer="";
      child.stdout.setEncoding("utf8");
      for await(const chunk of child.stdout){
        signal.throwIfAborted();
        bytes+=Buffer.byteLength(chunk);
        if(bytes>1024*1024)throw new Error("AGY response too large");
        const lines=(buffer+chunk).split("\n");
        buffer=lines.pop()!;
        for(const line of lines){
          if(!line.trim())continue;
          const wasStarted=stream.started;
          const sendPrompt=stream.accept(line);
          if(!wasStarted && sendPrompt){
            agyInitMs=Date.now()-spawnStarted;
            promptSentAt=Date.now();
            onProgress?.("Reasoning");
            child.stdin.end(JSON.stringify({event:"user",message:{content:finalPrompt}})+"\n");
          }else if(promptSentAt && ttftMs===undefined){
            ttftMs=Date.now()-promptSentAt;
            onProgress?.("Constructing visual program");
          }
        }
      }
      if(buffer.trim())stream.accept(buffer);
      if(await closed!==0 || !stream.answer)throw new Error("Incomplete AGY response");
      signal.throwIfAborted();
      const inferenceMs=promptSentAt?Date.now()-promptSentAt:Date.now()-spawnStarted;
      return {...stream.answer,metrics:{agyInitMs,ttftMs,inferenceMs,warm:false}};
    }finally{
      clearTimeout(timeout);
      signal.removeEventListener("abort",stop);
      stop();
      await closed;
    }
  }finally{
    await rm(cwd,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
}

// Persistent warm agy.exe stream-json process for start:live. Eliminates
// cold-start overhead across retries and follow-ups while keeping the exact
// same zero-tool security boundary as generateVisual.
export class WarmVisualSession {
  private cwd?:string;
  private configPath?:string;
  private child?:ChildProcessWithoutNullStreams;
  private readyPromise?:Promise<void>;
  private pending?:{
    resolve:(ans:VisualGenerationResult)=>void;
    reject:(err:Error)=>void;
    sentAt:number;
    agyInitMs:number;
    ttftMs?:number;
    warm:boolean;
    onProgress?:(stage:string)=>void;
  };
  private buffer="";
  private closed=false;
  private allowReadFile=false;
  private toolSteps=0;
  private turnsCompleted=0;
  private lastInitMs=0;
  private corePromptSent=false;
  private lastTokens=0;
  private lastUsage={total:0,input:0,output:0,thinking:0,cacheRead:0};
  private activeModel:string;
  private pendingModelRecycle=false;

  constructor(private readonly executable:string,initialModel=DEFAULT_AI_MODEL){
    if(!isAbsolute(executable) || basename(executable).toLowerCase()!=="agy.exe")
      throw new Error("Invalid AGY executable");
    this.activeModel=AI_MODEL_ID_PATTERN.test(initialModel)?initialModel:DEFAULT_AI_MODEL;
  }

  getModel():string{return this.activeModel}

  setModel(nextModel:string):boolean{
    if(!AI_MODEL_ID_PATTERN.test(nextModel))return false;
    if(nextModel===this.activeModel)return true;
    this.activeModel=nextModel;
    if(this.closed)return true;
    if(this.pending){
      this.pendingModelRecycle=true;
    }else{
      this.reset();
      this.warmup();
    }
    return true;
  }

  warmup(){
    if(this.closed || this.readyPromise)return;
    this.readyPromise=this.start().catch(()=>{this.readyPromise=undefined});
  }

  isWarm(){return Boolean(this.child && !this.child.killed && this.child.exitCode===null && this.turnsCompleted>0)}
  hasCorePrompt(){return Boolean(this.child && !this.child.killed && this.child.exitCode===null && this.corePromptSent)}
  markCorePromptSent(){this.corePromptSent=true}

  /** Recycle the warm process in the background when context has grown large between turns. */
  recycleIfBloated(tokenThreshold=16_000){
    if(this.closed || this.pending || this.lastTokens<tokenThreshold)return;
    this.reset();
    this.warmup();
  }

  async generate(
    prompt:string,
    signal:AbortSignal,
    attachments?:VisualAttachment[],
    onProgress?:(stage:string)=>void,
  ):Promise<VisualGenerationResult>{
    if(this.closed)throw new Error("Warm visual session closed");
    signal.throwIfAborted();
    const waitInitStart=Date.now();
    const hadReady=Boolean(this.child && !this.child.killed && this.child.exitCode===null);
    if(!this.readyPromise)this.readyPromise=this.start();
    try{await this.readyPromise}
    catch{
      this.reset();
      return generateVisual(this.executable,prompt,signal,attachments,onProgress,this.activeModel);
    }
    signal.throwIfAborted();
    if(!this.child || this.child.killed || this.child.exitCode!==null){
      this.reset();
      this.readyPromise=this.start();
      try{await this.readyPromise}
      catch{
        this.reset();
        return generateVisual(this.executable,prompt,signal,attachments,onProgress,this.activeModel);
      }
    }
    signal.throwIfAborted();
    const agyInitMs=hadReady?0:(Date.now()-waitInitStart);
    const warm=hadReady && this.turnsCompleted>0;
    let stagedDir:string|undefined;
    let finalPrompt=prompt;
    this.allowReadFile=false;
    this.toolSteps=0;
    if(attachments?.length && this.cwd){
      const staged=await stageAttachments(this.cwd,attachments);
      stagedDir=staged.dir;
      finalPrompt=staged.prefix+prompt;
      this.allowReadFile=true;
    }
    const cleanup=()=>{
      this.allowReadFile=false;
      this.toolSteps=0;
      if(stagedDir)void rm(stagedDir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
    };
    return new Promise((res,rej)=>{
      const onAbort=()=>{
        this.pending=undefined;
        cleanup();
        this.reset();
        rej(new Error("Aborted"));
      };
      const timer=setTimeout(()=>{
        signal.removeEventListener("abort",onAbort);
        this.pending=undefined;
        cleanup();
        this.reset();
        rej(new Error("AGY response timeout"));
      },110_000);
      signal.addEventListener("abort",onAbort,{once:true});
      const sentAt=Date.now();
      onProgress?.("Reasoning");
      this.pending={
        sentAt,
        agyInitMs,
        warm,
        onProgress,
        resolve:(ans)=>{clearTimeout(timer);signal.removeEventListener("abort",onAbort);cleanup();this.turnsCompleted++;res(ans)},
        reject:(err)=>{clearTimeout(timer);signal.removeEventListener("abort",onAbort);cleanup();rej(err)},
      };
      try{
        this.child!.stdin.write(JSON.stringify({event:"user",message:{content:finalPrompt}})+"\n");
      }catch(err){
        clearTimeout(timer);
        signal.removeEventListener("abort",onAbort);
        this.pending=undefined;
        cleanup();
        this.reset();
        rej(err instanceof Error?err:new Error("Failed to write prompt"));
      }
    });
  }

  private async ensureWorkspace(){
    if(this.cwd && this.configPath)return {cwd:this.cwd,configPath:this.configPath};
    const cwd=await mkdtemp(join(tmpdir(),"axiom-warm-"));
    const agents=join(cwd,".agents","agents");
    await mkdir(agents,{recursive:true});
    await writeFile(join(agents,agent+".md"),[
      "---","name: "+agent,"description: AXIOM visual coach","mainAgent: true","subagent: false",
      'tools: ["read_file", "finish"]',"inheritMcp: false","inheritCustomizations: false","excludeDefaultComponents: true",
      "commandExecutionPolicy: off","---",
      "Return only requested JSON. Only call read_file when ATTACHED VISUAL FILES lists an exact path in the prompt; otherwise do not invoke any tool.",
    ].join("\n"));
    const configPath=join(cwd,"session.json");
    await writeFile(configPath,JSON.stringify(visionSettings));
    this.cwd=cwd;
    this.configPath=configPath;
    return {cwd,configPath};
  }

  private async start(){
    const {cwd,configPath}=await this.ensureWorkspace();
    const env:NodeJS.ProcessEnv={};
    for(const name of ["USERPROFILE","APPDATA","LOCALAPPDATA","TEMP","TMP","SystemRoot","WINDIR","COMSPEC",
      "USERNAME","HOMEDRIVE","HOMEPATH","ProgramData","ProgramFiles","SystemDrive"]){
      if(process.env[name])env[name]=process.env[name];
    }
    env.Path=join(env.SystemRoot??"C:\\Windows","System32");
    const targetModel=this.activeModel;
    const child=spawn(this.executable,["--agent",agent,"--settings",configPath,"--model",targetModel,"--effort",effortForModel(targetModel),
      "--disable-slash-commands","--input-format","stream-json","--output-format","stream-json",
      "--print-timeout","100s"],{cwd,env,windowsHide:true,shell:false,stdio:"pipe"});
    this.child=child;
    this.buffer="";
    child.stdin.on("error",()=>{});
    child.stderr.resume();
    child.stdout.setEncoding("utf8");

    const startMs=Date.now();
    await new Promise<void>((resolveInit,rejectInit)=>{
      let initialized=false;
      const timer=setTimeout(()=>{
        if(!initialized){this.reset();rejectInit(new Error("AGY warm startup timed out"))}
      },45_000);
      child.on("error",(err)=>{
        clearTimeout(timer);
        if(!initialized)rejectInit(err);
        this.pending?.reject(err);
        this.pending=undefined;
      });
      child.on("close",()=>{
        clearTimeout(timer);
        if(!initialized)rejectInit(new Error("AGY warm session closed before init"));
        if(this.pending){this.pending.reject(new Error("AGY warm session closed mid-turn"));this.pending=undefined}
        if(this.child===child){this.child=undefined;this.readyPromise=undefined}
      });
      child.stdout.on("data",(chunk:string)=>{
        this.buffer+=chunk;
        const lines=this.buffer.split("\n");
        this.buffer=lines.pop()??"";
        for(const line of lines){
          if(!line.trim())continue;
          let frame:Record<string,unknown>;
          try{frame=JSON.parse(line) as Record<string,unknown>}
          catch{continue}
          if(!initialized){
            if(frame.event==="init"){
              try{
                const init=identity.parse(frame.init);
                if(resolve(init.cwd).toLowerCase()!==resolve(cwd).toLowerCase() || init.model!==targetModel)throw new Error("Unexpected AGY session");
                initialized=true;
                this.lastInitMs=Date.now()-startMs;
                clearTimeout(timer);
                resolveInit();
              }catch(err){
                clearTimeout(timer);
                this.reset();
                rejectInit(err instanceof Error?err:new Error("Invalid AGY init"));
              }
            }
            continue;
          }
          if(frame.event==="step_update"){
            if(this.pending && this.pending.ttftMs===undefined){
              this.pending.ttftMs=Date.now()-this.pending.sentAt;
              this.pending.onProgress?.("Constructing visual program");
            }
            const step=frame.step_update as {step_type?:string;tool_name?:string}|undefined;
            const allowedBasic=Boolean(step?.step_type && ["user_input","agent_response","finish"].includes(step.step_type));
            const allowedRead=Boolean(this.allowReadFile && step?.step_type==="tool" && step.tool_name==="read_file" && ++this.toolSteps<=6);
            if(step?.step_type && !allowedBasic && !allowedRead){
              const pending=this.pending;
              this.pending=undefined;
              this.reset();
              pending?.reject(new Error("Unexpected AGY tool step"));
            }
          }else if(frame.event==="result" && this.pending){
            const pending=this.pending;
            this.pending=undefined;
            const parsed=result.safeParse(frame.result);
            if(!parsed.success){
              this.reset();
              pending.reject(new Error("Incomplete AGY response"));
            }else{
              const rawUsage=parsed.data.usage;
              const deltaUsage=rawUsage?{
                ...rawUsage,
                total_tokens:Math.max(0,rawUsage.total_tokens-this.lastUsage.total),
                input_tokens:rawUsage.input_tokens!==undefined?Math.max(0,rawUsage.input_tokens-this.lastUsage.input):undefined,
                output_tokens:rawUsage.output_tokens!==undefined?Math.max(0,rawUsage.output_tokens-this.lastUsage.output):undefined,
                thinking_tokens:rawUsage.thinking_tokens!==undefined?Math.max(0,rawUsage.thinking_tokens-this.lastUsage.thinking):undefined,
                cache_read_tokens:rawUsage.cache_read_tokens!==undefined?Math.max(0,rawUsage.cache_read_tokens-this.lastUsage.cacheRead):undefined,
              }:undefined;
              if(rawUsage){
                this.lastTokens=rawUsage.total_tokens;
                this.lastUsage={
                  total:rawUsage.total_tokens,
                  input:rawUsage.input_tokens??this.lastUsage.input,
                  output:rawUsage.output_tokens??this.lastUsage.output,
                  thinking:rawUsage.thinking_tokens??this.lastUsage.thinking,
                  cacheRead:rawUsage.cache_read_tokens??this.lastUsage.cacheRead,
                };
              }
              pending.resolve({
                ...parsed.data,
                num_turns:1+this.toolSteps,
                usage:deltaUsage,
                metrics:{
                  agyInitMs:pending.agyInitMs,
                  ttftMs:pending.ttftMs,
                  inferenceMs:Date.now()-pending.sentAt,
                  warm:pending.warm,
                },
              });
              if(this.pendingModelRecycle){
                this.pendingModelRecycle=false;
                this.reset();
                this.warmup();
              }
            }
          }
        }
      });
    });
  }

  private reset(){
    const child=this.child;
    this.child=undefined;
    this.readyPromise=undefined;
    this.buffer="";
    this.corePromptSent=false;
    this.turnsCompleted=0;
    this.lastTokens=0;
    this.lastUsage={total:0,input:0,output:0,thinking:0,cacheRead:0};
    if(child && !child.killed){try{child.kill()}catch{/* ignore */}}
  }

  async close(){
    this.closed=true;
    this.pending?.reject(new Error("Session closed"));
    this.pending=undefined;
    this.reset();
    if(this.cwd){
      const dir=this.cwd;
      this.cwd=undefined;
      this.configPath=undefined;
      await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
    }
  }
}

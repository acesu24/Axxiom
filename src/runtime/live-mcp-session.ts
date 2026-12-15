import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import { AI_MODEL_ID_PATTERN, DEFAULT_AI_MODEL } from "../shared/learner-coach.js";
import { effortForModel } from "./live-cli.js";
import type { McpTurnTracker } from "./mcp-turn-budget.js";

const AGENT = "axiom-mcp-coach";
export const DEFAULT_MCP_RECYCLE_TOKENS = 26_000;
export const DEFAULT_MCP_MAX_AGENT_STEPS = 8;

const initSchema = z.object({
  cwd: z.string(),
  agent: z.literal(AGENT),
  permission_mode: z.literal("request-review"),
  model: z.string().regex(AI_MODEL_ID_PATTERN),
});

const resultSchema = z.object({
  status: z.literal("SUCCESS"),
  response: z.string().max(100000),
  num_turns: z.number().int().nonnegative().optional(),
  usage: z.object({
    total_tokens: z.number().int().nonnegative(),
    input_tokens: z.number().int().nonnegative().optional(),
    output_tokens: z.number().int().nonnegative().optional(),
    thinking_tokens: z.number().int().nonnegative().optional(),
    cache_read_tokens: z.number().int().nonnegative().optional(),
  }).passthrough().optional(),
});

const AGENT_PROMPT = `You are AXIOM, an autonomous spatial learning coach connected to the live 3D AXIOM engine via the "axiom_axiom" MCP server (4 tools: scene_exec, engine_reflect, coach_read, scene_snapshot).
Never invoke shell, file, or URL tools — use ONLY MCP tools on server "axiom_axiom".

Fastest single-pass workflow:
1. If turnId and baseRevision are already given and no attachment is mentioned, skip coach_read and call scene_exec ONCE directly on "axiom_axiom" with turnId, baseRevision, autoPresent:true, and a compact JavaScript program using the sandboxed \`ax\` global:
   - Geometry: ax.box(id,[sx,sy,sz],o), ax.cyl(id,r,len,{axis:'y'|'x'|'z',...o}), ax.tube, ax.sphere(id,r,o), ax.cone(id,r,h,o), ax.arrow(id,[vx,vy,vz],o), ax.line/curve(id,pts,o), ax.profile, ax.mesh, ax.sweep, ax.surface, ax.loft, ax.revolve, ax.boolean, ax.particles, ax.vectorField, ax.plot, ax.dim, ax.note, ax.group.
   - Procedural & inline deterministic solvers (zero extra MCP calls!): ax.ring(n,r,(i,a,x,z)=>...), ax.grid, ax.linspace, ax.vec, ax.rand, Math.*, ax.solveBeam({spanM,loads}), ax.solveCele({domain,...}), ax.measure().
   - Reactivity & Animation: ax.model({inputs:[{name,value,unit,min,max}],formulas:[{name,expression,unit}],bindings:[{id,path,expression}]}), ax.explore({name,label,step}), ax.cue(id,label,ms,extra), ax.explode(ids), ax.transform, ax.cut, ax.style. Valid binding paths: position.0/1/2, rotation.0/1/2, geometry.size.0/1/2, geometry.vector.0/1/2, geometry.bend, geometry.twist, geometry.text, opacity (never scale.*).
   - Framing & Publish: ax.clear() (new topics), ax.camera(eye,target), ax.inspect(2-4 unobstructed hero IDs + any plot IDs; never notes/arrows/groups/occluded repeats), ax.say("<=320 char explanation with $LaTeX$"). Keep slider min>0 on forces/dimensions. For model.beam plots set x:{label:'x',unit:'m',min:0,max:span} and y.unit:'kN'/'kN·m'.
   - Metres, radians, +Y up, +X right, +Z viewer; rest supports/bases on y=0; use finishes ("concrete","steel","timber","water","signal","satin") and oblique 3/4 camera.
2. When scene_exec returns status==="presented", reply with ONLY the single word "Done." — no recap or extra text.
3. On "review" or "invalid", read the compact issues/hint and revise cleanly (max 3 attempts). Pass includeScreenshot:true or includeFullView:true ONLY if visual layout genuinely requires inspecting the rendered image or full view report.
4. Call engine_reflect only if you need unfamiliar schemas or live scene property introspection.`;

export interface McpTurnResult {
  response: string;
  tokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cachedTokens?: number;
  remoteInferenceRounds?: number;
  toolCalls: number;
  toolNames?: string[];
  warm: boolean;
  recycledBeforeTurn?: boolean;
  earlyCompleted?: boolean;
  firstVerifiedPresentMs?: number;
  agyInitMs?: number;
  ttftMs?: number;
  inferenceMs?: number;
  model?: string;
}

export interface LiveMcpSessionOptions {
  initialModel?: string;
  recycleThresholdTokens?: number;
  maxAgentSteps?: number;
  earlyComplete?: boolean;
  tracker?: McpTurnTracker;
}

interface PendingTurnState {
  turnId?: string;
  resolve: (res: McpTurnResult) => void;
  reject: (err: Error) => void;
  toolCalls: number;
  agentResponseSteps: number;
  toolNames: string[];
  warm: boolean;
  recycledBeforeTurn: boolean;
  sentAt: number;
  agyInitMs: number;
  ttftMs?: number;
  earlyResolved: boolean;
  unsubPresented?: () => void;
  onProgress?: (stage: string) => void;
}

export class LiveMcpSession {
  private cwd?: string;
  private settingsPath?: string;
  private child?: ChildProcessWithoutNullStreams;
  private readyPromise?: Promise<void>;
  private pendingTurn?: PendingTurnState;
  private drainingTurn?: {
    promise: Promise<void>;
    finish: () => void;
    timer: ReturnType<typeof setTimeout>;
  };
  private buffer = "";
  private closed = false;
  private turnsCompleted = 0;
  private activeModel: string;
  private recycleThresholdTokens: number;
  private readonly maxAgentSteps: number;
  private readonly earlyComplete: boolean;
  private readonly tracker?: McpTurnTracker;
  private recycleCount = 0;
  private nextTurnRecycled = false;
  private lastUsage = { total: 0, input: 0, output: 0, thinking: 0, cacheRead: 0 };

  constructor(
    private readonly executable: string,
    private readonly mcpUrl: string,
    private readonly token: string,
    optionsOrModel?: string | LiveMcpSessionOptions,
  ) {
    if (!isAbsolute(executable) || basename(executable).toLowerCase() !== "agy.exe") {
      throw new Error("Invalid AGY executable");
    }
    const opts: LiveMcpSessionOptions = typeof optionsOrModel === "string"
      ? { initialModel: optionsOrModel }
      : (optionsOrModel ?? {});
    const initialModel = opts.initialModel ?? DEFAULT_AI_MODEL;
    this.activeModel = AI_MODEL_ID_PATTERN.test(initialModel) ? initialModel : DEFAULT_AI_MODEL;
    this.recycleThresholdTokens = Math.max(2_000, Math.min(100_000, opts.recycleThresholdTokens ?? DEFAULT_MCP_RECYCLE_TOKENS));
    this.maxAgentSteps = Math.max(2, Math.min(20, opts.maxAgentSteps ?? DEFAULT_MCP_MAX_AGENT_STEPS));
    this.earlyComplete = Boolean(opts.earlyComplete);
    this.tracker = opts.tracker;
  }

  getModel(): string { return this.activeModel; }
  getRecycleCount(): number { return this.recycleCount; }
  getRecycleThreshold(): number { return this.recycleThresholdTokens; }

  setRecycleThreshold(tokens: number): void {
    if (Number.isFinite(tokens) && tokens >= 2_000) {
      this.recycleThresholdTokens = Math.min(100_000, Math.trunc(tokens));
    }
  }

  setModel(nextModel: string): boolean {
    if (!AI_MODEL_ID_PATTERN.test(nextModel)) return false;
    if (nextModel === this.activeModel) return true;
    this.activeModel = nextModel;
    if (!this.closed && !this.pendingTurn && !this.drainingTurn) this.recycle();
    return true;
  }

  /** Pre-warm the agy.exe process and loopback MCP connection in the background. */
  warmup(): void {
    if (this.closed || this.readyPromise) return;
    this.readyPromise = this.startProcess().catch(() => {
      this.readyPromise = undefined;
    });
  }

  async runTurn(
    prompt: string,
    signal: AbortSignal,
    onProgress?: (stage: string) => void,
    turnId?: string,
  ): Promise<McpTurnResult> {
    if (this.closed) throw new Error("Live MCP session is closed.");
    signal.throwIfAborted();

    // If a previous turn resolved early on autoPresent, safely drain AGY's silent
    // post-present "Done." frame before writing a new user message to stdin.
    if (this.drainingTurn) {
      onProgress?.("Syncing session");
      await this.drainingTurn.promise;
      signal.throwIfAborted();
    }

    const recycledBeforeTurn = this.nextTurnRecycled;
    this.nextTurnRecycled = false;
    const wasWarm = Boolean(this.child && this.turnsCompleted > 0);
    const hadChild = Boolean(this.child && !this.child.killed && this.child.exitCode === null);
    const initWaitStart = Date.now();
    if (!this.readyPromise) {
      this.readyPromise = this.startProcess();
    }
    try {
      await this.readyPromise;
    } catch (err) {
      this.resetProcess();
      throw err;
    }
    signal.throwIfAborted();
    if (!this.child || this.child.killed || this.child.exitCode !== null) {
      this.resetProcess();
      this.readyPromise = this.startProcess();
      await this.readyPromise;
    }
    signal.throwIfAborted();
    const agyInitMs = hadChild ? 0 : (Date.now() - initWaitStart);

    return new Promise<McpTurnResult>((resolveTurn, rejectTurn) => {
      const cleanupEarly = () => {
        if (this.pendingTurn?.unsubPresented) {
          this.pendingTurn.unsubPresented();
          this.pendingTurn.unsubPresented = undefined;
        }
      };
      const onAbort = () => {
        cleanupEarly();
        this.pendingTurn = undefined;
        this.clearDraining();
        this.resetProcess();
        rejectTurn(new Error("Aborted"));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        cleanupEarly();
        this.pendingTurn = undefined;
        this.clearDraining();
        this.resetProcess();
        rejectTurn(new Error("AGY MCP turn timed out."));
      }, 145_000);

      signal.addEventListener("abort", onAbort, { once: true });
      onProgress?.("Reasoning via MCP");
      const sentAt = Date.now();
      const pending: PendingTurnState = {
        turnId,
        toolCalls: 0,
        agentResponseSteps: 0,
        toolNames: [],
        warm: wasWarm,
        recycledBeforeTurn,
        sentAt,
        agyInitMs,
        earlyResolved: false,
        onProgress,
        resolve: (res) => {
          clearTimeout(timer);
          signal.removeEventListener("abort", onAbort);
          cleanupEarly();
          this.turnsCompleted++;
          resolveTurn(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          signal.removeEventListener("abort", onAbort);
          cleanupEarly();
          rejectTurn(err);
        },
      };
      this.pendingTurn = pending;

      // Experimental early host-side turn completion after verified autoPresent.
      // Resolves the caller immediately while safely draining AGY's final "Done." frame in the background.
      if (this.earlyComplete && turnId && this.tracker) {
        pending.unsubPresented = this.tracker.onPresented(turnId, (_rev, atMs) => {
          if (this.pendingTurn !== pending || pending.earlyResolved) return;
          pending.earlyResolved = true;
          this.pendingTurn = undefined;
          // Create a background drain barrier so a quick follow-up waits for AGY's final frame
          // (or safely recycles if AGY takes >6s to finish finalizing).
          let finishDrain!: () => void;
          const drainPromise = new Promise<void>(r => { finishDrain = r; });
          const drainTimer = setTimeout(() => {
            if (this.drainingTurn?.promise === drainPromise) {
              this.clearDraining();
              this.resetProcess();
              this.turnsCompleted = 0;
              this.recycleCount++;
              this.nextTurnRecycled = true;
              this.warmup();
            }
          }, 6_000);
          this.drainingTurn = { promise: drainPromise, finish: finishDrain, timer: drainTimer };
          pending.resolve({
            response: "Done.",
            toolCalls: pending.toolCalls,
            toolNames: pending.toolNames,
            remoteInferenceRounds: Math.max(1, pending.agentResponseSteps || 1),
            warm: pending.warm,
            recycledBeforeTurn: pending.recycledBeforeTurn,
            earlyCompleted: true,
            firstVerifiedPresentMs: Math.max(0, atMs - pending.sentAt),
            agyInitMs: pending.agyInitMs,
            ttftMs: pending.ttftMs,
            inferenceMs: Math.max(0, atMs - pending.sentAt),
            model: this.activeModel,
          });
        });
      }

      try {
        this.child!.stdin.write(JSON.stringify({ event: "user", message: { content: prompt } }) + "\n");
      } catch (err) {
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        cleanupEarly();
        this.pendingTurn = undefined;
        this.resetProcess();
        rejectTurn(err instanceof Error ? err : new Error("Failed to send turn to AGY."));
      }
    });
  }

  private clearDraining(): void {
    if (!this.drainingTurn) return;
    const d = this.drainingTurn;
    this.drainingTurn = undefined;
    clearTimeout(d.timer);
    d.finish();
  }

  private async ensureWorkspace(): Promise<{ cwd: string; settingsPath: string }> {
    if (this.cwd && this.settingsPath) return { cwd: this.cwd, settingsPath: this.settingsPath };
    const cwd = await mkdtemp(join(tmpdir(), "axiom-mcp-live-"));
    const pluginDir = join(cwd, ".agents", "plugins", "axiom");
    await mkdir(join(cwd, ".agents", "agents"), { recursive: true });
    await mkdir(pluginDir, { recursive: true });
    const mcpConfig = JSON.stringify({
      mcpServers: {
        axiom: {
          url: this.mcpUrl,
          headers: { Authorization: "Bearer " + this.token },
        },
      },
    }, null, 2);
    await writeFile(join(pluginDir, "plugin.json"), JSON.stringify({ name: "axiom" }, null, 2));
    await writeFile(join(pluginDir, "mcp_config.json"), mcpConfig);
    await writeFile(join(cwd, ".agents", "mcp_config.json"), mcpConfig);
    await writeFile(join(cwd, ".agents", "agents", AGENT + ".md"), [
      "---",
      "name: " + AGENT,
      "description: AXIOM native MCP visual coach",
      "mainAgent: true",
      "subagent: false",
      "inheritMcp: true",
      "inheritCustomizations: true",
      "excludeDefaultComponents: true",
      "commandExecutionPolicy: off",
      "---",
      AGENT_PROMPT,
    ].join("\n"));
    const settingsPath = join(cwd, "session.json");
    await writeFile(settingsPath, JSON.stringify({
      toolPermission: "request-review",
      allowNonWorkspaceAccess: false,
      permissions: {
        allow: ["mcp(*)"],
        ask: [],
        deny: ["command(*)", "read_file(*)", "write_file(*)", "read_url(*)", "execute_url(*)"],
      },
    }));
    this.cwd = cwd;
    this.settingsPath = settingsPath;
    return { cwd, settingsPath };
  }

  private async startProcess(): Promise<void> {
    const { cwd, settingsPath } = await this.ensureWorkspace();
    const env: NodeJS.ProcessEnv = {};
    for (const name of [
      "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "SystemRoot", "WINDIR", "COMSPEC",
      "USERNAME", "HOMEDRIVE", "HOMEPATH", "ProgramData", "ProgramFiles", "SystemDrive",
    ]) {
      if (process.env[name]) env[name] = process.env[name];
    }
    env.Path = join(env.SystemRoot ?? "C:\\Windows", "System32");

    const targetModel = this.activeModel;
    const child = spawn(this.executable, [
      "--agent", AGENT,
      "--settings", settingsPath,
      "--model", targetModel,
      "--effort", effortForModel(targetModel),
      "--disable-slash-commands",
      "--input-format", "stream-json",
      "--output-format", "stream-json",
      "--print-timeout", "140s",
    ], { cwd, env, windowsHide: true, shell: false, stdio: "pipe" });

    this.child = child;
    this.buffer = "";
    child.stdin.on("error", () => {});
    child.stderr.resume();
    child.stdout.setEncoding("utf8");

    await new Promise<void>((resolveInit, rejectInit) => {
      let initialized = false;
      const initTimer = setTimeout(() => {
        if (!initialized) {
          this.resetProcess();
          rejectInit(new Error("AGY MCP session timed out during startup."));
        }
      }, 45_000);

      child.on("error", (err) => {
        clearTimeout(initTimer);
        if (!initialized) rejectInit(err);
        this.clearDraining();
        this.pendingTurn?.reject(err);
        this.pendingTurn = undefined;
      });
      child.on("close", () => {
        clearTimeout(initTimer);
        if (!initialized) rejectInit(new Error("AGY MCP session closed before initialization."));
        this.clearDraining();
        if (this.pendingTurn) {
          this.pendingTurn.reject(new Error("AGY MCP session closed mid-turn."));
          this.pendingTurn = undefined;
        }
        if (this.child === child) {
          this.child = undefined;
          this.readyPromise = undefined;
        }
      });

      child.stdout.on("data", (chunk: string) => {
        this.buffer += chunk;
        const lines = this.buffer.split("\n");
        this.buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          let frame: Record<string, unknown>;
          try { frame = JSON.parse(line) as Record<string, unknown>; }
          catch { continue; }
          if (!initialized) {
            if (frame.event === "init") {
              try {
                const parsed = initSchema.parse(frame.init);
                if (resolve(parsed.cwd).toLowerCase() !== resolve(cwd).toLowerCase() || parsed.model !== targetModel) {
                  throw new Error("Unexpected AGY workspace");
                }
                initialized = true;
                clearTimeout(initTimer);
                resolveInit();
              } catch (err) {
                clearTimeout(initTimer);
                this.resetProcess();
                rejectInit(err instanceof Error ? err : new Error("Invalid AGY init frame"));
              }
            }
            continue;
          }
          if (frame.event === "step_update") {
            if (this.pendingTurn && this.pendingTurn.ttftMs === undefined) {
              this.pendingTurn.ttftMs = Date.now() - this.pendingTurn.sentAt;
            }
            const step = frame.step_update as { step_type?: string; state?: string; tool_name?: string } | undefined;
            if (step?.step_type === "agent_response" && step.state === "DONE" && this.pendingTurn) {
              this.pendingTurn.agentResponseSteps++;
            }
            if (step?.step_type === "tool" && step.state !== "ACTIVE" && this.pendingTurn) {
              this.pendingTurn.toolCalls++;
              if (step.tool_name && this.pendingTurn.toolNames.length < 16) this.pendingTurn.toolNames.push(step.tool_name);
              this.pendingTurn.onProgress?.(`Running ${step.tool_name ?? "tool"}`);
              // Host-level agent-loop termination guard to prevent runaway multi-step loops.
              if (this.pendingTurn.toolCalls > this.maxAgentSteps) {
                const runaway = this.pendingTurn;
                this.pendingTurn = undefined;
                this.resetProcess();
                this.turnsCompleted = 0;
                this.recycleCount++;
                this.nextTurnRecycled = true;
                this.warmup();
                runaway.reject(new Error(`AGY MCP turn exceeded host step budget (${this.maxAgentSteps} tool steps).`));
                return;
              }
            }
          } else if (frame.event === "result") {
            const parsed = resultSchema.safeParse(frame.result);
            // Background drain completion for an early-completed turn
            if (this.drainingTurn && !this.pendingTurn) {
              this.clearDraining();
              if (parsed.success && parsed.data.usage) {
                const raw = parsed.data.usage;
                this.lastUsage = {
                  total: raw.total_tokens,
                  input: raw.input_tokens ?? this.lastUsage.input,
                  output: raw.output_tokens ?? this.lastUsage.output,
                  thinking: raw.thinking_tokens ?? this.lastUsage.thinking,
                  cacheRead: raw.cache_read_tokens ?? this.lastUsage.cacheRead,
                };
                if (raw.total_tokens > this.recycleThresholdTokens) {
                  this.recycle();
                }
              }
              continue;
            }
            if (!this.pendingTurn) continue;
            const pending = this.pendingTurn;
            this.pendingTurn = undefined;
            if (!parsed.success) {
              pending.reject(new Error("AGY MCP turn returned an error result."));
            } else {
              const raw = parsed.data.usage;
              const deltaTotal = raw ? Math.max(0, raw.total_tokens - this.lastUsage.total) : undefined;
              const deltaInput = raw?.input_tokens !== undefined ? Math.max(0, raw.input_tokens - this.lastUsage.input) : undefined;
              const deltaOutput = raw?.output_tokens !== undefined ? Math.max(0, raw.output_tokens - this.lastUsage.output) : undefined;
              const deltaThinking = raw?.thinking_tokens !== undefined ? Math.max(0, raw.thinking_tokens - this.lastUsage.thinking) : undefined;
              const deltaCached = raw?.cache_read_tokens !== undefined ? Math.max(0, raw.cache_read_tokens - this.lastUsage.cacheRead) : undefined;
              if (raw) {
                this.lastUsage = {
                  total: raw.total_tokens,
                  input: raw.input_tokens ?? this.lastUsage.input,
                  output: raw.output_tokens ?? this.lastUsage.output,
                  thinking: raw.thinking_tokens ?? this.lastUsage.thinking,
                  cacheRead: raw.cache_read_tokens ?? this.lastUsage.cacheRead,
                };
              }
              // Each completed tool call triggers an additional remote inference round beyond the final reply.
              const remoteRounds = Math.max(1, pending.agentResponseSteps, pending.toolCalls + 1);
              const result: McpTurnResult = {
                response: parsed.data.response,
                tokens: deltaTotal,
                inputTokens: deltaInput,
                outputTokens: deltaOutput,
                reasoningTokens: deltaThinking,
                cachedTokens: deltaCached,
                remoteInferenceRounds: remoteRounds,
                toolCalls: pending.toolCalls,
                toolNames: pending.toolNames,
                warm: pending.warm,
                recycledBeforeTurn: pending.recycledBeforeTurn,
                earlyCompleted: false,
                agyInitMs: pending.agyInitMs,
                ttftMs: pending.ttftMs,
                inferenceMs: Date.now() - pending.sentAt,
                model: this.activeModel,
              };
              pending.resolve(result);
              if ((raw?.total_tokens ?? 0) > this.recycleThresholdTokens) {
                this.recycle();
              }
            }
          }
        }
      });
    });
  }

  /** Recycle the persistent MCP process cleanly (e.g. after context bloat or a failed turn). */
  recycle(): void {
    if (this.closed || this.pendingTurn || this.drainingTurn) return;
    this.resetProcess();
    this.turnsCompleted = 0;
    this.recycleCount++;
    this.nextTurnRecycled = true;
    this.warmup();
  }

  private resetProcess() {
    const child = this.child;
    this.child = undefined;
    this.readyPromise = undefined;
    this.buffer = "";
    this.lastUsage = { total: 0, input: 0, output: 0, thinking: 0, cacheRead: 0 };
    if (child && !child.killed) {
      try { child.kill(); } catch { /* ignore */ }
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    this.clearDraining();
    this.pendingTurn?.reject(new Error("Session closed"));
    this.pendingTurn = undefined;
    this.resetProcess();
    if (this.cwd) {
      const dir = this.cwd;
      this.cwd = undefined;
      this.settingsPath = undefined;
      await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    }
  }
}

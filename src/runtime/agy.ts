import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { z } from "zod";
import { lessonBeatSchema, type Usage } from "../shared/contracts.js";
import type { AgentRuntime, TutorAnswer, TutorRequest } from "./agent-runtime.js";
import { lessonTools } from "./tools.js";

const BYTE_LIMIT = 512 * 1024;
const initSchema = z.object({
  cwd: z.string(),
  tools: z.array(z.string()),
  permission_mode: z.literal("request-review"),
  agent: z.literal("axiom-tutor"),
});
const finalSchema = z.object({
  status: z.string(),
  response: z.string().optional(),
  error: z.string().optional(),
  usage: z.object({
    input_tokens: z.number().int().nonnegative().optional(),
    output_tokens: z.number().int().nonnegative().optional(),
  }).optional(),
});
const frameSchema = z.object({
  event: z.string(),
  init: z.unknown().optional(),
  step_update: z.object({ step_type: z.string().optional(), text_delta: z.string().optional() }).optional(),
  result: z.unknown().optional(),
});

export function validateAgyInit(input: unknown, expectedDirectory: string) {
  const init = initSchema.safeParse(input);
  const normalize = (path: string) => resolve(path).trimEnd().toLowerCase();
  if (!init.success || normalize(init.data.cwd) !== normalize(expectedDirectory)) {
    throw new Error("AGY did not confirm the isolated AXIOM tutor configuration.");
  }
  if (init.data.tools.length) {
    throw new Error("AGY reported tools outside the AXIOM lesson boundary. No student message was sent.");
  }
}

function buildPrompt({ message, recent, scene }: TutorRequest) {
  return [
    "You are AXIOM's tutor for the area parallel axis theorem. Only propose a declarative lesson beat.",
    "Use plain text. Put one short explanation in text and one diagnostic question in prompt. Set misconception to an empty string unless the learner's own words give evidence of a specific misconception. If there is evidence, explain it and change the relevant scene focus or view.",
    "Compose a rectangular section in XY only for a relevant question. x is horizontal and x-parallel offsets lie on y. y-parallel offsets lie on x. Signed offset positions the axis. Use metres. Teach I = Ic + Ad² with perpendicular d and m⁴ area moments. Distinguish mass moments and rotated axes.",
    "Quote a numeric engineering result only if it is already present in the supplied computed scene. The desktop computes new results after accepting a scene. Keep the current scene by returning null when it adds nothing.",
    "Scene tools available through AXIOM after your response: " + JSON.stringify(lessonTools),
    "Student context (JSON data): " + JSON.stringify({
      recent: recent.slice(-6), scene, latest: message,
    }),
  ].join("\n");
}

const settings = {
  agentMode: "plan",
  toolPermission: "request-review",
  allowNonWorkspaceAccess: false,
  permissions: {
    allow: [],
    ask: [],
    deny: [
      "command(*)", "unsandboxed(*)", "read_file(*)", "write_file(*)",
      "read_url(*)", "execute_url(*)", "mcp(*)",
    ],
  },
};

export class AgyRuntime implements AgentRuntime {
  readonly provider = "agy";
  private profile?: Promise<{ cwd: string; config: string; env: NodeJS.ProcessEnv }>;

  constructor(private readonly dataDir: string, private readonly executable: string) {}

  async generate(request: TutorRequest): Promise<TutorAnswer> {
    request.signal.throwIfAborted();
    if (!isAbsolute(this.executable) || basename(this.executable).toLowerCase() !== "agy.exe") {
      throw new Error("Set AXIOM_AGY_PATH to the absolute path of the official agy.exe.");
    }
    this.profile ??= this.prepareProfile().catch(error => {
      this.profile = undefined;
      throw error;
    });
    const profile = await this.profile;
    request.signal.throwIfAborted();

    const child = spawn(this.executable, [
      "--agent", "axiom-tutor", "--settings", profile.config, "--mode", "plan",
      "--disable-slash-commands", "--input-format", "stream-json", "--output-format", "stream-json",
      "--print-timeout", "50s", "--json-schema", JSON.stringify(z.toJSONSchema(lessonBeatSchema)),
    ], { cwd: profile.cwd, env: profile.env, windowsHide: true, shell: false, stdio: "pipe" });
    let spawnError: NodeJS.ErrnoException | undefined;
    child.on("error", (error: NodeJS.ErrnoException) => { spawnError = error; });
    child.stdin.on("error", () => { /* Child shutdown also closes its input pipe. */ });
    child.stderr.resume();
    const closed = new Promise<number | null>(done => child.once("close", done));
    const stop = () => { child.kill(); };
    const timer = setTimeout(stop, 60_000);
    timer.unref();
    request.signal.addEventListener("abort", stop, { once: true });
    if (request.signal.aborted) stop();

    let bytes = 0;
    let buffer = "";
    let started = false;
    let answer: TutorAnswer | undefined;
    const utf8 = new StringDecoder("utf8");
    try {
      for await (const data of child.stdout) {
        request.signal.throwIfAborted();
        bytes += data.length;
        if (bytes > BYTE_LIMIT) throw new Error("AGY exceeded the response limit.");
        buffer += utf8.write(data);
        let newline: number;
        while ((newline = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line) continue;
          const frame = frameSchema.parse(JSON.parse(line));
          if (frame.event === "init" && !started) {
            validateAgyInit(frame.init, profile.cwd);
            child.stdin.end(JSON.stringify({ event: "user", message: { content: buildPrompt(request) } }) + "\n");
            started = true;
          } else if (started && frame.event === "step_update") {
            if (frame.step_update?.step_type === "tool") {
              throw new Error("AGY attempted a tool outside the AXIOM lesson boundary.");
            }
            if (frame.step_update?.text_delta) request.onProgress();
          } else if (started && frame.event === "result") {
            const result = finalSchema.parse(frame.result);
            if (result.status !== "SUCCESS" || !result.response) {
              throw new Error("AGY did not finish the lesson. Check authentication and quota for the dedicated tutor profile.");
            }
            let usage: Usage | undefined;
            if (result.usage) {
              usage = { inputTokens: result.usage.input_tokens, outputTokens: result.usage.output_tokens };
            }
            answer = { beat: lessonBeatSchema.parse(JSON.parse(result.response)), usage };
          }
        }
      }
      request.signal.throwIfAborted();
      const code = await closed;
      if (spawnError?.code === "ENOENT") throw new Error("AGY was not found. Set AXIOM_AGY_PATH to the official agy.exe.");
      if (code !== 0 || !answer) throw new Error("AGY closed before returning a valid lesson. Check the isolated tutor profile.");
      return answer;
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof z.ZodError) {
        throw new Error("AGY returned an invalid lesson or stream frame.");
      }
      throw error;
    } finally {
      clearTimeout(timer);
      request.signal.removeEventListener("abort", stop);
      stop();
      await closed;
    }
  }

  private async prepareProfile() {
    const root = join(this.dataDir, "agy-tutor");
    const cwd = join(root, "workspace");
    const profile = join(root, "profile");
    const roaming = join(root, "roaming");
    const local = join(root, "local");
    const temp = join(root, "temp");
    const agents = join(cwd, ".agents", "agents");
    const gemini = join(profile, ".gemini", "config");
    await Promise.all([agents, gemini, roaming, local, temp].map(path => mkdir(path, { recursive: true })));
    const config = join(root, "settings.json");
    await Promise.all([
      writeFile(config, JSON.stringify(settings), "utf8"),
      writeFile(join(gemini, "mcp_config.json"), JSON.stringify({ mcpServers: {} }), "utf8"),
      writeFile(join(agents, "axiom-tutor.md"), [
        "---", "name: axiom-tutor", "description: Declarative spatial tutor",
        "mainAgent: true", "subagent: false", "tools: []", "inheritMcp: false",
        "inheritCustomizations: false", "excludeDefaultComponents: true", "commandExecutionPolicy: off", "---",
        "Return a structured AXIOM lesson beat. Use the supplied scene and student context.",
      ].join("\n"), "utf8"),
    ]);
    const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
    const env: NodeJS.ProcessEnv = {
      USERPROFILE: profile, APPDATA: roaming, LOCALAPPDATA: local, TEMP: temp, TMP: temp,
      SystemRoot: systemRoot, WINDIR: systemRoot, COMSPEC: join(systemRoot, "System32", "cmd.exe"),
      Path: join(systemRoot, "System32"),
    };
    return { cwd, config, env };
  }
}

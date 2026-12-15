import { AI_MODEL_ID_PATTERN, type AgyModelInfo } from "../shared/learner-coach.js";
import { AXIOM_THEMES, OUTPUT_STYLE_IDS, OUTPUT_STYLE_LIST, THEME_LIST, type OutputTextStyle, type ThemeId } from "./themes.js";

export interface SlashCommandDef {
  name: string;
  aliases: string[];
  usage: string;
  description: string;
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  { name: "/home", aliases: ["/globe", "/clear"], usage: "/home", description: "Return to the pulsing AXIOM globe" },
  { name: "/model", aliases: ["/m", "/ai"], usage: "/model <name>", description: "Switch live AGY AI model (e.g. hydrogen, neon, sonnet, opus)" },
  { name: "/settings", aliases: ["/config"], usage: "/settings", description: "Open AXIOM Settings (themes, model, audio, 3D quality)" },
  { name: "/theme", aliases: ["/color"], usage: "/theme <palette>", description: "Switch visual theme and color palette" },
  { name: "/style", aliases: ["/output", "/caption"], usage: "/style <hud|subtitle|draggable|editorial>", description: "Switch AI output text style" },
  { name: "/help", aliases: ["/commands", "/?"], usage: "/help", description: "Show all AXIOM slash commands" },
  { name: "/sound", aliases: ["/mute"], usage: "/sound", description: "Toggle ambient soundscape & sound FX" },
  { name: "/replay", aliases: ["/play"], usage: "/replay", description: "Replay the current 3D physics animation" },
  { name: "/undo", aliases: ["/back"], usage: "/undo", description: "Undo the last scene edit locally" },
  { name: "/reset", aliases: ["/fit"], usage: "/reset", description: "Reset camera angle and reframe the 3D scene" },
  { name: "/snapshot", aliases: ["/save"], usage: "/snapshot <name>", description: "Save a named checkpoint of the current scene" },
  { name: "/restore", aliases: ["/load"], usage: "/restore <name>", description: "Restore a previously saved snapshot" },
  { name: "/source", aliases: ["/figure"], usage: "/source", description: "Toggle attached problem figure comparison card" },
  { name: "/fullscreen", aliases: ["/fs"], usage: "/fullscreen", description: "Toggle fullscreen display mode" },
];

export type ParsedSlashCommand =
  | { kind: "home" }
  | { kind: "model"; query: string }
  | { kind: "settings" }
  | { kind: "help" }
  | { kind: "sound" }
  | { kind: "replay" }
  | { kind: "undo" }
  | { kind: "reset" }
  | { kind: "source" }
  | { kind: "fullscreen" }
  | { kind: "theme"; themeId?: ThemeId; rawArg: string }
  | { kind: "style"; styleId?: OutputTextStyle; rawArg: string }
  | { kind: "snapshot"; name: string }
  | { kind: "restore"; name: string }
  | { kind: "unknown"; raw: string };

export function parseSlashCommand(input: string): ParsedSlashCommand | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith("/")) return null;
  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const arg = parts.slice(1).join(" ").trim();

  if (cmd === "/home" || cmd === "/globe" || cmd === "/clear") return { kind: "home" };
  if (cmd === "/model" || cmd === "/m" || cmd === "/ai") return { kind: "model", query: arg };
  if (cmd === "/settings" || cmd === "/config") return { kind: "settings" };
  if (cmd === "/help" || cmd === "/commands" || cmd === "/?") return { kind: "help" };
  if (cmd === "/sound" || cmd === "/mute") return { kind: "sound" };
  if (cmd === "/replay" || cmd === "/play") return { kind: "replay" };
  if (cmd === "/undo" || cmd === "/back") return { kind: "undo" };
  if (cmd === "/reset" || cmd === "/fit") return { kind: "reset" };
  if (cmd === "/source" || cmd === "/figure") return { kind: "source" };
  if (cmd === "/fullscreen" || cmd === "/fs") return { kind: "fullscreen" };
  if (cmd === "/theme" || cmd === "/color") {
    const key = arg.toLowerCase();
    const matched = (Object.hasOwn(AXIOM_THEMES,key) ? key : THEME_LIST.find(t => t.name.toLowerCase().startsWith(key))?.id) as ThemeId | undefined;
    return { kind: "theme", themeId: arg ? matched : undefined, rawArg: arg };
  }
  if (cmd === "/style" || cmd === "/output" || cmd === "/caption") {
    const key = arg.toLowerCase();
    const matched = (OUTPUT_STYLE_IDS.has(key as OutputTextStyle)
      ? key
      : OUTPUT_STYLE_LIST.find(s => s.name.toLowerCase().includes(key))?.id) as OutputTextStyle | undefined;
    return { kind: "style", styleId: arg ? matched : undefined, rawArg: arg };
  }
  if (cmd === "/snapshot" || cmd === "/save") return { kind: "snapshot", name: arg };
  if (cmd === "/restore" || cmd === "/load") return { kind: "restore", name: arg };
  return { kind: "unknown", raw: cmd };
}

export function resolveAiModel(query: string, models: readonly AgyModelInfo[]): AgyModelInfo | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const exact = models.find(m => m.id.toLowerCase() === q || m.label.toLowerCase() === q);
  if (exact) return exact;
  const tokens = q.split(/[\s_-]+/).filter(Boolean);
  // Prefer "-low" variant when user types a short family name like "hydrogen" or "sonnet"
  const tokenMatches = models.filter(m => {
    const hay = `${m.id} ${m.label}`.toLowerCase();
    return tokens.every(t => hay.includes(t));
  });
  if (tokenMatches.length) {
    return tokenMatches.find(m => m.id.toLowerCase().endsWith("-low")) ?? tokenMatches[0];
  }
  if (AI_MODEL_ID_PATTERN.test(query.trim())) {
    return { id: query.trim(), label: query.trim() };
  }
  return undefined;
}

export function formatModelBadge(modelId: string, models: readonly AgyModelInfo[]): string {
  const found = models.find(m => m.id === modelId);
  if (found) {
    return found.label.replace(/^Gemini 4 /i, "").replace(/^Claude /i, "");
  }
  return modelId;
}

export function suggestSlashCommands(input: string, models: readonly AgyModelInfo[] = []): SlashCommandDef[] {
  const raw = input.trimStart();
  if (!raw.startsWith("/")) return [];
  const lower = raw.toLowerCase();
  // Live model picker when typing "/model " or "/m " or "/ai "
  const modelMatch = /^\/(?:model|m|ai)\s+(.*)$/i.exec(raw);
  if (modelMatch && models.length) {
    const filter = modelMatch[1].trim().toLowerCase();
    const tokens = filter ? filter.split(/[\s_-]+/).filter(Boolean) : [];
    const matching = models.filter(m => {
      if (!tokens.length) return true;
      const hay = `${m.id} ${m.label}`.toLowerCase();
      return tokens.every(t => hay.includes(t));
    });
    return matching.slice(0, 8).map(m => ({
      name: `/model ${m.id}`,
      aliases: [],
      usage: `/model ${m.id}`,
      description: m.label,
    }));
  }
  const token = lower.split(/\s+/)[0];
  return SLASH_COMMANDS.filter(c =>
    c.name.startsWith(token) || c.aliases.some(a => a.startsWith(token)),
  ).slice(0, 8);
}

import { AI_MODEL_ID_PATTERN, DEFAULT_AI_MODEL } from "../shared/learner-coach.js";

export type ThemeId = "cyan" | "emerald" | "obsidian" | "aurora" | "blueprint" | "rose" | "ember" | "pearl" | "lime" | "twilight";
export type OutputTextStyle = "hud" | "subtitle" | "draggable" | "editorial";
export type QualityPreset = "performance" | "balanced" | "high";
export type ReasoningEffort = "low" | "medium" | "high";
export type UnitSystem = "SI" | "Imperial";

export interface OutputStyleInfo {
  id: OutputTextStyle;
  name: string;
  tagline: string;
}

export const OUTPUT_STYLE_LIST: OutputStyleInfo[] = [
  { id: "hud", name: "Spatial HUD", tagline: "Frosted glass telemetry card · Recommended" },
  { id: "subtitle", name: "Cinematic Subtitle", tagline: "Borderless centered film caption" },
  { id: "draggable", name: "Draggable Insight", tagline: "Movable & dockable glass card + copy" },
  { id: "editorial", name: "Editorial Rail", tagline: "Minimalist left-rail textbook note" },
];

export const OUTPUT_STYLE_IDS = new Set<OutputTextStyle>(OUTPUT_STYLE_LIST.map(s => s.id));

export interface AxiomTheme {
  id: ThemeId;
  name: string;
  tagline: string;
  teal: string;
  amber: string;
  muted: string;
  bgDeep: string;
  bgMid: string;
  horizonBg: number;
  horizonTint: readonly [number, number, number];
  globeDeep: readonly [number, number, number];
  globeBright: readonly [number, number, number];
  globeAccent: readonly [number, number, number];
}

export const AXIOM_THEMES: Record<ThemeId, AxiomTheme> = {
  cyan: {
    id: "cyan",
    name: "Cyan Abyss",
    tagline: "Signature deep navy & electric cyan",
    teal: "#83f2df",
    amber: "#ffba80",
    muted: "#91aab7",
    bgDeep: "#050d19",
    bgMid: "#081529",
    horizonBg: 0x061220,
    horizonTint: [1.0, 1.0, 1.0],
    globeDeep: [0.13, 0.57, 0.95],
    globeBright: [0.29, 1.0, 0.85],
    globeAccent: [1.0, 0.58, 0.30],
  },
  emerald: {
    id: "emerald",
    name: "Emerald Observatory",
    tagline: "Luminous emerald-teal mystery glow",
    teal: "#68f7b0",
    amber: "#ffd27a",
    muted: "#8bb3a1",
    bgDeep: "#040d09",
    bgMid: "#061d14",
    horizonBg: 0x051911,
    horizonTint: [0.62, 1.22, 0.72],
    globeDeep: [0.06, 0.58, 0.36],
    globeBright: [0.24, 1.0, 0.62],
    globeAccent: [1.0, 0.78, 0.32],
  },
  obsidian: {
    id: "obsidian",
    name: "Obsidian Gold",
    tagline: "Dark obsidian & warm brass precision",
    teal: "#f7cb72",
    amber: "#ff8c5a",
    muted: "#b0a28d",
    bgDeep: "#090705",
    bgMid: "#19130a",
    horizonBg: 0x120d07,
    horizonTint: [1.32, 0.88, 0.44],
    globeDeep: [0.68, 0.42, 0.12],
    globeBright: [1.0, 0.82, 0.38],
    globeAccent: [1.0, 0.46, 0.24],
  },
  aurora: {
    id: "aurora",
    name: "Aurora Violet",
    tagline: "Cosmic indigo & ultraviolet aurora",
    teal: "#c59bff",
    amber: "#ff87d4",
    muted: "#a095b8",
    bgDeep: "#080614",
    bgMid: "#150c2b",
    horizonBg: 0x0d0820,
    horizonTint: [1.14, 0.74, 1.38],
    globeDeep: [0.46, 0.22, 0.94],
    globeBright: [0.80, 0.54, 1.0],
    globeAccent: [0.28, 0.96, 0.92],
  },
  blueprint: {
    id: "blueprint",
    name: "Blueprint Cobalt",
    tagline: "Architectural cobalt & silver lines",
    teal: "#82c8ff",
    amber: "#ffd87a",
    muted: "#8ea8c7",
    bgDeep: "#040b18",
    bgMid: "#0a1d3e",
    horizonBg: 0x07152f,
    horizonTint: [0.76, 0.90, 1.38],
    globeDeep: [0.12, 0.38, 0.96],
    globeBright: [0.48, 0.82, 1.0],
    globeAccent: [1.0, 0.86, 0.46],
  },
  rose: {
    id: "rose", name: "Rose Quartz", tagline: "Rose light & pale gold",
    teal: "#ff99bd", amber: "#ffe38f", muted: "#be9faf",
    bgDeep: "#100810", bgMid: "#2c1121", horizonBg: 0x100810,
    horizonTint: [1,1,1], globeDeep: [0.83,0.17,0.43], globeBright: [1,0.59,0.78], globeAccent: [1,0.84,0.38],
  },
  ember: {
    id: "ember", name: "Ember Forge", tagline: "Copper & glacial blue",
    teal: "#ffac70", amber: "#79e8ff", muted: "#c5a997",
    bgDeep: "#100806", bgMid: "#2a130c", horizonBg: 0x100806,
    horizonTint: [1,1,1], globeDeep: [0.85,0.26,0.09], globeBright: [1,0.69,0.37], globeAccent: [0.35,0.88,1],
  },
  pearl: {
    id: "pearl", name: "Lunar Pearl", tagline: "Silver mist & soft lavender",
    teal: "#ecf5ff", amber: "#c2a5ff", muted: "#a9b2c1",
    bgDeep: "#090c11", bgMid: "#19212c", horizonBg: 0x090c11,
    horizonTint: [1,1,1], globeDeep: [0.41,0.5,0.64], globeBright: [0.94,0.98,1], globeAccent: [0.72,0.48,1],
  },
  lime: {
    id: "lime", name: "Lichen", tagline: "Chartreuse & sunlit clay",
    teal: "#d2fa80", amber: "#ffaa76", muted: "#afb997",
    bgDeep: "#080e06", bgMid: "#17220b", horizonBg: 0x080e06,
    horizonTint: [1,1,1], globeDeep: [0.29,0.61,0.08], globeBright: [0.82,0.99,0.39], globeAccent: [1,0.48,0.23],
  },
  twilight: {
    id: "twilight", name: "Twilight", tagline: "Periwinkle & apricot",
    teal: "#a5acff", amber: "#ffb982", muted: "#aca9cc",
    bgDeep: "#09091a", bgMid: "#191740", horizonBg: 0x09091a,
    horizonTint: [1,1,1], globeDeep: [0.22,0.22,0.89], globeBright: [0.66,0.69,1], globeAccent: [1,0.61,0.35],
  },
};

export const THEME_LIST: AxiomTheme[] = Object.values(AXIOM_THEMES);

export interface AxiomSettings {
  model: "axiom" | "ayala";
  theme: ThemeId;
  outputStyle: OutputTextStyle;
  soundEnabled: boolean;
  ambientVolume: number;
  sfxVolume: number;
  quality: QualityPreset;
  shadows: boolean;
  livingHorizon: boolean;
  showAxes: boolean;
  reasoningEffort: ReasoningEffort;
  unitSystem: UnitSystem;
  aiModel: string;
}

export const DEFAULT_SETTINGS: AxiomSettings = {
  model: "axiom",
  theme: "cyan",
  outputStyle: "hud",
  soundEnabled: true,
  ambientVolume: 0.65,
  sfxVolume: 0.85,
  quality: "balanced",
  shadows: true,
  livingHorizon: true,
  showAxes: true,
  reasoningEffort: "low",
  unitSystem: "SI",
  aiModel: DEFAULT_AI_MODEL,
};

const SETTINGS_KEY = "axiom-settings-v1";

export function loadSettings(): AxiomSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS,soundEnabled:localStorage.getItem("axiom-sound")!=="muted" };
    const parsed = JSON.parse(raw) as Partial<AxiomSettings>;
    return {
      model: parsed.model === "ayala" ? "ayala" : "axiom",
      theme: parsed.theme && Object.hasOwn(AXIOM_THEMES,parsed.theme) ? parsed.theme : DEFAULT_SETTINGS.theme,
      outputStyle: parsed.outputStyle && OUTPUT_STYLE_IDS.has(parsed.outputStyle) ? parsed.outputStyle : DEFAULT_SETTINGS.outputStyle,
      soundEnabled: typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
      ambientVolume: typeof parsed.ambientVolume === "number" ? Math.max(0, Math.min(1, parsed.ambientVolume)) : DEFAULT_SETTINGS.ambientVolume,
      sfxVolume: typeof parsed.sfxVolume === "number" ? Math.max(0, Math.min(1, parsed.sfxVolume)) : DEFAULT_SETTINGS.sfxVolume,
      quality: parsed.quality === "performance" || parsed.quality === "balanced" || parsed.quality === "high" ? parsed.quality : DEFAULT_SETTINGS.quality,
      shadows: typeof parsed.shadows === "boolean" ? parsed.shadows : DEFAULT_SETTINGS.shadows,
      livingHorizon: typeof parsed.livingHorizon === "boolean" ? parsed.livingHorizon : DEFAULT_SETTINGS.livingHorizon,
      showAxes: typeof parsed.showAxes === "boolean" ? parsed.showAxes : DEFAULT_SETTINGS.showAxes,
      reasoningEffort: parsed.reasoningEffort === "low" || parsed.reasoningEffort === "medium" || parsed.reasoningEffort === "high" ? parsed.reasoningEffort : DEFAULT_SETTINGS.reasoningEffort,
      unitSystem: parsed.unitSystem === "SI" || parsed.unitSystem === "Imperial" ? parsed.unitSystem : DEFAULT_SETTINGS.unitSystem,
      aiModel: typeof parsed.aiModel === "string" && AI_MODEL_ID_PATTERN.test(parsed.aiModel) ? parsed.aiModel : DEFAULT_SETTINGS.aiModel,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AxiomSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch { /* ignore */ }
}

export function applyCssTheme(theme: AxiomTheme): void {
  const doc = (globalThis as {
    document?: { documentElement: { style: { setProperty(k: string, v: string): void }; dataset: Record<string, string> } };
  }).document;
  if (!doc) return;
  const root = doc.documentElement;
  root.style.setProperty("--teal", theme.teal);
  root.style.setProperty("--amber", theme.amber);
  root.style.setProperty("--muted", theme.muted);
  root.style.setProperty("--bg-deep", theme.bgDeep);
  root.style.setProperty("--bg-mid", theme.bgMid);
  root.dataset.theme = theme.id;
}

export type TeachingStrategy =
  | "intuitive-3d"
  | "cutaway-section"
  | "2d-diagram-fbd"
  | "step-by-step-derivation";

export type ExplanationDepth = "intuitive" | "balanced" | "rigorous";
export type MasteryLevel = "exploring" | "struggling" | "developing" | "confident";
export type CeleDomain = "MSTE" | "HGE" | "PSAD" | "general";

const STRATEGY_ORDER: TeachingStrategy[] = [
  "intuitive-3d",
  "cutaway-section",
  "2d-diagram-fbd",
  "step-by-step-derivation",
];

const STRATEGY_GUIDANCE: Record<TeachingStrategy, string> = {
  "intuitive-3d": "Use a clean 3D spatial view showing physical cause and effect with an intuitive visual analogy.",
  "cutaway-section": "Switch to a cutaway or isolated cross-section view so the student can see internal mechanics clearly.",
  "2d-diagram-fbd": "Switch to an uncluttered 2D engineering diagram / free-body diagram with explicit force vectors and dimensions.",
  "step-by-step-derivation": "Use linked floating equation steps (model.steps with why, unitsCheck, termLinks, and optional cue per stage) paired with highlighted geometry and a live adjustable slider.",
};

const CONFUSION_PATTERN = /\b(still don'?t understand|don'?t get it|do not understand|confused|makes no sense|explain differently|another way|still unclear|lost me|doesn'?t make sense|simpler explanation|i'?m lost)\b/i;
const DEEPER_PATTERN = /\b(derive|derivation|prove|proof|mathematically|go deeper|exact formula|show the math|from first principles)\b/i;
const ANALOGY_PATTERN = /\b(analogy|real life|plain english|intuitively|like i'?m|simple terms|everyday example)\b/i;
const MISCONCEPTION_PATTERN = /\b(i thought|doesn'?t it|isn'?t it|wait,?\s+(?:doesn'?t|isn'?t|why isn'?t|shouldn'?t)|aren'?t they|wouldn'?t heavier)\b/i;
const MASTERY_PATTERN = /\b(oh i see|got it|makes sense now|that'?s clear|now i understand|aha|understood)\b/i;
const DIAGNOSTIC_PATTERN = /\b(quiz me|test me|check my understanding|give me a practice|diagnostic question)\b/i;

const TOPIC_RULES: Array<{ concept: string; domain: CeleDomain; pattern: RegExp }> = [
  { concept: "beam-bending", domain: "PSAD", pattern: /\b(beam|bending|shear|moment|cantilever|deflection|neutral axis)\b/i },
  { concept: "mohr-stress", domain: "PSAD", pattern: /\b(mohr|principal stress|plane stress|torsion|shaft|buckling|column)\b/i },
  { concept: "truss-frames", domain: "PSAD", pattern: /\b(truss|frame|arch|portal|joint|rigid|triangle)\b/i },
  { concept: "open-channel", domain: "HGE", pattern: /\b(weir|sluice|hydraulic jump|venturi|bernoulli|channel|supercritical|subcritical)\b/i },
  { concept: "hydrostatics-buoyancy", domain: "HGE", pattern: /\b(hydrostatic|buoyancy|metacenter|floating|dam|tank|uplift|pressure)\b/i },
  { concept: "geotech-earth", domain: "HGE", pattern: /\b(rankine|retaining wall|soil|seepage|earth pressure|surcharge|footing|foundation)\b/i },
  { concept: "surveying-curves", domain: "MSTE", pattern: /\b(traverse|circular curve|vertical curve|superelevation|tangent|chord|grade|slope)\b/i },
  { concept: "calculus-mechanics", domain: "MSTE", pattern: /\b(integral|riemann|derivative|vector|lever|centroid|moment of inertia|parallel axis)\b/i },
];

export interface TopicMastery {
  concept: string;
  domain: CeleDomain;
  turns: number;
  confusions: number;
  mastery: MasteryLevel;
  lastStrategy: TeachingStrategy;
  misconceptions: string[];
}

export interface PedagogyState {
  strategy: TeachingStrategy;
  depth: ExplanationDepth;
  confusionStreak: number;
  activeConcept: string;
  notes: string[];
  topics: TopicMastery[];
}

export interface PedagogyObservation {
  shifted: boolean;
  strategy: TeachingStrategy;
  depth: ExplanationDepth;
  concept: string;
  domain: CeleDomain;
  signal: "confusion" | "misconception" | "deeper" | "analogy" | "mastery" | "diagnostic" | "normal";
  hint?: string;
}

export function classifyTopic(question: string): { concept: string; domain: CeleDomain } {
  for (const rule of TOPIC_RULES) {
    if (rule.pattern.test(question)) return { concept: rule.concept, domain: rule.domain };
  }
  return { concept: "general", domain: "general" };
}

export class PedagogyTracker {
  private strategy: TeachingStrategy = "intuitive-3d";
  private depth: ExplanationDepth = "balanced";
  private confusionStreak = 0;
  private activeConcept = "general";
  private notes: string[] = [];
  private topics = new Map<string, TopicMastery>();

  private touchTopic(concept: string, domain: CeleDomain): TopicMastery {
    const existing = this.topics.get(concept);
    if (existing) {
      existing.turns++;
      return existing;
    }
    const created: TopicMastery = {
      concept,
      domain,
      turns: 1,
      confusions: 0,
      mastery: "exploring",
      lastStrategy: this.strategy,
      misconceptions: [],
    };
    this.topics.set(concept, created);
    if (this.topics.size > 24) {
      const oldest = this.topics.keys().next().value;
      if (oldest) this.topics.delete(oldest);
    }
    return created;
  }

  observeQuestion(question: string): PedagogyObservation {
    const trimmed = question.trim();
    const detected = classifyTopic(trimmed);
    const concept = detected.concept === "general" && this.activeConcept !== "general" &&
      (CONFUSION_PATTERN.test(trimmed) || MASTERY_PATTERN.test(trimmed) || DEEPER_PATTERN.test(trimmed) || ANALOGY_PATTERN.test(trimmed) || DIAGNOSTIC_PATTERN.test(trimmed))
      ? this.activeConcept
      : detected.concept;
    const domain = concept === this.activeConcept && this.topics.has(concept)
      ? this.topics.get(concept)!.domain
      : detected.domain;
    this.activeConcept = concept;
    const topic = this.touchTopic(concept, domain);

    if (CONFUSION_PATTERN.test(trimmed)) {
      this.confusionStreak++;
      topic.confusions++;
      topic.mastery = "struggling";
      const idx = STRATEGY_ORDER.indexOf(this.strategy);
      const next = STRATEGY_ORDER[(idx + 1) % STRATEGY_ORDER.length];
      const prev = this.strategy;
      this.strategy = next;
      this.depth = "intuitive";
      topic.lastStrategy = next;
      this.recordNote(`Confusion on ${concept} ("${trimmed.slice(0, 50)}") → ${prev} to ${next}`);
      return {
        shifted: true, strategy: next, depth: this.depth, concept, domain, signal: "confusion",
        hint: `Adaptive pedagogy: learner signaled confusion on ${concept} (streak ${this.confusionStreak}). Switch representation from ${prev} to ${next}. ${STRATEGY_GUIDANCE[next]} Reveal one relationship at a time and include an interactive slider so they can test cause and effect.`,
      };
    }

    if (MISCONCEPTION_PATTERN.test(trimmed)) {
      const snippet = trimmed.slice(0, 90);
      if (!topic.misconceptions.includes(snippet)) {
        topic.misconceptions = [...topic.misconceptions, snippet].slice(-6);
      }
      topic.mastery = topic.confusions > 0 ? "struggling" : "developing";
      this.recordNote(`Possible misconception on ${concept}: "${snippet.slice(0, 60)}"`);
      return {
        shifted: false, strategy: this.strategy, depth: this.depth, concept, domain, signal: "misconception",
        hint: `Adaptive pedagogy: learner voiced a possible misconception ("${snippet}"). Address it gently and directly by building a visual counter-experiment (with a live slider or side-by-side comparison) that lets the learner see why the physics behaves as it does.`,
      };
    }

    if (DEEPER_PATTERN.test(trimmed)) {
      const prev = this.strategy;
      this.strategy = "step-by-step-derivation";
      this.depth = "rigorous";
      this.confusionStreak = 0;
      topic.lastStrategy = this.strategy;
      if (topic.mastery === "exploring") topic.mastery = "developing";
      this.recordNote(`Deeper derivation requested on ${concept}`);
      return {
        shifted: prev !== this.strategy, strategy: this.strategy, depth: this.depth, concept, domain, signal: "deeper",
        hint: `Adaptive pedagogy: learner requested rigorous mathematical derivation on ${concept}. ${STRATEGY_GUIDANCE["step-by-step-derivation"]}`,
      };
    }

    if (ANALOGY_PATTERN.test(trimmed)) {
      const prev = this.strategy;
      this.strategy = "intuitive-3d";
      this.depth = "intuitive";
      topic.lastStrategy = this.strategy;
      this.recordNote(`Intuitive analogy requested on ${concept}`);
      return {
        shifted: prev !== this.strategy, strategy: this.strategy, depth: this.depth, concept, domain, signal: "analogy",
        hint: `Adaptive pedagogy: learner requested an intuitive physical analogy for ${concept}. ${STRATEGY_GUIDANCE["intuitive-3d"]}`,
      };
    }

    if (DIAGNOSTIC_PATTERN.test(trimmed)) {
      this.confusionStreak = 0;
      return {
        shifted: false, strategy: this.strategy, depth: this.depth, concept, domain, signal: "diagnostic",
        hint: `Adaptive pedagogy: learner requested a diagnostic check on ${concept}. Build an interactive 3D scenario with a slider/handle and ask one short conceptual prediction question in text that they can verify by moving the control.`,
      };
    }

    if (MASTERY_PATTERN.test(trimmed)) {
      this.confusionStreak = 0;
      topic.mastery = topic.turns >= 2 ? "confident" : "developing";
      this.recordNote(`Learner confirmed understanding on ${concept} (${topic.mastery})`);
      return {
        shifted: false, strategy: this.strategy, depth: "balanced", concept, domain, signal: "mastery",
        hint: `Adaptive pedagogy: learner confirmed understanding on ${concept} (mastery=${topic.mastery}). Reinforce concisely and optionally suggest one quick interactive what-if check.`,
      };
    }

    if (this.confusionStreak > 0) this.confusionStreak = 0;
    if (topic.turns >= 3 && topic.confusions === 0 && topic.mastery === "exploring") {
      topic.mastery = "developing";
    }
    topic.lastStrategy = this.strategy;
    return { shifted: false, strategy: this.strategy, depth: this.depth, concept, domain, signal: "normal" };
  }

  resetTopic() {
    this.strategy = "intuitive-3d";
    this.depth = "balanced";
    this.confusionStreak = 0;
  }

  recordNote(note: string) {
    const clean = note.trim().slice(0, 140);
    if (!clean) return;
    this.notes = [...this.notes, clean].slice(-12);
  }

  snapshot(): PedagogyState {
    return {
      strategy: this.strategy,
      depth: this.depth,
      confusionStreak: this.confusionStreak,
      activeConcept: this.activeConcept,
      notes: this.notes.slice(),
      topics: Array.from(this.topics.values()).map(t => ({ ...t, misconceptions: t.misconceptions.slice() })),
    };
  }

  restore(raw: unknown) {
    if (!raw || typeof raw !== "object") return;
    const data = raw as Partial<PedagogyState>;
    if (typeof data.strategy === "string" && STRATEGY_ORDER.includes(data.strategy as TeachingStrategy)) {
      this.strategy = data.strategy as TeachingStrategy;
    }
    if (data.depth === "intuitive" || data.depth === "balanced" || data.depth === "rigorous") {
      this.depth = data.depth;
    }
    if (typeof data.confusionStreak === "number" && Number.isInteger(data.confusionStreak) && data.confusionStreak >= 0) {
      this.confusionStreak = Math.min(20, data.confusionStreak);
    }
    if (typeof data.activeConcept === "string" && data.activeConcept.length <= 40) {
      this.activeConcept = data.activeConcept;
    }
    if (Array.isArray(data.notes)) {
      this.notes = data.notes.filter((n): n is string => typeof n === "string").map(n => n.slice(0, 140)).slice(-12);
    }
    if (Array.isArray(data.topics)) {
      this.topics.clear();
      for (const item of data.topics.slice(-24)) {
        if (!item || typeof item !== "object") continue;
        const t = item as Partial<TopicMastery>;
        if (typeof t.concept !== "string" || !t.concept) continue;
        const domain: CeleDomain = t.domain === "MSTE" || t.domain === "HGE" || t.domain === "PSAD" ? t.domain : "general";
        const mastery: MasteryLevel = t.mastery === "struggling" || t.mastery === "developing" || t.mastery === "confident" ? t.mastery : "exploring";
        const lastStrategy: TeachingStrategy = typeof t.lastStrategy === "string" && STRATEGY_ORDER.includes(t.lastStrategy as TeachingStrategy)
          ? t.lastStrategy as TeachingStrategy
          : "intuitive-3d";
        this.topics.set(t.concept.slice(0, 40), {
          concept: t.concept.slice(0, 40),
          domain,
          turns: typeof t.turns === "number" && t.turns >= 0 ? Math.min(999, Math.floor(t.turns)) : 1,
          confusions: typeof t.confusions === "number" && t.confusions >= 0 ? Math.min(999, Math.floor(t.confusions)) : 0,
          mastery,
          lastStrategy,
          misconceptions: Array.isArray(t.misconceptions)
            ? t.misconceptions.filter((m): m is string => typeof m === "string").map(m => m.slice(0, 120)).slice(-6)
            : [],
        });
      }
    }
  }
}

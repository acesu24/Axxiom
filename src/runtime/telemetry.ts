export interface InferenceRoundMetric {
  round: number;
  kind: "initial" | "tool" | "retry" | "mcp";
  cause: string;
  inferenceMs: number;
  ttftMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cachedTokens?: number;
  totalTokens?: number;
  remoteInferenceRounds?: number;
  warm?: boolean;
}

export interface TurnTelemetry {
  turnId: string;
  mode: "cold-json" | "warm-json" | "native-mcp" | "local";
  model?: string;
  startedAt: number;
  agyInitMs: number;
  ttftMs?: number;
  modelInferenceMs: number;
  toolDiscoveryMs: number;
  mcpTransportMs: number;
  toolExecMs: number;
  scriptExecMs: number;
  geometryBuildMs: number;
  validationMs: number;
  previewRenderMs: number;
  screenshotMs: number;
  retryMs: number;
  timeToFirstVisualMs?: number;
  firstVerifiedPresentMs?: number;
  timeToFinalVerifiedMs?: number;
  totalTurnMs?: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  cachedTokens?: number;
  totalTokens: number;
  toolDefinitionBytes?: number;
  toolDefinitionEstTokens?: number;
  toolResponseBytes?: number;
  toolResponseEstTokens?: number;
  remoteInferenceRounds: number;
  mcpCallCount: number;
  execAttempts?: number;
  earlyCompleted?: boolean;
  recycledBeforeTurn?: boolean;
  rounds: InferenceRoundMetric[];
  status: "pending" | "presented" | "verbal" | "failed" | "cancelled";
  failureReason?: string;
}

export interface PercentileSummary {
  count: number;
  passed: number;
  failureRate: number;
  p50Ms: number;
  p95Ms: number;
  meanMs: number;
  p50Tokens: number;
  meanTokens: number;
  meanRounds: number;
}

export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(1));
}

export function summarizeTelemetry(records: readonly TurnTelemetry[]): PercentileSummary {
  const count = records.length;
  const passed = records.filter(r => r.status === "presented" || r.status === "verbal").length;
  const durations = records
    .map(r => r.timeToFinalVerifiedMs ?? r.totalTurnMs ?? 0)
    .filter(v => v > 0);
  const tokens = records.map(r => r.totalTokens).filter(v => v > 0);
  const meanMs = durations.length ? Number((durations.reduce((s, v) => s + v, 0) / durations.length).toFixed(1)) : 0;
  const meanTokens = tokens.length ? Math.round(tokens.reduce((s, v) => s + v, 0) / tokens.length) : 0;
  const meanRounds = count
    ? Number((records.reduce((s, r) => s + (r.remoteInferenceRounds || r.rounds.length), 0) / count).toFixed(2))
    : 0;
  return {
    count,
    passed,
    failureRate: count ? Number(((count - passed) / count).toFixed(3)) : 0,
    p50Ms: percentile(durations, 50),
    p95Ms: percentile(durations, 95),
    meanMs,
    p50Tokens: percentile(tokens, 50),
    meanTokens,
    meanRounds,
  };
}

export class TurnTimer {
  readonly data: TurnTelemetry;
  private readonly startMs = Date.now();

  constructor(turnId: string, mode: TurnTelemetry["mode"], model?: string) {
    this.data = {
      turnId,
      mode,
      ...(model ? { model } : {}),
      startedAt: this.startMs,
      agyInitMs: 0,
      modelInferenceMs: 0,
      toolDiscoveryMs: 0,
      mcpTransportMs: 0,
      toolExecMs: 0,
      scriptExecMs: 0,
      geometryBuildMs: 0,
      validationMs: 0,
      previewRenderMs: 0,
      screenshotMs: 0,
      retryMs: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      remoteInferenceRounds: 0,
      mcpCallCount: 0,
      rounds: [],
      status: "pending",
    };
  }

  addRound(round: InferenceRoundMetric): void {
    this.data.rounds.push(round);
    this.data.modelInferenceMs += round.inferenceMs;
    this.data.remoteInferenceRounds += round.remoteInferenceRounds ?? 1;
    if (this.data.ttftMs === undefined && round.ttftMs !== undefined) {
      this.data.ttftMs = round.ttftMs;
    }
    if (round.kind === "retry") this.data.retryMs += round.inferenceMs;
    this.data.inputTokens += round.inputTokens ?? 0;
    this.data.outputTokens += round.outputTokens ?? 0;
    if (round.reasoningTokens !== undefined) {
      this.data.reasoningTokens = (this.data.reasoningTokens ?? 0) + round.reasoningTokens;
    }
    if (round.cachedTokens !== undefined) {
      this.data.cachedTokens = (this.data.cachedTokens ?? 0) + round.cachedTokens;
    }
    this.data.totalTokens += round.totalTokens ?? ((round.inputTokens ?? 0) + (round.outputTokens ?? 0));
  }

  markFirstVisual(): void {
    if (this.data.timeToFirstVisualMs === undefined) {
      this.data.timeToFirstVisualMs = Date.now() - this.startMs;
    }
  }

  markFirstVerifiedPresent(atMs = Date.now()): void {
    if (this.data.firstVerifiedPresentMs === undefined) {
      this.data.firstVerifiedPresentMs = Math.max(0, atMs - this.startMs);
    }
  }

  finish(status: Exclude<TurnTelemetry["status"], "pending">, failureReason?: string): TurnTelemetry {
    this.data.status = status;
    if (failureReason) this.data.failureReason = failureReason.slice(0, 320);
    const elapsed = Date.now() - this.startMs;
    this.data.totalTurnMs = elapsed;
    if (status === "presented" || status === "verbal") {
      this.data.timeToFinalVerifiedMs = this.data.firstVerifiedPresentMs ?? elapsed;
      if (this.data.timeToFirstVisualMs === undefined) this.data.timeToFirstVisualMs = this.data.timeToFinalVerifiedMs;
      if (this.data.firstVerifiedPresentMs === undefined && status === "presented") {
        this.data.firstVerifiedPresentMs = elapsed;
      }
    }
    return this.data;
  }
}

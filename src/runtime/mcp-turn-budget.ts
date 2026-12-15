export interface McpTurnStats {
  turnId: string;
  execAttempts: number;
  maxExecAttempts: number;
  mcpCalls: number;
  maxMcpCalls: number;
  toolResponseBytes: number;
  retryMs: number;
  firstExecStartedAt?: number;
  lastAttemptEndedAt?: number;
  firstVerifiedPresentAt?: number;
  presentedRevision?: number;
}

export interface McpTurnBudgetOptions {
  maxExecAttempts?: number;
  maxMcpCalls?: number;
}

export interface McpCallGate {
  allowed: boolean;
  attempt: number;
  maxAttempts: number;
  mcpCalls: number;
  maxMcpCalls: number;
  reason?: string;
}

/**
 * Shared turn-scoped runtime state across all pooled McpServer instances.
 * Enforces per-turn execution retry caps, overall MCP call caps, and records
 * exact tool-definition and tool-response overhead plus first verified presentation timing.
 */
export class McpTurnTracker {
  readonly maxExecAttempts: number;
  readonly maxMcpCalls: number;
  private readonly turns = new Map<string, McpTurnStats>();
  private readonly listeners = new Map<string, Array<(revision: number, atMs: number) => void>>();
  private _toolDefinitionBytes = 0;

  constructor(options: McpTurnBudgetOptions = {}) {
    this.maxExecAttempts = Math.max(1, Math.min(8, options.maxExecAttempts ?? 3));
    this.maxMcpCalls = Math.max(2, Math.min(20, options.maxMcpCalls ?? 6));
  }

  get toolDefinitionBytes(): number {
    return this._toolDefinitionBytes;
  }

  recordToolsListBytes(bytes: number): void {
    if (Number.isFinite(bytes) && bytes > 0) {
      this._toolDefinitionBytes = bytes;
    }
  }

  private getOrCreate(turnId: string): McpTurnStats {
    let entry = this.turns.get(turnId);
    if (!entry) {
      if (this.turns.size >= 32) {
        const oldest = this.turns.keys().next().value;
        if (oldest !== undefined) {
          this.turns.delete(oldest);
          this.listeners.delete(oldest);
        }
      }
      entry = {
        turnId,
        execAttempts: 0,
        maxExecAttempts: this.maxExecAttempts,
        mcpCalls: 0,
        maxMcpCalls: this.maxMcpCalls,
        toolResponseBytes: 0,
        retryMs: 0,
      };
      this.turns.set(turnId, entry);
    }
    return entry;
  }

  beginCall(turnId: string | undefined, toolName: string, countsAsExecAttempt = false): McpCallGate {
    if (!turnId) {
      return {
        allowed: true,
        attempt: countsAsExecAttempt ? 1 : 0,
        maxAttempts: this.maxExecAttempts,
        mcpCalls: 1,
        maxMcpCalls: this.maxMcpCalls,
      };
    }
    const entry = this.getOrCreate(turnId);
    if (entry.mcpCalls >= entry.maxMcpCalls) {
      return {
        allowed: false,
        attempt: entry.execAttempts,
        maxAttempts: entry.maxExecAttempts,
        mcpCalls: entry.mcpCalls,
        maxMcpCalls: entry.maxMcpCalls,
        reason: `MCP tool call budget exceeded (${entry.maxMcpCalls} max calls per turn). Stop and summarize concisely.`,
      };
    }
    if (countsAsExecAttempt && entry.execAttempts >= entry.maxExecAttempts) {
      return {
        allowed: false,
        attempt: entry.execAttempts,
        maxAttempts: entry.maxExecAttempts,
        mcpCalls: entry.mcpCalls,
        maxMcpCalls: entry.maxMcpCalls,
        reason: `Execution attempt budget exceeded (${entry.maxExecAttempts} max attempts per turn). Stop and report the blocker.`,
      };
    }
    entry.mcpCalls++;
    if (countsAsExecAttempt) {
      entry.execAttempts++;
      const now = Date.now();
      if (entry.firstExecStartedAt === undefined) {
        entry.firstExecStartedAt = now;
      } else if (entry.lastAttemptEndedAt !== undefined) {
        entry.retryMs += Math.max(0, now - entry.lastAttemptEndedAt);
      }
    }
    return {
      allowed: true,
      attempt: entry.execAttempts,
      maxAttempts: entry.maxExecAttempts,
      mcpCalls: entry.mcpCalls,
      maxMcpCalls: entry.maxMcpCalls,
    };
  }

  endExecAttempt(turnId: string | undefined, attemptDurationMs: number): void {
    if (!turnId) return;
    const entry = this.turns.get(turnId);
    if (!entry) return;
    if (entry.execAttempts > 1 && Number.isFinite(attemptDurationMs) && attemptDurationMs > 0) {
      entry.retryMs += attemptDurationMs;
    }
    entry.lastAttemptEndedAt = Date.now();
  }

  recordResponseBytes(turnId: string | undefined, bytes: number): void {
    if (!turnId || !Number.isFinite(bytes) || bytes <= 0) return;
    const entry = this.getOrCreate(turnId);
    entry.toolResponseBytes += bytes;
  }

  markPresented(turnId: string | undefined, revision: number): void {
    if (!turnId) return;
    const entry = this.getOrCreate(turnId);
    const now = Date.now();
    if (entry.firstVerifiedPresentAt === undefined) {
      entry.firstVerifiedPresentAt = now;
      entry.presentedRevision = revision;
    }
    const cbs = this.listeners.get(turnId);
    if (cbs?.length) {
      this.listeners.delete(turnId);
      for (const cb of cbs) {
        try { cb(revision, now); } catch { /* ignore */ }
      }
    }
  }

  onPresented(turnId: string, cb: (revision: number, atMs: number) => void): () => void {
    const existing = this.turns.get(turnId);
    if (existing?.firstVerifiedPresentAt !== undefined && existing.presentedRevision !== undefined) {
      cb(existing.presentedRevision, existing.firstVerifiedPresentAt);
      return () => {};
    }
    const list = this.listeners.get(turnId) ?? [];
    list.push(cb);
    this.listeners.set(turnId, list);
    return () => {
      const cur = this.listeners.get(turnId);
      if (!cur) return;
      const next = cur.filter(fn => fn !== cb);
      if (next.length) this.listeners.set(turnId, next);
      else this.listeners.delete(turnId);
    };
  }

  snapshot(turnId: string): (McpTurnStats & { toolDefinitionBytes: number }) | undefined {
    const entry = this.turns.get(turnId);
    if (!entry) return undefined;
    return { ...entry, toolDefinitionBytes: this._toolDefinitionBytes };
  }
}

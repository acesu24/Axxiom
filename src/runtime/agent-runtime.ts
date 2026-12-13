import type { LessonBeat, SceneView, SessionView, Usage } from "../shared/contracts.js";

export interface RecentTurn {
  student: string;
  tutor: string;
}

export interface TutorRequest {
  message: string;
  scene: SceneView | null;
  recent: readonly RecentTurn[];
  signal: AbortSignal;
  onProgress: () => void;
}

export interface TutorAnswer {
  beat: LessonBeat;
  usage?: Usage;
}

export interface AgentRuntime {
  readonly provider: SessionView["provider"];
  generate(request: TutorRequest): Promise<TutorAnswer>;
}

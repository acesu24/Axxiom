import { setTimeout } from "node:timers/promises";
import type { SceneSpec } from "../shared/contracts.js";
import type { AgentRuntime, TutorAnswer, TutorRequest } from "./agent-runtime.js";

const initial: SceneSpec = {
  schemaVersion: 1,
  section: { widthM: 0.6, heightM: 0.4, distanceM: 0.2 },
  axis: "x",
  camera: "perspective",
  focus: "comparison",
  show: ["centroid", "offset", "distance", "equation"],
};

export class MockRuntime implements AgentRuntime {
  readonly provider = "mock";

  async generate({ message, scene, signal, onProgress }: TutorRequest): Promise<TutorAnswer> {
    await setTimeout(150, undefined, { signal });
    onProgress();
    await setTimeout(650, undefined, { signal });

    if (/linear|twice|doubl|multiply by 2/i.test(message)) {
      const section = scene?.section ?? initial.section;
      const distanceM = section.distanceM * 2;
      const canDouble = distanceM !== 0 && Math.abs(distanceM) <= 20;
      const claimsLinear = /\b(?:i think|i expect|it is|it will|is)\b.{0,60}\b(?:linear(?:ly)?|double|twice)\b/i.test(message)
        && !/\b(?:not|nonlinear|quadruple|four|square)\b|\?/i.test(message);
      return {
        beat: {
          headline: "What happens when you double d?",
          text: "The transfer term follows the square of the perpendicular distance. Doubling d multiplies Ad² by four. The centroidal term stays fixed because the section itself stays the same.",
          prompt: "If you halve d from here, what fraction of the transfer term remains?",
          misconception: claimsLinear ? "The transfer term grows linearly with distance." : "",
          scene: {
            ...initial,
            section: { ...section, distanceM: canDouble ? distanceM : section.distanceM },
            axis: scene?.axis ?? initial.axis,
            focus: "distance",
            camera: "front",
          },
        },
      };
    }

    return {
      beat: {
        headline: "Parallel axis theorem",
        text: "Start with the rectangle’s area moment about its centroidal axis. Shift to the parallel axis through the upper edge. The extra term is the area times the square of the perpendicular distance between the axes.",
        prompt: "What happens to the added term if you double the distance?",
        misconception: "",
        scene: initial,
      },
    };
  }
}

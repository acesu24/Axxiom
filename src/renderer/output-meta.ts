export type DockCorner = "bl" | "tl" | "tr" | "br";
export const DOCK_ORDER: readonly DockCorner[] = ["bl", "tl", "tr", "br"];
export const DOCK_LABELS: Record<DockCorner, string> = { bl: "BL", tl: "TL", tr: "TR", br: "BR" };

export function nextDockCorner(current: DockCorner): DockCorner {
  const idx = DOCK_ORDER.indexOf(current);
  return DOCK_ORDER[(idx + 1) % DOCK_ORDER.length];
}

export function clampCardPosition(
  x: number,
  y: number,
  cardWidth: number,
  cardHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 16,
): { x: number; y: number } {
  const maxX = Math.max(margin, viewportWidth - cardWidth - margin);
  const maxY = Math.max(margin, viewportHeight - cardHeight - margin);
  return {
    x: Math.round(Math.max(margin, Math.min(maxX, x))),
    y: Math.round(Math.max(margin, Math.min(maxY, y))),
  };
}

export function deriveEditorialKicker(text: string, topicHint?: string): string {
  const combined = `${topicHint ?? ""} ${text}`.toLowerCase();
  const domain =
    /\b(beam|bending|moment|shear|truss|column|buckl|mohr|stress|strain|centroid|inertia|cantilever|frame|deflection|slab|footing|rebar|concrete|steel|axial|torsion)\b/.test(combined)
      ? "PSAD"
      : /\b(weir|channel|hydraulic|hydrostatic|buoyanc|seepage|darcy|rankine|soil|earth pressure|retaining|fluid|flow|bernoulli|orifice|pipe|head loss|manning|froude|consolidation|slope)\b/.test(combined)
        ? "HGE"
        : /\b(survey|traverse|bearing|azimuth|curve|grade|station|superelevation|sight distance|matrix|integral|derivative|vector|geometry|trigonomet|probabilit|earthwork|contour)\b/.test(combined)
          ? "MSTE"
          : "AXIOM";

  const concepts: Array<[RegExp, string]> = [
    [/\b(bend|flexur)/, "BENDING"],
    [/\b(shear|moment diagram)/, "SHEAR & MOMENT"],
    [/\b(truss|joint|method of sections)/, "TRUSS ANALYSIS"],
    [/\b(mohr|principal stress)/, "MOHR'S CIRCLE"],
    [/\b(buckl|euler|column)/, "BUCKLING"],
    [/\b(inertia|parallel axis|centroid)/, "SECTION PROPERTIES"],
    [/\b(weir|spillway|crest)/, "WEIR FLOW"],
    [/\b(hydrostatic|pressure prism|gate)/, "HYDROSTATICS"],
    [/\b(rankine|retaining|earth pressure)/, "EARTH PRESSURE"],
    [/\b(seepage|flow net|darcy)/, "SEEPAGE"],
    [/\b(curve|superelevation|sight distance)/, "HIGHWAY GEOMETRY"],
    [/\b(traverse|azimuth|bearing|survey)/, "SURVEYING"],
    [/\b(torsion|twist)/, "TORSION"],
    [/\b(deflect|elastic curve)/, "DEFLECTION"],
  ];
  for (const [pattern, label] of concepts) {
    if (pattern.test(combined)) return `${domain} · ${label}`;
  }
  return `${domain} · EXPLANATION`;
}

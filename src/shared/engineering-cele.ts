import { z } from "zod";

const G = 9.81; // Standard gravitational acceleration (m/s²)
const GAMMA_WATER = 9.81; // Standard unit weight of water (kN/m³)
const round = (v: number) => Number(v.toFixed(6));

export const celeInputSchema = z.discriminatedUnion("domain", [
  z.strictObject({
    domain: z.literal("weir"),
    kind: z.enum(["rectangular", "triangular"]),
    headM: z.number().positive().max(100),
    cd: z.number().positive().max(1.2).default(0.62),
    crestLengthM: z.number().positive().max(500).optional(),
    notchAngleDeg: z.number().positive().max(150).optional(),
    g: z.number().positive().max(30).default(G),
  }),
  z.strictObject({
    domain: z.literal("hydrostatic"),
    widthM: z.number().positive().max(500),
    heightM: z.number().positive().max(500),
    topDepthM: z.number().min(0).max(500).default(0),
    inclinationDeg: z.number().positive().max(90).default(90),
    gammaKNPerM3: z.number().positive().max(200).default(GAMMA_WATER),
  }),
  z.strictObject({
    domain: z.literal("rankine"),
    heightM: z.number().positive().max(100),
    gammaKNPerM3: z.number().positive().max(40),
    phiDeg: z.number().min(0).max(60),
    surchargeKPa: z.number().min(0).max(500).default(0),
  }),
  z.strictObject({
    domain: z.literal("mohr"),
    sigmaXMPa: z.number().min(-1e5).max(1e5),
    sigmaYMPa: z.number().min(-1e5).max(1e5),
    tauXYMPa: z.number().min(-1e5).max(1e5),
    thetaDeg: z.number().min(-360).max(360).default(0),
  }),
  z.strictObject({
    domain: z.literal("truss2d"),
    nodes: z.array(z.strictObject({
      id: z.string().min(1).max(20),
      xM: z.number().min(-1000).max(1000),
      yM: z.number().min(-1000).max(1000),
      support: z.enum(["free", "pin", "rollerX", "rollerY"]).default("free"),
      fxKN: z.number().min(-1e5).max(1e5).default(0),
      fyKN: z.number().min(-1e5).max(1e5).default(0),
    })).min(3).max(24),
    members: z.array(z.strictObject({
      id: z.string().min(1).max(20),
      from: z.string().min(1).max(20),
      to: z.string().min(1).max(20),
    })).min(3).max(48),
  }),
  z.strictObject({
    domain: z.literal("vertical_curve"),
    g1Percent: z.number().min(-25).max(25),
    g2Percent: z.number().min(-25).max(25),
    lengthM: z.number().positive().max(5000),
    pviStationM: z.number().min(-1e6).max(1e6).default(0),
    pviElevationM: z.number().min(-1e4).max(1e5).default(100),
  }),
  z.strictObject({
    domain: z.literal("horizontal_curve"),
    radiusM: z.number().positive().max(1e5),
    deflectionDeg: z.number().positive().max(179),
    piStationM: z.number().min(-1e6).max(1e6).default(0),
  }),
]);

export type CeleInput = z.infer<typeof celeInputSchema>;

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    if (Math.abs(M[pivot][col]) < 1e-10) {
      throw new Error("Truss is unstable, indeterminate, or has a mechanism (singular equilibrium matrix).");
    }
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];
    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (Math.abs(factor) < 1e-14) continue;
      for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
    }
  }
  return M.map(row => row[n]);
}

export function solveCele(raw: unknown) {
  const input = celeInputSchema.parse(raw);

  switch (input.domain) {
    case "weir": {
      if (input.kind === "rectangular") {
        const b = input.crestLengthM;
        if (!b) throw new Error("Rectangular weir requires crestLengthM > 0.");
        const q = (2 / 3) * input.cd * b * Math.sqrt(2 * input.g) * Math.pow(input.headM, 1.5);
        return {
          domain: "weir" as const,
          kind: "rectangular" as const,
          dischargeM3PerS: round(q),
          unitDischargeM2PerS: round(q / b),
          headM: input.headM,
          assumptions: [
            `Sharp-crested rectangular weir, Francis/suppressed form Q = (2/3)·Cd·b·√(2g)·H^(3/2)`,
            `Cd = ${input.cd}, g = ${input.g} m/s², negligible approach velocity`,
          ],
        };
      }
      const thetaDeg = input.notchAngleDeg ?? 90;
      const halfRad = ((thetaDeg / 2) * Math.PI) / 180;
      const q = (8 / 15) * input.cd * Math.tan(halfRad) * Math.sqrt(2 * input.g) * Math.pow(input.headM, 2.5);
      return {
        domain: "weir" as const,
        kind: "triangular" as const,
        notchAngleDeg: thetaDeg,
        dischargeM3PerS: round(q),
        headM: input.headM,
        assumptions: [
          `Sharp-crested V-notch weir Q = (8/15)·Cd·tan(θ/2)·√(2g)·H^(5/2)`,
          `θ = ${thetaDeg}°, Cd = ${input.cd}, g = ${input.g} m/s²`,
        ],
      };
    }

    case "hydrostatic": {
      const sinT = Math.sin((input.inclinationDeg * Math.PI) / 180);
      const areaM2 = input.widthM * input.heightM;
      const ycM = input.topDepthM / sinT + input.heightM / 2;
      const hcM = ycM * sinT;
      const icM4 = (input.widthM * Math.pow(input.heightM, 3)) / 12;
      const ypM = ycM + icM4 / (ycM * areaM2);
      const hpM = ypM * sinT;
      const totalForceKN = input.gammaKNPerM3 * hcM * areaM2;
      const topPressureKPa = input.gammaKNPerM3 * input.topDepthM;
      const bottomPressureKPa = input.gammaKNPerM3 * (input.topDepthM + input.heightM * sinT);
      return {
        domain: "hydrostatic" as const,
        areaM2: round(areaM2),
        centroidDepthM: round(hcM),
        centerOfPressureDepthM: round(hpM),
        centerOfPressureSlantM: round(ypM),
        topPressureKPa: round(topPressureKPa),
        bottomPressureKPa: round(bottomPressureKPa),
        totalForceKN: round(totalForceKN),
        assumptions: [
          `Incompressible static fluid, γ = ${input.gammaKNPerM3} kN/m³`,
          `Rectangular plane gate (${input.widthM} m × ${input.heightM} m) at ${input.inclinationDeg}° to horizontal`,
        ],
      };
    }

    case "rankine": {
      const phiRad = (input.phiDeg * Math.PI) / 180;
      const ka = Math.pow(Math.tan(Math.PI / 4 - phiRad / 2), 2);
      const kp = Math.pow(Math.tan(Math.PI / 4 + phiRad / 2), 2);
      const soilActiveKNPerM = 0.5 * ka * input.gammaKNPerM3 * input.heightM * input.heightM;
      const surchargeActiveKNPerM = ka * input.surchargeKPa * input.heightM;
      const totalActiveKNPerM = soilActiveKNPerM + surchargeActiveKNPerM;
      const resultantHeightFromBaseM = totalActiveKNPerM > 0
        ? (soilActiveKNPerM * (input.heightM / 3) + surchargeActiveKNPerM * (input.heightM / 2)) / totalActiveKNPerM
        : input.heightM / 3;
      const passiveKNPerM = 0.5 * kp * input.gammaKNPerM3 * input.heightM * input.heightM + kp * input.surchargeKPa * input.heightM;
      return {
        domain: "rankine" as const,
        ka: round(ka),
        kp: round(kp),
        baseActivePressureKPa: round(ka * (input.gammaKNPerM3 * input.heightM + input.surchargeKPa)),
        totalActiveForceKNPerM: round(totalActiveKNPerM),
        resultantHeightFromBaseM: round(resultantHeightFromBaseM),
        overturningMomentKNmPerM: round(totalActiveKNPerM * resultantHeightFromBaseM),
        totalPassiveForceKNPerM: round(passiveKNPerM),
        assumptions: [
          `Rankine cohesionless backfill (c = 0), smooth vertical wall, horizontal ground`,
          `γ = ${input.gammaKNPerM3} kN/m³, φ = ${input.phiDeg}°, q = ${input.surchargeKPa} kPa`,
        ],
      };
    }

    case "mohr": {
      const avg = (input.sigmaXMPa + input.sigmaYMPa) / 2;
      const dx = (input.sigmaXMPa - input.sigmaYMPa) / 2;
      const radius = Math.hypot(dx, input.tauXYMPa);
      const sigma1 = avg + radius;
      const sigma2 = avg - radius;
      const principalAngleDeg = (0.5 * Math.atan2(2 * input.tauXYMPa, input.sigmaXMPa - input.sigmaYMPa) * 180) / Math.PI;
      const twoTheta = (2 * input.thetaDeg * Math.PI) / 180;
      const sigmaTheta = avg + dx * Math.cos(twoTheta) + input.tauXYMPa * Math.sin(twoTheta);
      const tauTheta = -dx * Math.sin(twoTheta) + input.tauXYMPa * Math.cos(twoTheta);
      const circlePoints: [number, number][] = Array.from({ length: 37 }, (_, i) => {
        const a = (i / 36) * Math.PI * 2;
        return [round(avg + radius * Math.cos(a)), round(radius * Math.sin(a))];
      });
      return {
        domain: "mohr" as const,
        centerMPa: round(avg),
        radiusMPa: round(radius),
        sigma1MPa: round(sigma1),
        sigma2MPa: round(sigma2),
        tauMaxMPa: round(radius),
        principalAngleDeg: round(principalAngleDeg),
        atTheta: {
          thetaDeg: input.thetaDeg,
          sigmaMPa: round(sigmaTheta),
          tauMPa: round(tauTheta),
        },
        circlePoints,
        assumptions: [
          `2D plane stress transformation; tension positive, counterclockwise θ positive`,
        ],
      };
    }

    case "truss2d": {
      const nodeIndex = new Map(input.nodes.map((n, i) => [n.id, i]));
      if (nodeIndex.size !== input.nodes.length) throw new Error("Duplicate truss node ID.");
      const memberIds = new Set<string>();
      for (const m of input.members) {
        if (memberIds.has(m.id)) throw new Error(`Duplicate truss member ID '${m.id}'.`);
        memberIds.add(m.id);
        if (!nodeIndex.has(m.from) || !nodeIndex.has(m.to) || m.from === m.to) {
          throw new Error(`Invalid member '${m.id}' endpoints.`);
        }
      }
      // Build unknowns: [member forces..., support reactions...]
      const reactionDefs: { nodeId: string; nodeIdx: number; axis: "x" | "y" }[] = [];
      input.nodes.forEach((n, idx) => {
        if (n.support === "pin") {
          reactionDefs.push({ nodeId: n.id, nodeIdx: idx, axis: "x" });
          reactionDefs.push({ nodeId: n.id, nodeIdx: idx, axis: "y" });
        } else if (n.support === "rollerX") {
          reactionDefs.push({ nodeId: n.id, nodeIdx: idx, axis: "y" });
        } else if (n.support === "rollerY") {
          reactionDefs.push({ nodeId: n.id, nodeIdx: idx, axis: "x" });
        }
      });
      const numEqs = input.nodes.length * 2;
      const numUnknowns = input.members.length + reactionDefs.length;
      if (numUnknowns !== numEqs) {
        throw new Error(`Determinate 2D truss requires m + r = 2j (got ${input.members.length} + ${reactionDefs.length} vs ${numEqs}).`);
      }

      const A: number[][] = Array.from({ length: numEqs }, () => Array(numUnknowns).fill(0));
      const b: number[] = Array(numEqs).fill(0);
      input.nodes.forEach((n, i) => {
        b[2 * i] = -n.fxKN;
        b[2 * i + 1] = -n.fyKN;
      });

      const lengths: number[] = [];
      input.members.forEach((m, col) => {
        const i = nodeIndex.get(m.from)!;
        const j = nodeIndex.get(m.to)!;
        const a = input.nodes[i];
        const c = input.nodes[j];
        const dx = c.xM - a.xM;
        const dy = c.yM - a.yM;
        const L = Math.hypot(dx, dy);
        if (L < 1e-6) throw new Error(`Zero-length member '${m.id}'.`);
        lengths.push(L);
        const ux = dx / L;
        const uy = dy / L;
        // Positive force = tension (pulls node i toward j, and node j toward i)
        A[2 * i][col] += ux;
        A[2 * i + 1][col] += uy;
        A[2 * j][col] -= ux;
        A[2 * j + 1][col] -= uy;
      });

      reactionDefs.forEach((r, k) => {
        const col = input.members.length + k;
        A[2 * r.nodeIdx + (r.axis === "y" ? 1 : 0)][col] = 1;
      });

      const sol = solveLinearSystem(A, b);
      const members = input.members.map((m, idx) => {
        const force = round(sol[idx]);
        const state = Math.abs(force) < 1e-5 ? "zero" as const : force > 0 ? "tension" as const : "compression" as const;
        return { id: m.id, from: m.from, to: m.to, lengthM: round(lengths[idx]), forceKN: force, state };
      });
      const reactions = reactionDefs.map((r, k) => ({
        nodeId: r.nodeId,
        axis: r.axis,
        forceKN: round(sol[input.members.length + k]),
      }));
      return {
        domain: "truss2d" as const,
        members,
        reactions,
        assumptions: [
          `Statically determinate 2D pin-jointed truss (m + r = 2j = ${numEqs}), loads applied at joints only`,
          `Positive member force = tension, negative = compression`,
        ],
      };
    }

    case "vertical_curve": {
      const g1 = input.g1Percent / 100;
      const g2 = input.g2Percent / 100;
      const L = input.lengthM;
      const r = (g2 - g1) / L; // rate of grade change per metre
      const pvcStationM = input.pviStationM - L / 2;
      const pvtStationM = input.pviStationM + L / 2;
      const pvcElevationM = input.pviElevationM - g1 * (L / 2);
      const pvtElevationM = input.pviElevationM + g2 * (L / 2);
      const elevAt = (x: number) => pvcElevationM + g1 * x + 0.5 * r * x * x;
      let turningPoint: { stationM: number; elevationM: number; kind: "crest" | "sag" } | undefined;
      if (Math.abs(r) > 1e-12) {
        const xTurn = -g1 / r;
        if (xTurn >= 0 && xTurn <= L) {
          turningPoint = {
            stationM: round(pvcStationM + xTurn),
            elevationM: round(elevAt(xTurn)),
            kind: r < 0 ? "crest" : "sag",
          };
        }
      }
      const points: [number, number][] = Array.from({ length: 17 }, (_, i) => {
        const x = (i / 16) * L;
        return [round(pvcStationM + x), round(elevAt(x))];
      });
      return {
        domain: "vertical_curve" as const,
        curveType: r < 0 ? "crest" as const : r > 0 ? "sag" as const : "straight" as const,
        pvcStationM: round(pvcStationM),
        pvcElevationM: round(pvcElevationM),
        pvtStationM: round(pvtStationM),
        pvtElevationM: round(pvtElevationM),
        midOffsetM: round(((g1 - g2) * L) / 8),
        ...(turningPoint && { turningPoint }),
        points,
        assumptions: [
          `Equal-tangent parabolic vertical curve, L = ${L} m, g1 = ${input.g1Percent}%, g2 = ${input.g2Percent}%`,
        ],
      };
    }

    case "horizontal_curve": {
      const I = (input.deflectionDeg * Math.PI) / 180;
      const R = input.radiusM;
      const tangentM = R * Math.tan(I / 2);
      const lengthM = R * I;
      const longChordM = 2 * R * Math.sin(I / 2);
      const externalM = R * (1 / Math.cos(I / 2) - 1);
      const middleOrdinateM = R * (1 - Math.cos(I / 2));
      const pcStationM = input.piStationM - tangentM;
      const ptStationM = pcStationM + lengthM;
      return {
        domain: "horizontal_curve" as const,
        radiusM: R,
        deflectionDeg: input.deflectionDeg,
        tangentM: round(tangentM),
        arcLengthM: round(lengthM),
        longChordM: round(longChordM),
        externalM: round(externalM),
        middleOrdinateM: round(middleOrdinateM),
        pcStationM: round(pcStationM),
        ptStationM: round(ptStationM),
        assumptions: [
          `Simple circular horizontal curve (arc definition), R = ${R} m, I = ${input.deflectionDeg}°`,
        ],
      };
    }
  }
}

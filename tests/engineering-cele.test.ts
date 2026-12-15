import test from "node:test";
import assert from "node:assert/strict";
import { solveCele } from "../src/shared/engineering-cele.js";

test("HGE weir solver matches closed-form rectangular and V-notch formulas", () => {
  const rect = solveCele({ domain: "weir", kind: "rectangular", headM: 0.5, crestLengthM: 2, cd: 0.62 });
  assert.equal(rect.domain, "weir");
  const expectedRect = (2 / 3) * 0.62 * 2 * Math.sqrt(2 * 9.81) * Math.pow(0.5, 1.5);
  assert.ok(Math.abs(rect.dischargeM3PerS - expectedRect) < 1e-5);

  const vnotch = solveCele({ domain: "weir", kind: "triangular", headM: 0.4, notchAngleDeg: 90, cd: 0.6 });
  assert.equal(vnotch.domain, "weir");
  const expectedV = (8 / 15) * 0.6 * Math.tan(Math.PI / 4) * Math.sqrt(2 * 9.81) * Math.pow(0.4, 2.5);
  assert.ok(Math.abs(vnotch.dischargeM3PerS - expectedV) < 1e-5);
});

test("HGE hydrostatic gate and Rankine earth pressure match textbook closed forms", () => {
  // Vertical 2m wide x 3m tall gate starting at free surface: hc = 1.5m, hp = 2.0m (2/3 H)
  const hydro = solveCele({ domain: "hydrostatic", widthM: 2, heightM: 3, topDepthM: 0, inclinationDeg: 90 });
  assert.equal(hydro.domain, "hydrostatic");
  assert.equal(hydro.centroidDepthM, 1.5);
  assert.equal(hydro.centerOfPressureDepthM, 2);
  assert.ok(Math.abs(hydro.totalForceKN - 9.81 * 1.5 * 6) < 1e-4);

  // Rankine with phi = 30 deg -> Ka = 1/3, Kp = 3
  const rankine = solveCele({ domain: "rankine", heightM: 6, gammaKNPerM3: 18, phiDeg: 30, surchargeKPa: 0 });
  assert.equal(rankine.domain, "rankine");
  assert.ok(Math.abs(rankine.ka - 1 / 3) < 1e-5);
  assert.ok(Math.abs(rankine.kp - 3) < 1e-5);
  assert.ok(Math.abs(rankine.totalActiveForceKNPerM - 0.5 * (1 / 3) * 18 * 36) < 1e-4);
  assert.equal(rankine.resultantHeightFromBaseM, 2);
});

test("PSAD Mohr circle and 2D determinate truss agree with analytical equilibrium", () => {
  // Classic 3-4-5 stress state: sigmaX=80, sigmaY=20, tauXY=40 -> center=50, R=50, sigma1=100, sigma2=0
  const mohr = solveCele({ domain: "mohr", sigmaXMPa: 80, sigmaYMPa: 20, tauXYMPa: 40 });
  assert.equal(mohr.domain, "mohr");
  assert.equal(mohr.centerMPa, 50);
  assert.equal(mohr.radiusMPa, 50);
  assert.equal(mohr.sigma1MPa, 100);
  assert.equal(mohr.sigma2MPa, 0);
  assert.equal(mohr.circlePoints.length, 37);

  // Symmetric equilateral-like triangular truss: A(0,0) pin, B(6,0) rollerX, C(3,4) with Fy = -80 kN
  // Reactions: Ay = +40 kN, By = +40 kN, Ax = 0
  // AC & BC have slope 4/3 (sin=0.8, cos=0.6): F_AC = F_BC = -40 / 0.8 = -50 kN (compression)
  // Bottom chord AB: F_AB = +50 * 0.6 = +30 kN (tension)
  const truss = solveCele({
    domain: "truss2d",
    nodes: [
      { id: "A", xM: 0, yM: 0, support: "pin" },
      { id: "B", xM: 6, yM: 0, support: "rollerX" },
      { id: "C", xM: 3, yM: 4, support: "free", fyKN: -80 },
    ],
    members: [
      { id: "AB", from: "A", to: "B" },
      { id: "AC", from: "A", to: "C" },
      { id: "BC", from: "B", to: "C" },
    ],
  });
  assert.equal(truss.domain, "truss2d");
  assert.equal(truss.members.find(m => m.id === "AB")?.forceKN, 30);
  assert.equal(truss.members.find(m => m.id === "AB")?.state, "tension");
  assert.equal(truss.members.find(m => m.id === "AC")?.forceKN, -50);
  assert.equal(truss.members.find(m => m.id === "AC")?.state, "compression");
  assert.equal(truss.members.find(m => m.id === "BC")?.forceKN, -50);
});

test("MSTE vertical and horizontal curves match surveying closed forms", () => {
  // Symmetrical crest vertical curve: g1=+4%, g2=-2%, L=200m, PVI at 1000m elev 100m
  // PVC at 900m elev 96m, PVT at 1100m elev 98m; high point at x = 0.04 / (0.06/200) = 133.333333m from PVC -> Sta 1033.333333
  const vc = solveCele({ domain: "vertical_curve", g1Percent: 4, g2Percent: -2, lengthM: 200, pviStationM: 1000, pviElevationM: 100 });
  assert.equal(vc.domain, "vertical_curve");
  assert.equal(vc.curveType, "crest");
  assert.equal(vc.pvcStationM, 900);
  assert.equal(vc.pvcElevationM, 96);
  assert.equal(vc.pvtElevationM, 98);
  assert.ok(vc.turningPoint && Math.abs(vc.turningPoint.stationM - 1033.333333) < 1e-4);

  // Simple circular horizontal curve: R=200m, I=60deg -> T = 200*tan(30) = 115.470054m, Lc = 200*pi/3 = 209.439510m
  const hc = solveCele({ domain: "horizontal_curve", radiusM: 200, deflectionDeg: 60, piStationM: 500 });
  assert.equal(hc.domain, "horizontal_curve");
  assert.ok(Math.abs(hc.tangentM - 200 * Math.tan(Math.PI / 6)) < 1e-4);
  assert.ok(Math.abs(hc.arcLengthM - (200 * Math.PI) / 3) < 1e-4);
  assert.ok(Math.abs(hc.longChordM - 200) < 1e-4);
});

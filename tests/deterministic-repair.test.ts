import assert from "node:assert/strict";
import test from "node:test";
import { placeLabels } from "../src/renderer/callouts.js";

function makeLabel(w: number, h: number, isDimension = false) {
  const props: Record<string, string> = {};
  return {
    offsetWidth: w,
    offsetHeight: h,
    matches: (sel: string) => isDimension && sel.includes("studio-dimension-label"),
    style: {
      translate: "",
      setProperty(name: string, value: string) { props[name] = value; },
    },
    dataset: {} as { callout?: string },
    rect() {
      const [x, y] = this.style.translate.split(" ").map(v => parseFloat(v));
      return { x, y, w, h };
    },
  };
}

test("placeLabels resolves dense overlapping notes and dimension labels with zero overlaps and viewport clamping", () => {
  const labels = [
    ...Array.from({ length: 8 }, () => makeLabel(120, 26, false)),
    ...Array.from({ length: 4 }, () => makeLabel(88, 22, true)),
  ];
  const projections = labels.map((label, i) => ({
    label,
    x: 620 + (i % 3) * 4,
    y: 340 + (i % 2) * 4,
  }));
  placeLabels(projections, 1280, 720);

  const rects = labels.map(l => l.rect());
  for (let i = 0; i < rects.length; i++) {
    const a = rects[i];
    assert.ok(a.x >= 4 && a.x + a.w <= 1276, `Label ${i} clipped X: ${JSON.stringify(a)}`);
    assert.ok(a.y >= 4 && a.y + a.h <= 672, `Label ${i} clipped Y: ${JSON.stringify(a)}`);
    for (let j = i + 1; j < rects.length; j++) {
      const b = rects[j];
      const overlaps = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      assert.equal(overlaps, false, `Labels ${i} and ${j} overlapped: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    }
  }
});

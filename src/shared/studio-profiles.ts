type Point = readonly [number, number];

const epsilon = 1e-9;

function side(a: Point, b: Point, c: Point) {
  const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return Math.abs(cross) < epsilon ? 0 : Math.sign(cross);
}

function between(a: Point, b: Point, p: Point) {
  return p[0] >= Math.min(a[0], b[0]) - epsilon && p[0] <= Math.max(a[0], b[0]) + epsilon
    && p[1] >= Math.min(a[1], b[1]) - epsilon && p[1] <= Math.max(a[1], b[1]) + epsilon;
}

function intersects(a: Point, b: Point, c: Point, d: Point) {
  const abc = side(a, b, c);
  const abd = side(a, b, d);
  const cda = side(c, d, a);
  const cdb = side(c, d, b);
  return (abc * abd === -1 && cda * cdb === -1)
    || (abc === 0 && between(a, b, c)) || (abd === 0 && between(a, b, d))
    || (cda === 0 && between(c, d, a)) || (cdb === 0 && between(c, d, b));
}

function validateLoop(outline: readonly Point[]) {
  const vertexIds = new Set(outline.map(point => JSON.stringify(point)));
  if (vertexIds.size < outline.length) {
    throw new Error("A profile needs distinct vertices. The last edge closes automatically.");
  }

  let twiceArea = 0;
  for (let index = 0; index < outline.length; index++) {
    const a = outline[index];
    const b = outline[(index + 1) % outline.length];
    const c = outline[(index + 2) % outline.length];
    const dot = (a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]);
    if (side(a, b, c) === 0 && dot > epsilon) {
      throw new Error("Two consecutive profile edges overlap.");
    }
    twiceArea += a[0] * b[1] - b[0] * a[1];

    for (let other = index + 2; other < outline.length; other++) {
      if (index === 0 && other === outline.length - 1) continue;
      const next = outline[(other + 1) % outline.length];
      if (intersects(a, b, outline[other], next)) throw new Error("Profile edges cannot cross or overlap.");
    }
  }

  if (Math.abs(twiceArea) <= epsilon) throw new Error("The profile needs an area greater than zero.");
}

function loopsTouch(first: readonly Point[], second: readonly Point[]) {
  return first.some((a, index) => second.some((c, other) =>
    intersects(a, first[(index + 1) % first.length], c, second[(other + 1) % second.length])));
}

function insideLoop([x, y]: Point, loop: readonly Point[]) {
  // Callers have already ruled out contact with the boundary.
  let inside = false;
  for (let index = 0; index < loop.length; index++) {
    const [ax, ay] = loop[index];
    const [bx, by] = loop[(index + 1) % loop.length];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function validateProfile(outline: readonly Point[], holes: ReadonlyArray<readonly Point[]> = []) {
  validateLoop(outline);
  holes.forEach((hole, index) => {
    validateLoop(hole);
    if (loopsTouch(outline, hole) || !insideLoop(hole[0], outline)) {
      throw new Error(`Profile hole ${index + 1} must stay strictly inside the outer outline.`);
    }
    for (let other = 0; other < index; other++) {
      const previous = holes[other];
      if (loopsTouch(previous, hole) || insideLoop(hole[0], previous) || insideLoop(previous[0], hole)) {
        throw new Error(`Profile holes ${other + 1} and ${index + 1} cannot touch, overlap, or enclose each other.`);
      }
    }
  });
}

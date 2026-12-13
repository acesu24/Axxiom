import * as THREE from "three";

// Coordinates are relative to the height of the full learner window.
// The fourth component distinguishes structural lines from surface samples.
export interface Cloud {
  sites: Float32Array;
  colors: Float32Array;
}

export function sampleModel(groups: Iterable<THREE.Group>, camera: THREE.Camera, canvas: HTMLCanvasElement, count: number): Cloud | undefined {
  const box = canvas.getBoundingClientRect();
  const h = window.innerHeight;
  if (!box.width || !box.height || !h) return;
  const faces: Array<{ a: THREE.Vector3; b: THREE.Vector3; c?: THREE.Vector3; color: THREE.Color; end: number }> = [];
  const lines: typeof faces = [];
  let area = 0, length = 0;
  const transform = new THREE.Matrix4();
  const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  for (const group of groups) group.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points) || node.userData.decoration) return;
    const { geometry, material } = node;
    if (!material.visible || !material.opacity) return;
    const pos = geometry.getAttribute("position");
    const idx = geometry.index;
    transform.multiplyMatrices(view, node.matrixWorld);
    const vertex = (i: number) => {
      const p = new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(transform);
      p.x = (box.left + (p.x + 1) * box.width / 2 - innerWidth / 2) / h;
      p.y = .5 - (box.top + (1 - p.y) * box.height / 2) / h;
      return p;
    };
    const color = material.color.clone().convertLinearToSRGB();
    const particles = node instanceof THREE.Points;
    const solid = node instanceof THREE.Mesh;
    const stride = solid ? 3 : node instanceof THREE.LineSegments ? 2 : 1;
    const size = idx?.count ?? pos.count;
    // Bound CPU work for high-resolution meshes.
    const step = stride * Math.max(1, Math.ceil(size / (stride * 12000)));
    for (let i = 0; i + (solid ? 2 : particles ? 0 : 1) < size; i += step) {
      const a = vertex(i), b = particles ? a : vertex(i + 1), c = solid ? vertex(i + 2) : undefined;
      if ([a,b,c].some(p => p && !(Math.abs(p.z) <= 1 && Math.abs(p.x) < innerWidth/h && Math.abs(p.y) < 1))) continue;
      if (c) {
        const weight = Math.abs((b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x));
        if (weight > 1e-10) faces.push({ a,b,c,color,end: area += weight });
      } else {
        const weight = particles ? .001 : Math.hypot(b.x-a.x,b.y-a.y);
        if (weight > 1e-7) lines.push({ a,b,color,end: length += weight });
      }
    }
  });
  if (!area && !length) return;
  const sites = new Float32Array(count * 4), colors = new Float32Array(count * 3);
  // Use a low-discrepancy sequence so even thin members receive steady spacing.
  const edgeCount = !area ? count : !length ? 0 : Math.round(count * Math.min(.27, .035 * length));
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    if (i === edgeCount) cursor = 0;
    const edge = i < edgeCount;
    const pool = edge ? lines : faces;
    const at = edge ? (i+.5)*length/edgeCount : (i-edgeCount+.5)*area/(count-edgeCount);
    while (cursor + 1 < pool.length && pool[cursor].end < at) cursor++;
    const {a,b,c,color,end} = pool[cursor];
    const point = a.clone();
    if (c) {
      const u = Math.sqrt((i*.754877666 + .5) % 1);
      const v = (i*.569840291 + .25) % 1;
      point.multiplyScalar(1-u).addScaledVector(b,u*(1-v)).addScaledVector(c,u*v);
    } else point.lerp(b,1 - (end-at)/(end-(pool[cursor-1]?.end ?? 0)));
    sites.set([point.x,point.y,point.z,Number(edge)],i*4);
    color.toArray(colors,i*3);
  }
  return { sites, colors };
}

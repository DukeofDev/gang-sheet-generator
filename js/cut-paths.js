// Lignes de découpe : contour extérieur des formes d'une image RGBA (alpha ≥ 128), simplifié. Marching squares + Douglas-Peucker.
const SEG = {
  1: [['L', 'T']],
  2: [['T', 'R']],
  4: [['R', 'B']],
  8: [['B', 'L']],
  3: [['L', 'R']],
  6: [['T', 'B']],
  12: [['R', 'L']],
  9: [['B', 'T']],
  7: [['L', 'B']],
  11: [['B', 'R']],
  13: [['R', 'T']],
  14: [['T', 'L']],
  5: [
    ['L', 'T'],
    ['R', 'B']
  ],
  10: [
    ['T', 'R'],
    ['B', 'L']
  ]
};
const PT = {
  T: (x, y) => [2 * x + 1, 2 * y],
  R: (x, y) => [2 * x + 2, 2 * y + 1],
  B: (x, y) => [2 * x + 1, 2 * y + 2],
  L: (x, y) => [2 * x, 2 * y + 1]
};

function rdp(pts, tol) {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0],
    [bx, by] = pts[pts.length - 1],
    dx = bx - ax,
    dy = by - ay,
    len = Math.hypot(dx, dy) || 1;
  let imax = 0,
    dmax = -1;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
    if (d > dmax) {
      dmax = d;
      imax = i;
    }
  }
  if (dmax <= tol) return [pts[0], pts[pts.length - 1]];
  return rdp(pts.slice(0, imax + 1), tol)
    .slice(0, -1)
    .concat(rdp(pts.slice(imax), tol));
}
const area = p => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i],
      [x1, y1] = p[(i + 1) % p.length];
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
};

/** Binary mask of the design (alpha >= 128), sampled every f pixels and padded by one empty cell on each side. */
function sampleMask(rgba, w, h, f) {
  const sw = Math.ceil(w / f),
    sh = Math.ceil(h / f),
    gw = sw + 2,
    gh = sh + 2,
    m = new Uint8Array(gw * gh);
  let empty = true;
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      const px = Math.min(w - 1, x * f + (f >> 1)),
        py = Math.min(h - 1, y * f + (f >> 1));
      if (rgba[(py * w + px) * 4 + 3] < 128) continue;
      m[(y + 1) * gw + x + 1] = 1;
      empty = false;
    }
  return {m, gw, gh, empty};
}

/** Marching squares: every boundary segment of the mask, indexed by its start point. */
function boundarySegments({m, gw, gh}) {
  const nextSegment = new Map(),
    pointKey = p => p[0] * 100003 + p[1];
  for (let y = 0; y < gh - 1; y++)
    for (let x = 0; x < gw - 1; x++) {
      const c =
        m[y * gw + x] |
        (m[y * gw + x + 1] << 1) |
        (m[(y + 1) * gw + x + 1] << 2) |
        (m[(y + 1) * gw + x] << 3);
      for (const [a, b] of SEG[c] || []) {
        const p = PT[a](x, y),
          q = PT[b](x, y);
        nextSegment.set(pointKey(p), {p, q});
      }
    }
  return {nextSegment, pointKey};
}

/** Chains the segments into closed loops of at least 4 points. */
function chainLoops({nextSegment, pointKey}) {
  const loops = [];
  for (const first of nextSegment.values()) {
    if (first.visited) continue;
    const points = [];
    let segment = first;
    while (segment && !segment.visited) {
      segment.visited = true;
      points.push(segment.p);
      segment = nextSegment.get(pointKey(segment.q));
    }
    if (points.length >= 4) loops.push(points);
  }
  return loops;
}

/** Simplifies a closed loop (coordinates doubled by the marching squares) and maps it back to image pixels. */
function simplifyLoop(loop, f) {
  const pts = loop.map(([x, y]) => [x / 2, y / 2]);
  // A closed loop is cut in two at the point farthest from its start, and each half is simplified.
  let cutIndex = 0,
    farthest = -1;
  for (let j = 1; j < pts.length; j++) {
    const d = Math.hypot(pts[j][0] - pts[0][0], pts[j][1] - pts[0][1]);
    if (d > farthest) {
      farthest = d;
      cutIndex = j;
    }
  }
  const simplified = rdp(pts.slice(0, cutIndex + 1), 0.7)
    .slice(0, -1)
    .concat(rdp(pts.slice(cutIndex).concat([pts[0]]), 0.7).slice(0, -1));
  return simplified.map(([gx, gy]) => [+((gx - 0.5) * f).toFixed(2), +((gy - 0.5) * f).toFixed(2)]);
}

/** @returns {number[][][]} closed polygons (lists of [x, y] in pixels of the original image), outer shapes only. */
export function extractPolygons(rgba, w, h, {maxSide = 400, max = 200} = {}) {
  const f = Math.max(1, Math.ceil(Math.max(w, h) / maxSide)),
    mask = sampleMask(rgba, w, h, f);
  if (mask.empty) return [];
  const loops = chainLoops(boundarySegments(mask));
  if (!loops.length) return [];
  const areas = loops.map(area),
    largest = areas.reduce((best, a, i) => (Math.abs(a) > Math.abs(areas[best]) ? i : best), 0),
    winding = Math.sign(areas[largest]),
    // Keep loops turning like the largest one: the others are holes. Doubled coordinates: area / 4; drop dust.
    outer = loops.filter((_, i) => Math.sign(areas[i]) === winding && Math.abs(areas[i]) / 4 >= 4),
    polygons = outer.map(loop => simplifyLoop(loop, f));
  return polygons.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a))).slice(0, max);
}

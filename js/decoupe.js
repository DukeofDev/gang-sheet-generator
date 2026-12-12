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
const aire = p => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i],
      [x1, y1] = p[(i + 1) % p.length];
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
};

/** @returns {number[][][]} polygones fermés (liste de [x, y] en pixels de l'image d'origine), formes extérieures seulement. */
export function polygones(rgba, w, h, {maxCote = 400, max = 200} = {}) {
  const f = Math.max(1, Math.ceil(Math.max(w, h) / maxCote)),
    sw = Math.ceil(w / f),
    sh = Math.ceil(h / f),
    gw = sw + 2,
    gh = sh + 2,
    m = new Uint8Array(gw * gh);
  let vide = true;
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      const px = Math.min(w - 1, x * f + (f >> 1)),
        py = Math.min(h - 1, y * f + (f >> 1));
      if (rgba[(py * w + px) * 4 + 3] >= 128) {
        m[(y + 1) * gw + x + 1] = 1;
        vide = false;
      }
    }
  if (vide) return [];
  const suivant = new Map(),
    cle = p => p[0] * 100003 + p[1];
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
        suivant.set(cle(p), {p, q});
      }
    }
  const boucles = [];
  for (const s0 of suivant.values()) {
    if (s0.vu) continue;
    const pts = [];
    let s = s0;
    while (s && !s.vu) {
      s.vu = true;
      pts.push(s.p);
      s = suivant.get(cle(s.q));
    }
    if (pts.length >= 4) boucles.push(pts);
  }
  if (!boucles.length) return [];
  const aires = boucles.map(aire),
    sens = Math.sign(aires[aires.reduce((b, a, i) => (Math.abs(a) > Math.abs(aires[b]) ? i : b), 0)]);
  const sortie = [];
  boucles.forEach((b, i) => {
    if (Math.sign(aires[i]) !== sens || Math.abs(aires[i]) / 4 < 4) return; // trous, poussière (coordonnées doublées : aire / 4)
    const pts = b.map(([x, y]) => [x / 2, y / 2]);
    let k = 0,
      dm = -1;
    for (let j = 1; j < pts.length; j++) {
      const d = Math.hypot(pts[j][0] - pts[0][0], pts[j][1] - pts[0][1]);
      if (d > dm) {
        dm = d;
        k = j;
      }
    } // boucle fermée : on la coupe en deux au point le plus éloigné
    const s = rdp(pts.slice(0, k + 1), 0.7)
      .slice(0, -1)
      .concat(rdp(pts.slice(k).concat([pts[0]]), 0.7).slice(0, -1));
    sortie.push(s.map(([gx, gy]) => [+((gx - 0.5) * f).toFixed(2), +((gy - 0.5) * f).toFixed(2)]));
  });
  return sortie.sort((a, b) => Math.abs(aire(b)) - Math.abs(aire(a))).slice(0, max);
}

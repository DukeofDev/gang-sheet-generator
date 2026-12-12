// Contour (bordure) autour d'un design : blanc ou en couleur, épaisseur en mm. Pixels RGBA seulement.
const NAMED_COLORS = {
  white: [255, 255, 255],
  black: [0, 0, 0],
  red: [220, 38, 38],
  pink: [236, 72, 153],
  yellow: [250, 204, 21],
  blue: [37, 99, 235],
  green: [22, 163, 74]
};
export function parseColor(t) {
  const s = String(t || '')
    .trim()
    .toLowerCase();
  if (NAMED_COLORS[s]) return NAMED_COLORS[s].slice();
  const m = /^#?([0-9a-f]{6})$/.exec(s);
  if (m) {
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return NAMED_COLORS.white.slice();
}
export const outlinePx = (mm, dpi) => (mm > 0 ? Math.round((mm / 25.4) * dpi) : 0);

const INF = 1e20;
/** Transformée en distance euclidienne au carré, 1D (Felzenszwalb). */
function dt1(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) {
      const p = v[k];
      s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k] && k > 0) k--;
      else break;
    }
    if (s <= z[k]) {
      v[0] = q;
      z[0] = -INF;
      z[1] = INF;
      k = 0;
    } else {
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}

/** @returns {{rgba:Uint8ClampedArray, w:number, h:number}} image agrandie de px de chaque côté : contour lissé, design par-dessus. */
export function addOutline(rgba, w, h, px, color) {
  if (!(px > 0)) return {rgba, w, h};
  const W = w + 2 * px,
    H = h + 2 * px,
    n = W * H,
    g = new Float64Array(n);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const sx = x - px,
        sy = y - px,
        isSolid = sx >= 0 && sx < w && sy >= 0 && sy < h && rgba[(sy * w + sx) * 4 + 3] >= 128;
      g[y * W + x] = isSolid ? 0 : INF;
    }
  const m = Math.max(W, H),
    v = new Int32Array(m),
    z = new Float64Array(m + 1),
    col = new Float64Array(H),
    colD = new Float64Array(H);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) col[y] = g[y * W + x];
    dt1(col, H, colD, v, z);
    for (let y = 0; y < H; y++) g[y * W + x] = colD[y];
  }
  const row = new Float64Array(W),
    rowD = new Float64Array(W);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) row[x] = g[y * W + x];
    dt1(row, W, rowD, v, z);
    for (let x = 0; x < W; x++) g[y * W + x] = rowD[x];
  }
  const out = new Uint8ClampedArray(n * 4),
    [cr, cg, cb] = color;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        dist = Math.sqrt(g[i]),
        ab = Math.min(1, Math.max(0, px + 1 - dist)); // 1 jusqu'à px pixels du design, puis dégradé d'un pixel
      const sx = x - px,
        sy = y - px,
        inside = sx >= 0 && sx < w && sy >= 0 && sy < h,
        o = i * 4;
      let ad = 0,
        r = 0,
        gg = 0,
        b = 0;
      if (inside) {
        const s = (sy * w + sx) * 4;
        ad = rgba[s + 3] / 255;
        r = rgba[s];
        gg = rgba[s + 1];
        b = rgba[s + 2];
      }
      const a = ad + ab * (1 - ad);
      if (a <= 0) continue;
      out[o] = (r * ad + cr * ab * (1 - ad)) / a;
      out[o + 1] = (gg * ad + cg * ab * (1 - ad)) / a;
      out[o + 2] = (b * ad + cb * ab * (1 - ad)) / a;
      out[o + 3] = a * 255;
    }
  return {rgba: out, w: W, h: H};
}

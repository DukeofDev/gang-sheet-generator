// Outline (border) around a design: white or coloured, thickness in mm. RGBA pixels only.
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
/** 1-D squared Euclidean distance transform (Felzenszwalb). */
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

/** Squared distance, for every pixel of the enlarged image, to the nearest solid pixel of the design. */
function squaredDistanceToDesign(rgba, w, h, px) {
  const W = w + 2 * px,
    H = h + 2 * px,
    g = new Float64Array(W * H);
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
    line = new Float64Array(m),
    transformed = new Float64Array(m);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) line[y] = g[y * W + x];
    dt1(line, H, transformed, v, z);
    for (let y = 0; y < H; y++) g[y * W + x] = transformed[y];
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) line[x] = g[y * W + x];
    dt1(line, W, transformed, v, z);
    for (let x = 0; x < W; x++) g[y * W + x] = transformed[x];
  }
  return g;
}

/**
 * @returns {{rgba:Uint8ClampedArray, w:number, h:number}} the image enlarged by px on every side: smooth outline in
 *   `color`, the design on top.
 */
export function addOutline(rgba, w, h, px, color) {
  if (!(px > 0)) return {rgba, w, h};
  const W = w + 2 * px,
    H = h + 2 * px,
    distance2 = squaredDistanceToDesign(rgba, w, h, px),
    out = new Uint8ClampedArray(W * H * 4),
    [cr, cg, cb] = color;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // ringAlpha: 1 up to px pixels from the design, then a one-pixel fade
      const i = y * W + x,
        ringAlpha = Math.min(1, Math.max(0, px + 1 - Math.sqrt(distance2[i]))),
        sx = x - px,
        sy = y - px,
        s = (sy * w + sx) * 4,
        inside = sx >= 0 && sx < w && sy >= 0 && sy < h,
        designAlpha = inside ? rgba[s + 3] / 255 : 0,
        alpha = designAlpha + ringAlpha * (1 - designAlpha);
      if (alpha <= 0) continue;
      const ringWeight = ringAlpha * (1 - designAlpha),
        o = i * 4;
      out[o] = ((inside ? rgba[s] : 0) * designAlpha + cr * ringWeight) / alpha;
      out[o + 1] = ((inside ? rgba[s + 1] : 0) * designAlpha + cg * ringWeight) / alpha;
      out[o + 2] = ((inside ? rgba[s + 2] : 0) * designAlpha + cb * ringWeight) / alpha;
      out[o + 3] = alpha * 255;
    }
  return {rgba: out, w: W, h: H};
}

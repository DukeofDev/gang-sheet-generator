// SVG lightening: the image is reduced to its palette, then small specks are removed before tracing.
// Fewer small shapes = a much lighter SVG. No browser dependency.

/** RGBA -> palette indices (1..n), 0 for a transparent pixel. */
export function quantize(d, W, H, pal) {
  const out = new Uint8Array(W * H),
    cache = new Int16Array(32768).fill(-1);
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    if (d[o + 3] < 128) continue;
    const r = d[o],
      g = d[o + 1],
      b = d[o + 2],
      key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let k = cache[key];
    if (k < 0) {
      let best = Infinity;
      for (let p = 0; p < pal.length; p++) {
        const dr = pal[p][0] - r,
          dg = pal[p][1] - g,
          db = pal[p][2] - b,
          e = dr * dr + dg * dg + db * db;
        if (e < best) {
          best = e;
          k = p;
        }
      }
      cache[key] = k;
    }
    out[i] = k + 1;
  }
  return out;
}

/**
 * Collects the 4-connected component (same label) containing `start`, using the shared work buffers.
 * @returns {{label:number, count:number, border:boolean, around:Map<number,number>}} the pixels are left in
 *   ctx.component[0..count); `around` counts the neighbouring pixels of each other label.
 */
function collectComponent(ctx, start) {
  const {lab, W, H, seen, stack, component} = ctx,
    label = lab[start],
    around = new Map();
  let sp = 0,
    count = 0,
    border = false;
  const look = q => {
    if (lab[q] !== label) {
      around.set(lab[q], (around.get(lab[q]) || 0) + 1);
    } else if (!seen[q]) {
      seen[q] = 1;
      stack[sp++] = q;
    }
  };
  seen[start] = 1;
  stack[sp++] = start;
  while (sp) {
    const p = stack[--sp],
      x = p % W,
      y = (p - x) / W;
    component[count++] = p;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = true;
    if (x > 0) look(p - 1);
    if (x < W - 1) look(p + 1);
    if (y > 0) look(p - W);
    if (y < H - 1) look(p + W);
  }
  return {label, count, border, around};
}

/** The most frequent neighbouring colour label (never 0), or 0 (transparent) when there is none. */
function dominantNeighbour(around) {
  let to = 0,
    best = 0;
  for (const [label, count] of around)
    if (label !== 0 && count > best) {
      best = count;
      to = label;
    }
  return to;
}

/**
 * Removes in place the specks (4-connected, same index) smaller than `minArea` pixels: a colour speck is absorbed by
 * its most common neighbouring colour (or disappears when only empty space surrounds it), and a small transparent
 * hole surrounded by colour is filled. Empty space touching the image border is kept.
 * @returns number of specks processed
 */
export function despeckle(lab, W, H, minArea) {
  if (!(minArea > 1)) return 0;
  const n = W * H,
    ctx = {lab, W, H, seen: new Uint8Array(n), stack: new Int32Array(n), component: new Int32Array(n)};
  let merged = 0;
  for (let start = 0; start < n; start++) {
    if (ctx.seen[start]) continue;
    const {label, count, border, around} = collectComponent(ctx, start);
    if (count >= minArea || !around.size) continue;
    if (label === 0 && border) continue;
    const to = dominantNeighbour(around);
    for (let k = 0; k < count; k++) lab[ctx.component[k]] = to;
    merged++;
  }
  return merged;
}

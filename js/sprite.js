// Operations on RGBA pixels (Uint8ClampedArray). No browser dependency.

/** Horizontal mirror: pixel (x, y) goes to (w-1-x, y). Returns a copy. */
export function mirrorRgba(d, w, h) {
  const out = new Uint8ClampedArray(d.length);
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      const s = row + x * 4,
        t = row + (w - 1 - x) * 4;
      out[t] = d[s];
      out[t + 1] = d[s + 1];
      out[t + 2] = d[s + 2];
      out[t + 3] = d[s + 3];
    }
  }
  return out;
}

/** Clockwise quarter turn. The resulting image is h x w (width h, height w). */
export function rotate90Rgba(d, w, h) {
  const out = new Uint8ClampedArray(d.length);
  for (let y = 0; y < w; y++)
    for (let x = 0; x < h; x++) {
      const s = ((h - 1 - x) * w + y) * 4,
        t = (y * h + x) * 4;
      out[t] = d[s];
      out[t + 1] = d[s + 1];
      out[t + 2] = d[s + 2];
      out[t + 3] = d[s + 3];
    }
  return out;
}

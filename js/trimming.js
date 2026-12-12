// Bounding box of the visible pixels of an RGBA image: each edge is searched from the outside, stopping at the first
// visible pixel.

/**
 * @returns {{x0, y0, x1, y1}|null} inclusive box of the pixels whose alpha exceeds `threshold`, or null if the image is
 * empty.
 */
export function opaqueBounds(rgba, w, h, threshold = 2) {
  const a = (x, y) => rgba[(y * w + x) * 4 + 3] > threshold;
  const row = y => {
    for (let x = 0; x < w; x++) if (a(x, y)) return true;
    return false;
  };
  let y0 = 0;
  while (y0 < h && !row(y0)) y0++;
  if (y0 === h) return null;
  let y1 = h - 1;
  while (!row(y1)) y1--;
  let x0 = w,
    x1 = -1;
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < x0; x++)
      if (a(x, y)) {
        x0 = x;
        break;
      } // only left of the best edge found
    for (let x = w - 1; x > x1; x--)
      if (a(x, y)) {
        x1 = x;
        break;
      } // only right
  }
  return {x0, y0, x1, y1};
}

// Photo clean-up (mostly for JPG): reduce noise without softening edges, then sharpen.
// Works on an RGBA copy; the alpha channel is never touched.

/** Rounds to the nearest integer and keeps the result inside 0..255. */
const toByte = value => (Math.min(255, Math.max(0, value)) + 0.5) | 0;

/** Averages one pixel with the 8 neighbours that are close to it in colour (so sharp edges stay sharp). */
function denoisePixel(img, out, x, y, threshold) {
  const {src, w, h} = img,
    i = (y * w + x) * 4;
  if (src[i + 3] === 0) return;
  const r0 = src[i],
    g0 = src[i + 1],
    b0 = src[i + 2];
  let r = r0,
    g = g0,
    b = b0,
    count = 1;
  for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) {
    for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
      const j = (yy * w + xx) * 4;
      if ((xx === x && yy === y) || src[j + 3] === 0) continue;
      if (Math.abs(src[j] - r0) + Math.abs(src[j + 1] - g0) + Math.abs(src[j + 2] - b0) > threshold * 3)
        continue;
      r += src[j];
      g += src[j + 1];
      b += src[j + 2];
      count++;
    }
  }
  out[i] = (r / count + 0.5) | 0;
  out[i + 1] = (g / count + 0.5) | 0;
  out[i + 2] = (b / count + 0.5) | 0;
}

/**
 * Averages each pixel with the neighbours close to it in colour, so sharp edges are not blurred.
 * level 1 = light, 2 = strong. Modifies and returns `d` (RGBA).
 */
export function denoiseImage(d, w, h, level) {
  if (!level) return d;
  const img = {src: d.slice(), w, h},
    threshold = level === 1 ? 14 : 28;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) denoisePixel(img, d, x, y, threshold);
  return d;
}

/** Mean of one colour channel over the 3 x 3 block centred on (x, y), clipped to the image. */
function blockMean(img, x, y, channel) {
  const {src, w, h} = img;
  let sum = 0,
    count = 0;
  for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) {
    for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
      sum += src[(yy * w + xx) * 4 + channel];
      count++;
    }
  }
  return sum / count;
}

/** Unsharp mask on one pixel: colour + amount x (colour - 3 x 3 blur). */
function sharpenPixel(img, out, x, y, amount) {
  const i = (y * img.w + x) * 4;
  if (img.src[i + 3] === 0) return;
  for (let c = 0; c < 3; c++) {
    const v = img.src[i + c] + amount * (img.src[i + c] - blockMean(img, x, y, c));
    out[i + c] = toByte(v);
  }
}

/** Unsharp mask: colour + amount x (colour - 3 x 3 blur). level 1 = light, 2 = strong. Modifies and returns `d`. */
export function sharpenImage(d, w, h, level) {
  if (!level) return d;
  const img = {src: d.slice(), w, h},
    amount = level === 1 ? 0.6 : 1.2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sharpenPixel(img, d, x, y, amount);
  return d;
}

export function enhance(d, w, h, {denoiseLevel = 0, sharpness = 0}) {
  denoiseImage(d, w, h, denoiseLevel);
  sharpenImage(d, w, h, sharpness);
  return d;
}

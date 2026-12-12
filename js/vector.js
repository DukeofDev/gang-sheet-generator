// Vectorisation: reading / resizing SVGs, palette, noise cleaning, tracing.
// No browser dependency (the ImageTracer tracer is passed in as a parameter).
import {t} from './i18n.js';
import {quantize, despeckle} from './despeckle.js';
import {simplifyParams} from './vectorpresets.js';

/** viewBox [x, y, width, height] of an SVG text, or null when unreadable. */
export function svgInfo(text) {
  const tag = /<svg\b[^>]*>/i.exec(String(text));
  if (!tag) return null;
  const attr = name => {
    const m = new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i').exec(tag[0]);
    if (!m) return null;
    return m[2] !== undefined ? m[2] : m[3];
  };
  const vb = (attr('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) return vb;
  const w = parseFloat(attr('width')),
    h = parseFloat(attr('height'));
  return w > 0 && h > 0 ? [0, 0, w, h] : null;
}

/** Rewrites the <svg> tag so the image is exactly w x h pixels (and fills the whole frame). */
export function sizedSvg(v, w, h) {
  return v.text.replace(/<svg\b[^>]*>/i, tag => {
    tag = tag.replace(/\s(width|height|viewBox|preserveAspectRatio)\s*=\s*("[^"]*"|'[^']*')/gi, '');
    const ns = /\sxmlns\s*=/.test(tag) ? '' : ' xmlns="http://www.w3.org/2000/svg"';
    return tag.replace(
      /<svg\b/i,
      '<svg' +
        ns +
        ' width="' +
        w +
        '" height="' +
        h +
        '" viewBox="' +
        v.vb.join(' ') +
        '" preserveAspectRatio="none"'
    );
  });
}

/** The box with the widest (weighted) colour range: {index, axis}; index is -1 when no box can be split. */
function widestBox(boxes) {
  let found = {index: -1, axis: 0},
    bestSpread = 0;
  boxes.forEach((box, index) => {
    if (box.length < 2) return;
    const min = [255, 255, 255],
      max = [0, 0, 0];
    for (const p of box)
      for (let a = 0; a < 3; a++) {
        if (p[a] < min[a]) min[a] = p[a];
        if (p[a] > max[a]) max[a] = p[a];
      }
    for (let axis = 0; axis < 3; axis++) {
      const spread = (max[axis] - min[axis]) * Math.sqrt(box.length);
      if (spread > bestSpread) {
        bestSpread = spread;
        found = {index, axis};
      }
    }
  });
  return found;
}

/** Mean colour [r, g, b] of a list of colour points. */
function averageColor(points) {
  const sum = [0, 0, 0];
  for (const p of points) {
    sum[0] += p[0];
    sum[1] += p[1];
    sum[2] += p[2];
  }
  return sum.map(v => Math.round(v / points.length));
}

/** Median-cut palette: k colours [r,g,b] from a list of points [r,g,b]. */
export function medianCut(pts, k) {
  const boxes = [pts];
  while (boxes.length < k) {
    const {index, axis} = widestBox(boxes);
    if (index < 0) break;
    const box = boxes[index].sort((p, q) => p[axis] - q[axis]),
      mid = box.length >> 1;
    boxes.splice(index, 1, box.slice(0, mid), box.slice(mid));
  }
  return boxes.filter(box => box.length).map(averageColor);
}

/** Edge-preserving average of one pixel: neighbours within radius r weighted by colour closeness. */
function smoothPixel(src, out, x, y, {W, H, r, lut}) {
  const o = (y * W + x) * 4;
  if (!src[o + 3]) return;
  const r0 = src[o],
    g0 = src[o + 1],
    b0 = src[o + 2];
  let sumR = 0,
    sumG = 0,
    sumB = 0,
    sumWeight = 0;
  for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
    for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) {
      const j = (yy * W + xx) * 4;
      if (!src[j + 3]) continue;
      const dr = src[j] - r0,
        dg = src[j + 1] - g0,
        db = src[j + 2] - b0,
        weight = lut[dr * dr + dg * dg + db * db];
      sumR += weight * src[j];
      sumG += weight * src[j + 1];
      sumB += weight * src[j + 2];
      sumWeight += weight;
    }
  out[o] = sumR / sumWeight;
  out[o + 1] = sumG / sumWeight;
  out[o + 2] = sumB / sumWeight;
  out[o + 3] = 255;
}

/** Edge-preserving smoothing: each pixel takes the average of its similarly coloured neighbours (removes JPG noise). */
export function denoise(d, W, H, r, sig, passes) {
  const lut = new Float32Array(3 * 255 * 255 + 1),
    inv = 1 / (2 * sig * sig);
  for (let k = 0; k < lut.length; k++) lut[k] = Math.exp(-k * inv);
  const ctx = {W, H, r, lut};
  let src = d;
  for (let p = 0; p < passes; p++) {
    const out = new Uint8ClampedArray(d.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) smoothPixel(src, out, x, y, ctx);
    src = out;
  }
  return src;
}

/**
 * Traced shapes touch each other: when downscaled, the joins become slightly transparent.
 * Every pixel whose 8 neighbours are nearly opaque (the inside) is made opaque; true edges keep their softening.
 */
export function solidify(d, W, H) {
  const fix = [];
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = (y * W + x) * 4 + 3;
      if (
        d[i] < 255 &&
        d[i] >= 128 &&
        d[i - 4] >= 128 &&
        d[i + 4] >= 128 &&
        d[i - 4 * W] >= 128 &&
        d[i + 4 * W] >= 128 &&
        d[i - 4 * W - 4] >= 128 &&
        d[i - 4 * W + 4] >= 128 &&
        d[i + 4 * W - 4] >= 128 &&
        d[i + 4 * W + 4] >= 128
      )
        fix.push(i);
    }
  for (const i of fix) d[i] = 255;
}

const PRECISION = {soft: [2, 28], norm: [1, 14], fine: [0.5, 6]};
const tick = () => new Promise(r => setTimeout(r, 20));

/** Colour sample points [r,g,b] of the opaque pixels, taking about 30 000 of them at most (every `step` pixels). */
function samplePoints(data, step) {
  const points = [];
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3] && (i / 4) % step === 0) points.push([data[i], data[i + 1], data[i + 2]]);
  return points;
}

/** Alpha threshold at 50 %: pixels become fully opaque or fully transparent (and black). */
function binarizeAlpha(d) {
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= 128) d[i + 3] = 255;
    else d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
  }
}

/** Rebuilds RGBA pixels from palette labels (0 = transparent). */
function pixelsFromLabels(labels, colors) {
  const data = new Uint8ClampedArray(labels.length * 4);
  for (let i = 0; i < labels.length; i++) {
    if (!labels[i]) continue;
    const c = colors[labels[i] - 1];
    data[i * 4] = c[0];
    data[i * 4 + 1] = c[1];
    data[i * 4 + 2] = c[2];
    data[i * 4 + 3] = 255;
  }
  return data;
}

/** Drops transparent paths and near-opaque opacity attributes from the tracer output, in a fresh <svg>. */
function wrapTracedSvg(raw, W, H) {
  const inner = raw
    .slice(raw.indexOf('>') + 1, raw.lastIndexOf('</svg>'))
    .replace(/<path\b[^>]*\bopacity="0"[^>]*\/>/g, '')
    .replace(/ opacity="(?:0\.99\d*|1)"/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${inner}</svg>`;
}

/**
 * Traces an RGBA image into an SVG.
 * @param tracer ImageTracer (browser global)
 * @param img {data: RGBA, width, height}; transparency is the mask (threshold at 50 %)
 * @param opts {ncol: number of colours, prec: 'soft'|'norm'|'fine' or simp: 0-100 (path simplification),
 *              noise: 0|1|2, minArea: ignore specks smaller than N pixels}
 * @returns {Promise<{text:string, W:number, H:number, shapes:number}>}
 */
export async function traceRgba(
  tracer,
  img,
  {ncol = 16, prec = 'norm', noise = 2, simp, minArea = 0} = {},
  onStage = () => {}
) {
  const W = img.width,
    H = img.height,
    d = new Uint8ClampedArray(img.data),
    step = Math.max(1, Math.floor(d.length / 4 / 30000));
  binarizeAlpha(d);
  if (!samplePoints(d, step).length) throw new Error(t('vector.nothingToTrace'));
  const data = noise ? await cleanNoise(d, {W, H, noise}, onStage) : d,
    colors = medianCut(samplePoints(data, step), ncol),
    pal = [{r: 0, g: 0, b: 0, a: 0}].concat(colors.map(p => ({r: p[0], g: p[1], b: p[2], a: 255}))),
    traced = minArea > 1 ? await removeSpecks(data, {W, H, colors, minArea}, onStage) : data;
  const [ltres, pathomit] = simp !== undefined ? simplificationPair(simp) : PRECISION[prec] || PRECISION.norm;
  onStage(t('vector.tracing'));
  await tick();
  const raw = tracer.imagedataToSVG(
    {width: W, height: H, data: traced},
    {
      pal,
      ltres,
      qtres: ltres,
      pathomit,
      colorquantcycles: 3,
      blurradius: 0,
      strokewidth: 1,
      roundcoords: 1,
      rightangleenhance: true,
      viewbox: false
    }
  );
  const text = wrapTracedSvg(raw, W, H),
    shapes = (text.match(/<path\b/g) || []).length;
  if (!shapes) throw new Error(t('vector.noShapes'));
  return {text, W, H, shapes};
}

/** Edge-preserving noise cleaning stage (strength 1 = light, 2 = strong). */
async function cleanNoise(d, {W, H, noise}, onStage) {
  onStage(t('vector.cleaningNoise'));
  await tick();
  return denoise(d, W, H, noise, noise > 1 ? 42 : 26, noise > 1 ? 2 : 1);
}

/** Palette stage: snaps pixels to the palette, removes specks smaller than minArea, rebuilds RGBA. */
async function removeSpecks(data, {W, H, colors, minArea}, onStage) {
  onStage(t('vector.removingSmallShapes'));
  await tick();
  const labels = quantize(data, W, H, colors);
  despeckle(labels, W, H, minArea);
  return pixelsFromLabels(labels, colors);
}

/** [line threshold, minimum path length] for a 0-100 simplification slider. */
function simplificationPair(simp) {
  const q = simplifyParams(simp);
  return [q.ltres, q.pathomit];
}

// Aides canvas (navigateur seulement) : rognage, mise à l'échelle, rotation, dessin d'un SVG à la taille exacte.
import {sizedSvg, solidify} from './vector.js';
import {limitesOpaques} from './rognage.js';

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function trimmed(img) {
  const c = canvas(img.width, img.height),
    g = c.getContext('2d', {willReadFrequently: true});
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const r = limitesOpaques(d, c.width, c.height, 2);
  if (!r) return c;
  const {x0, y0, x1, y1} = r;
  const out = canvas(x1 - x0 + 1, y1 - y0 + 1);
  out.getContext('2d').drawImage(c, -x0, -y0);
  return out;
}

export function resize(src, w, h) {
  let cur = src;
  while (cur.width > w * 2 || cur.height > h * 2) {
    const n = canvas(Math.max(w, Math.ceil(cur.width / 2)), Math.max(h, Math.ceil(cur.height / 2)));
    const g = n.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, n.width, n.height);
    cur = n;
  }
  const out = canvas(w, h),
    g = out.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  g.drawImage(cur, 0, 0, w, h);
  return out;
}

export function rotated(src) {
  const out = canvas(src.height, src.width),
    g = out.getContext('2d', {willReadFrequently: true});
  g.translate(out.width, 0);
  g.rotate(Math.PI / 2);
  g.drawImage(src, 0, 0);
  return out;
}

export function putRgba(rgba, w, h) {
  const c = canvas(w, h);
  c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  return c;
}

/** Dessine un SVG {text, vb, solid?} sur un canvas w × h exactement. */
export function renderSvg(v, w, h) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(new Blob([sizedSvg(v, w, h)], {type: 'image/svg+xml'}));
    const img = new Image();
    img.onload = () => {
      const c = canvas(w, h),
        g = c.getContext('2d', {willReadFrequently: true});
      g.drawImage(img, 0, 0, w, h);
      if (v.solid) {
        const id = g.getImageData(0, 0, w, h);
        solidify(id.data, w, h);
        g.putImageData(id, 0, 0);
      }
      URL.revokeObjectURL(url);
      res(c);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('svg'));
    };
    img.src = url;
  });
}

let idc = 0;
export const nextId = () => ++idc;
/** Évite de réutiliser un identifiant déjà pris par un projet restauré. */
export const bumpId = n => {
  if (n > idc) idc = n;
};

/** Rogne le vide autour d'un SVG importé en ajustant son viewBox. */
export async function trimSvg(raw) {
  const s = 1000 / Math.max(raw.vb[2], raw.vb[3]);
  const w = Math.max(1, Math.round(raw.vb[2] * s)),
    h = Math.max(1, Math.round(raw.vb[3] * s));
  let c;
  try {
    c = await renderSvg(raw, w, h);
  } catch {
    return raw;
  }
  const d = c.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 2) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
  if (x1 < 0) return raw;
  const sx = raw.vb[2] / w,
    sy = raw.vb[3] / h;
  return {
    text: raw.text,
    id: nextId(),
    vb: [raw.vb[0] + x0 * sx, raw.vb[1] + y0 * sy, (x1 - x0 + 1) * sx, (y1 - y0 + 1) * sy]
  };
}

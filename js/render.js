// Pixels of a design at print size: reduced preview and export sprites (browser).
import {mirrorRgba, rotate90Rgba} from './sprite.js';
import {toPlanes} from './psd.js';
import {canvas, resize, rotated, putRgba} from './canvas.js';
import {addOutline} from './contour.js';

/** RGBA pixels of the design at w x h, with the horizontal mirror if requested. */
export async function entryRgba(source, w, h, mirror) {
  const up = await source.upright(w, h),
    d = up.getContext('2d').getImageData(0, 0, w, h).data;
  return mirror ? mirrorRgba(d, w, h) : new Uint8ClampedArray(d);
}

/** Export sprites: {w, h, rgba} upright, and turned a quarter turn if needed. */
export async function entrySprites(source, w, h, mirror, needRot, outline) {
  let rgba = await entryRgba(source, w, h, mirror),
    W = w,
    H = h;
  if (outline && outline.px > 0) {
    const c = addOutline(rgba, w, h, outline.px, outline.color);
    rgba = c.rgba;
    W = c.w;
    H = c.h;
  } // outline on the sheet only: the individual files stay untouched
  return {up: {w: W, h: H, rgba}, rot: needRot ? {w: H, h: W, rgba: rotate90Rgba(rgba, W, H)} : null};
}
export const planesOf = s => toPlanes(s.rgba, s.w, s.h);

/** Preview reduced to a quarter (normal and rotated orientation), with the mirror. */
const cache = new Map();
/** The design reduced to the preview scale (mirror and outline included). */
async function renderSmallSprite(source, w, h, {mirror, scale, bp, outline}) {
  const sw = Math.max(1, Math.round(w / scale)),
    sh = Math.max(1, Math.round(h / scale));
  let small = resize(await source.upright(w, h), sw, sh);
  if (mirror) {
    const m = canvas(sw, sh),
      g = m.getContext('2d');
    g.translate(sw, 0);
    g.scale(-1, 1);
    g.drawImage(small, 0, 0);
    small = m;
  }
  if (bp) {
    const c = addOutline(small.getContext('2d').getImageData(0, 0, sw, sh).data, sw, sh, bp, outline.color);
    small = putRgba(c.rgba, c.w, c.h);
  }
  return small;
}
/** Visible silhouette of the design (outline included), one cell = `cell` pixels: used by tight placement. */
export async function silhouetteMask(source, w, h, mirror, cell, outline) {
  const bp = outline && outline.px > 0 ? Math.max(1, Math.round(outline.px / cell)) : 0,
    c = await renderSmallSprite(source, w, h, {mirror, scale: cell, bp, outline});
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
    data = new Uint8Array(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = d[i * 4 + 3] >= 32 ? 1 : 0;
  return {gw: c.width, gh: c.height, data};
}
export async function previewSprites(source, w, h, mirror, scale, outline) {
  const bp = outline && outline.px > 0 ? Math.max(1, Math.round(outline.px / scale)) : 0;
  const slot = source.id + ':' + w + 'x' + h,
    key = [source.version, mirror, scale, bp, bp ? outline.color.join(',') : ''].join(':'),
    hit = cache.get(slot);
  if (hit && hit.key === key) return hit;
  const small = await renderSmallSprite(source, w, h, {mirror, scale, bp, outline});
  const out = {key, up: small, rot: rotated(small)};
  cache.delete(slot);
  cache.set(slot, out);
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return out;
}

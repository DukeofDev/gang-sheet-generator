// Pixels d'un design à la taille d'impression : aperçu réduit et sprites d'export (navigateur).
import {mirrorRgba, rotate90Rgba} from './sprite.js';
import {toPlanes} from './psd.js';
import {canvas, resize, rotated, putRgba} from './canvas.js';

/** Pixels RGBA du design à w × h, avec le miroir horizontal si demandé. */
export async function entryRgba(source, w, h, mirror) {
  const up = await source.upright(w, h), d = up.getContext('2d').getImageData(0, 0, w, h).data;
  return mirror ? mirrorRgba(d, w, h) : new Uint8ClampedArray(d);
}

/** Sprites pour l'export : {w, h, rgba} à l'endroit, et tourné d'un quart de tour si besoin. */
export async function entrySprites(source, w, h, mirror, needRot) {
  const rgba = await entryRgba(source, w, h, mirror);
  return {up: {w, h, rgba}, rot: needRot ? {w: h, h: w, rgba: rotate90Rgba(rgba, w, h)} : null};
}
export const planesOf = s => toPlanes(s.rgba, s.w, s.h);
export const canvasOf = s => putRgba(s.rgba, s.w, s.h);

/** Aperçu réduit au quart (sens normal et tourné), avec le miroir. */
const cache = new Map();
export async function previewSprites(source, w, h, mirror, scale) {
  const slot = source.id + ':' + w + 'x' + h, key = [source.version, mirror, scale].join(':'), hit = cache.get(slot);
  if (hit && hit.key === key) return hit;
  const sw = Math.max(1, Math.round(w / scale)), sh = Math.max(1, Math.round(h / scale));
  let small = resize(await source.upright(w, h), sw, sh);
  if (mirror) {
    const m = canvas(sw, sh), g = m.getContext('2d');
    g.translate(sw, 0); g.scale(-1, 1); g.drawImage(small, 0, 0); small = m;
  }
  const out = {key, up: small, rot: rotated(small)};
  cache.delete(slot); cache.set(slot, out);
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return out;
}

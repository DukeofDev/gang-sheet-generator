// Pixels d'un design à la taille d'impression : aperçu réduit et sprites d'export (navigateur).
import {mirrorRgba, rotate90Rgba} from './sprite.js';
import {toPlanes} from './psd.js';
import {canvas, resize, rotated, putRgba} from './canvas.js';
import {ajouterContour} from './contour.js';

/** Pixels RGBA du design à w × h, avec le miroir horizontal si demandé. */
export async function entryRgba(source, w, h, mirror) {
  const up = await source.upright(w, h),
    d = up.getContext('2d').getImageData(0, 0, w, h).data;
  return mirror ? mirrorRgba(d, w, h) : new Uint8ClampedArray(d);
}

/** Sprites pour l'export : {w, h, rgba} à l'endroit, et tourné d'un quart de tour si besoin. */
export async function entrySprites(source, w, h, mirror, needRot, bord) {
  let rgba = await entryRgba(source, w, h, mirror),
    W = w,
    H = h;
  if (bord && bord.px > 0) {
    const c = ajouterContour(rgba, w, h, bord.px, bord.couleur);
    rgba = c.rgba;
    W = c.w;
    H = c.h;
  } // contour sur la feuille seulement : les fichiers individuels restent intacts
  return {up: {w: W, h: H, rgba}, rot: needRot ? {w: H, h: W, rgba: rotate90Rgba(rgba, W, H)} : null};
}
export const planesOf = s => toPlanes(s.rgba, s.w, s.h);
export const canvasOf = s => putRgba(s.rgba, s.w, s.h);

/** Aperçu réduit au quart (sens normal et tourné), avec le miroir. */
const cache = new Map();
/** Le design réduit à l'échelle de l'aperçu (miroir et contour compris). */
async function petit(source, w, h, mirror, scale, bp, bord) {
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
    const c = ajouterContour(
      small.getContext('2d').getImageData(0, 0, sw, sh).data,
      sw,
      sh,
      bp,
      bord.couleur
    );
    small = putRgba(c.rgba, c.w, c.h);
  }
  return small;
}
/** Silhouette visible du design (contour compris), une cellule = `cell` pixels : sert au placement serré. */
export async function masqueSilhouette(source, w, h, mirror, cell, bord) {
  const bp = bord && bord.px > 0 ? Math.max(1, Math.round(bord.px / cell)) : 0,
    c = await petit(source, w, h, mirror, cell, bp, bord);
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
    data = new Uint8Array(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = d[i * 4 + 3] >= 32 ? 1 : 0;
  return {gw: c.width, gh: c.height, data};
}
export async function previewSprites(source, w, h, mirror, scale, bord) {
  const bp = bord && bord.px > 0 ? Math.max(1, Math.round(bord.px / scale)) : 0;
  const slot = source.id + ':' + w + 'x' + h,
    key = [source.version, mirror, scale, bp, bp ? bord.couleur.join(',') : ''].join(':'),
    hit = cache.get(slot);
  if (hit && hit.key === key) return hit;
  const small = await petit(source, w, h, mirror, scale, bp, bord);
  const out = {key, up: small, rot: rotated(small)};
  cache.delete(slot);
  cache.set(slot, out);
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return out;
}

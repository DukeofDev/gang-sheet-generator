// Variantes de tailles : mêmes images, autres largeurs, sans rien réimporter (la source est partagée, jamais copiée).
import {dpiInfo} from './dpi.js';
import {fmt} from './units.js';

export const VARIANT_SIZES = [2, 3, 4];
const propres = l =>
  [
    ...new Set(
      (Array.isArray(l) ? l : [])
        .map(Number)
        .filter(n => Number.isFinite(n) && n > 0 && n <= 40)
        .map(n => Math.round(n * 100) / 100)
    )
  ].sort((a, b) => a - b);
/** « chat 3 po » → « chat » : on retire une taille déjà collée au nom pour ne pas les empiler. */
const base = name => name.replace(/\s+\d+(?:[.,]\d+)?\s*po$/i, '').trim() || name;

/** Renvoie les variantes à créer : [{depuisId, widthIn, nom, qty, dpiBas}], sans doublon de (image, largeur). */
export function planVariants(entries, ids, sizes) {
  const t = propres(sizes),
    existing = new Set(entries.map(e => e.source.id + '@' + e.widthIn)),
    plan = [];
  for (const e of entries) {
    if (!ids.has(e.id)) continue;
    for (const w of t) {
      const key = e.source.id + '@' + w;
      if (existing.has(key)) continue;
      existing.add(key);
      const vect = e.source.srcPx === Infinity,
        level = dpiInfo({srcPx: e.source.srcPx, inches: w, vector: vect}).level;
      plan.push({
        fromId: e.id,
        widthIn: w,
        name: base(e.name) + ' ' + fmt(w) + ' po',
        qty: e.qty,
        lowDpi: level === 'bad'
      });
    }
  }
  return plan;
}

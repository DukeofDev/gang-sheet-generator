// Size variants: same images, other widths, without importing anything again (the source is shared, never copied).
import {dpiInfo} from './dpi.js';
import {inch} from './units.js';

export const VARIANT_SIZES = [2, 3, 4];
const cleanSizes = l =>
  [
    ...new Set(
      (Array.isArray(l) ? l : [])
        .map(Number)
        .filter(n => Number.isFinite(n) && n > 0 && n <= 40)
        .map(n => Math.round(n * 100) / 100)
    )
  ].sort((a, b) => a - b);
/** "chat 3 po" -> "chat": a size already attached to the name is removed so sizes do not pile up. */
const base = name => name.replace(/\s+\d+(?:[.,]\d+)?\s*po$/i, '').trim() || name;

/** Returns the variants to create: [{fromId, widthIn, name, qty, lowDpi}], with no duplicate of (image, width). */
export function planVariants(entries, ids, sizes) {
  const t = cleanSizes(sizes),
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
        name: base(e.name) + ' ' + inch(w),
        qty: e.qty,
        lowDpi: level === 'bad'
      });
    }
  }
  return plan;
}

// Composition d'une feuille ligne par ligne : jamais de canvas géant (limite des navigateurs mobiles).

/**
 * Remplit `row` (RGBA, pageW pixels) avec la ligne y de la feuille.
 * @param items [{x, y, w, h, rgba}] designs déjà placés, sans chevauchement
 */
export function composeRow(items, y, pageW, row) {
  row.fill(0);
  for (const it of items) {
    if (y < it.y || y >= it.y + it.h) continue;
    const s = (y - it.y) * it.w * 4;
    row.set(it.rgba.subarray(s, s + it.w * 4), it.x * 4);
  }
}

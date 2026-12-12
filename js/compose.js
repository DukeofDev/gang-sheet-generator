// Composition d'une feuille ligne par ligne : jamais de canvas géant (limite des navigateurs mobiles).

/**
 * Remplit `row` (RGBA, pageW pixels) avec la ligne y de la feuille.
 * @param items [{x, y, w, h, rgba}] designs déjà placés, sans chevauchement
 */
export function composeRow(items, y, pageW, row, superpose = false) {
  row.fill(0);
  for (const it of items) {
    if (y < it.y || y >= it.y + it.h) continue;
    const s = (y - it.y) * it.w * 4;
    if (!superpose) {
      row.set(it.rgba.subarray(s, s + it.w * 4), it.x * 4);
      continue;
    }
    // placement serré : les cadres se chevauchent, les pixels transparents d'un design ne doivent pas effacer celui d'en dessous
    const src = it.rgba;
    for (let i = 0, d = it.x * 4; i < it.w; i++, d += 4) {
      const p = s + i * 4,
        sa = src[p + 3];
      if (!sa) continue;
      const da = row[d + 3];
      if (sa === 255 || !da) {
        row[d] = src[p];
        row[d + 1] = src[p + 1];
        row[d + 2] = src[p + 2];
        row[d + 3] = sa;
        continue;
      }
      const a = sa / 255,
        b = (da / 255) * (1 - a),
        o = a + b;
      row[d] = (src[p] * a + row[d] * b) / o;
      row[d + 1] = (src[p + 1] * a + row[d + 1] * b) / o;
      row[d + 2] = (src[p + 2] * a + row[d + 2] * b) / o;
      row[d + 3] = o * 255;
    }
  }
}

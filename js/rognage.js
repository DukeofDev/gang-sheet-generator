// Cadre des pixels visibles d'une image RGBA : on cherche chaque bord depuis l'extérieur et on s'arrête au premier pixel visible.

/** @returns {{x0, y0, x1, y1}|null} cadre inclusif des pixels dont l'alpha dépasse `seuil`, ou null si l'image est vide. */
export function limitesOpaques(rgba, w, h, seuil = 2) {
  const a = (x, y) => rgba[(y * w + x) * 4 + 3] > seuil;
  const ligne = y => {
    for (let x = 0; x < w; x++) if (a(x, y)) return true;
    return false;
  };
  let y0 = 0;
  while (y0 < h && !ligne(y0)) y0++;
  if (y0 === h) return null;
  let y1 = h - 1;
  while (!ligne(y1)) y1--;
  let x0 = w,
    x1 = -1;
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < x0; x++)
      if (a(x, y)) {
        x0 = x;
        break;
      } // seulement à gauche du meilleur bord trouvé
    for (let x = w - 1; x > x1; x--)
      if (a(x, y)) {
        x1 = x;
        break;
      } // seulement à droite
  }
  return {x0, y0, x1, y1};
}

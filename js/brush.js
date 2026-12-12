// Pinceau de détourage : peint un trait (suite de disques) dans le masque. Sans dépendance au navigateur.

/**
 * Met `value` (0 efface, 1 restaure) dans le masque le long du segment (x0,y0)-(x1,y1), avec un pinceau de rayon r.
 * lock : pixels qui ne peuvent jamais être restaurés (transparents dans l'image d'origine).
 * @returns nombre de pixels modifiés
 */
export function stroke(m, {W, H, x0, y0, x1, y1, r, value, lock = null}) {
  let changed = 0;
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(0.5, r / 2))),
    r2 = r * r;
  for (let s = 0; s <= steps; s++) {
    const cx = x0 + ((x1 - x0) * s) / steps,
      cy = y0 + ((y1 - y0) * s) / steps;
    const ya = Math.max(0, Math.floor(cy - r)),
      yb = Math.min(H - 1, Math.ceil(cy + r));
    const xa = Math.max(0, Math.floor(cx - r)),
      xb = Math.min(W - 1, Math.ceil(cx + r));
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const dx = x - cx,
          dy = y - cy;
        if (dx * dx + dy * dy > r2) continue;
        const i = y * W + x;
        if (m[i] === value || (value === 1 && lock && lock[i])) continue;
        m[i] = value;
        changed++;
      }
  }
  return changed;
}

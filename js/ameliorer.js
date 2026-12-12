// Améliore une photo (JPG surtout) : réduit le bruit sans abîmer les contours, puis rend plus net. Travaille sur une copie RGBA, alpha intact.

/** Moyenne seulement avec les voisins proches en couleur (les contours nets ne sont donc pas floutés). niveau 1 = léger, 2 = fort. */
export function debruiter(d, w, h, niveau) {
  if (!niveau) return d;
  const T = niveau === 1 ? 14 : 28,
    src = d.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3] === 0) continue;
      const r0 = src[i],
        g0 = src[i + 1],
        b0 = src[i + 2];
      let r = r0,
        g = g0,
        b = b0,
        n = 1;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const j = (yy * w + xx) * 4;
          if (src[j + 3] === 0) continue;
          if (Math.abs(src[j] - r0) + Math.abs(src[j + 1] - g0) + Math.abs(src[j + 2] - b0) <= T * 3) {
            r += src[j];
            g += src[j + 1];
            b += src[j + 2];
            n++;
          }
        }
      }
      d[i] = (r / n + 0.5) | 0;
      d[i + 1] = (g / n + 0.5) | 0;
      d[i + 2] = (b / n + 0.5) | 0;
    }
  return d;
}

/** Masque flou : couleur + quantité × (couleur − flou 3×3). quantité 1 = léger, 2 = fort. */
export function rendreNet(d, w, h, niveau) {
  if (!niveau) return d;
  const k = niveau === 1 ? 0.6 : 1.2,
    src = d.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3] === 0) continue;
      for (let c = 0; c < 3; c++) {
        let s = 0,
          n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            s += src[(yy * w + xx) * 4 + c];
            n++;
          }
        }
        const v = src[i + c] + k * (src[i + c] - s / n);
        d[i + c] = v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0;
      }
    }
  return d;
}

export function ameliorer(d, w, h, {debruit = 0, nettete = 0}) {
  debruiter(d, w, h, debruit);
  rendreNet(d, w, h, nettete);
  return d;
}

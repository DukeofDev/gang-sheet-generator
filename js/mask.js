// Détourage : masque (1 = on garde, 0 = transparent) calculé à partir des pixels RGBA d'une image.
// `img` = {d: Uint8ClampedArray RGBA, W, H}. Aucune dépendance au navigateur.

/**
 * Marque en `value` les pixels dont la couleur est proche de `ref` (distance RGB <= tol).
 * contig = true : seulement les pixels connectés aux points de départ `seeds` ; sinon toute l'image.
 */
export function flood(img, m, seeds, ref, tol, value, contig) {
  const {d, W, H} = img,
    n = W * H,
    t2 = tol * tol,
    r = ref[0],
    g = ref[1],
    b = ref[2];
  const hit = i => {
    const o = i * 4;
    if (d[o + 3] < 16) return value === 0;
    const dr = d[o] - r,
      dg = d[o + 1] - g,
      db = d[o + 2] - b;
    return dr * dr + dg * dg + db * db <= t2;
  };
  if (!contig) {
    for (let i = 0; i < n; i++) if (hit(i)) m[i] = value;
    return;
  }
  const seen = new Uint8Array(n),
    st = new Int32Array(n);
  let sp = 0;
  for (const s of seeds)
    if (!seen[s] && hit(s)) {
      seen[s] = 1;
      st[sp++] = s;
    }
  while (sp) {
    const p = st[--sp],
      x = p % W;
    m[p] = value;
    if (x > 0 && !seen[p - 1] && hit(p - 1)) {
      seen[p - 1] = 1;
      st[sp++] = p - 1;
    }
    if (x < W - 1 && !seen[p + 1] && hit(p + 1)) {
      seen[p + 1] = 1;
      st[sp++] = p + 1;
    }
    if (p >= W && !seen[p - W] && hit(p - W)) {
      seen[p - W] = 1;
      st[sp++] = p - W;
    }
    if (p < n - W && !seen[p + W] && hit(p + W)) {
      seen[p + W] = 1;
      st[sp++] = p + W;
    }
  }
}

/** Fond automatique : couleur dominante du pourtour, retirée de proche en proche depuis les bords. */
export function autoMask(img, tol) {
  const {d, W, H} = img,
    n = W * H,
    m = new Uint8Array(n);
  for (let i = 0; i < n; i++) m[i] = d[i * 4 + 3] >= 16 ? 1 : 0;
  const seeds = [];
  for (let x = 0; x < W; x++) {
    seeds.push(x);
    if (H > 1) seeds.push((H - 1) * W + x);
  }
  for (let y = 1; y < H - 1; y++) {
    seeds.push(y * W);
    if (W > 1) seeds.push(y * W + W - 1);
  }
  const bins = new Map();
  let isOpaque = 0;
  for (const i of seeds) {
    const o = i * 4;
    if (d[o + 3] < 16) continue;
    isOpaque++;
    const k = ((d[o] >> 4) << 8) | ((d[o + 1] >> 4) << 4) | (d[o + 2] >> 4),
      e = bins.get(k);
    if (e) {
      e[0]++;
      e[1] += d[o];
      e[2] += d[o + 1];
      e[3] += d[o + 2];
    } else bins.set(k, [1, d[o], d[o + 1], d[o + 2]]);
  }
  if (isOpaque < seeds.length * 0.3) return m; // le fond est déjà transparent
  let best = null;
  for (const e of bins.values()) if (!best || e[0] > best[0]) best = e;
  flood(img, m, seeds, [best[1] / best[0], best[2] / best[0], best[3] / best[0]], tol, 0, true);
  return m;
}

/** Contracte le masque de r pixels (voisins 4). Le bord de l'image ne compte pas comme du vide. */
export function erode(m, W, H, r) {
  let a = m;
  for (let k = 0; k < r; k++) {
    const b = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        b[i] =
          a[i] &&
          (x === 0 || a[i - 1]) &&
          (x === W - 1 || a[i + 1]) &&
          (y === 0 || a[i - W]) &&
          (y === H - 1 || a[i + W])
            ? 1
            : 0;
      }
    a = b;
  }
  return a;
}

/**
 * Image + masque -> pixels RGBA.
 * soft : largeur du bord adouci en pixels (0 = net, true = 1, 2 = dégradé de 2 px), vers l'intérieur seulement.
 */
export function buildCutData(img, m, soft) {
  const {d, W, H} = img,
    out = new Uint8ClampedArray(d.length),
    r = soft === true ? 1 : Math.max(0, Math.floor(+soft || 0));
  let sat = null;
  if (r > 0) {
    // somme du masque sur une fenêtre : image intégrale
    const S = W + 1;
    sat = new Int32Array(S * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) {
        row += m[y * W + x];
        sat[(y + 1) * S + x + 1] = sat[y * S + x + 1] + row;
      }
    }
  }
  const total = (2 * r + 1) * (2 * r + 1);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        o = i * 4;
      if (!m[i]) continue;
      out[o] = d[o];
      out[o + 1] = d[o + 1];
      out[o + 2] = d[o + 2];
      let a = 255;
      if (r > 0 && x >= r && y >= r && x < W - r && y < H - r) {
        const S = W + 1,
          s =
            sat[(y + r + 1) * S + x + r + 1] -
            sat[(y - r) * S + x + r + 1] -
            sat[(y + r + 1) * S + x - r] +
            sat[(y - r) * S + x - r];
        if (s < total) a = Math.round((s * 255) / total);
      }
      out[o + 3] = a;
    }
  return out;
}

/** Masque binaire d'une image qui a déjà de la transparence. */
export function alphaMask(img, threshold = 128) {
  const {d, W, H} = img,
    m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] >= threshold ? 1 : 0;
  return m;
}

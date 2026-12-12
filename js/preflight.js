// Préflight d'impression : détecte ce qui s'imprime mal (pixels semi-transparents, poussière, blanc sur blanc, lignes trop fines)
// et corrige ce qui peut l'être. Pixels RGBA seulement, aucune dépendance au navigateur.
const A_VISIBLE = 10,
  A_PLEIN = 245,
  A_SOLIDE = 128,
  AIRE_POUSSIERE = 6,
  AIRE_SUJET_MIN = 200,
  BLANC = 240;

/** Largeur minimale d'un trait, en pixels, pour un DPI donné (0,3 mm par défaut), jamais sous 2 px. */
export const minPx = (dpi, mm = 0.3) => Math.max(2, Math.round((mm / 25.4) * dpi));

/** Masque binaire des pixels solides (alpha ≥ 128), éventuellement sous-échantillonné par pas f. */
function masque(d, w, h, f) {
  const sw = Math.ceil(w / f),
    sh = Math.ceil(h / f),
    m = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) m[y * sw + x] = d[(y * f * w + x * f) * 4 + 3] >= A_SOLIDE ? 1 : 0;
  return {m, w: sw, h: sh};
}
/** Composantes connectées (4 voisins) : renvoie {label, aires}. */
function composantes(m, w, h) {
  const label = new Int32Array(w * h),
    aires = [0],
    pile = new Int32Array(w * h);
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || label[i]) continue;
    const id = aires.length;
    let sp = 0,
      aire = 0;
    pile[sp++] = i;
    label[i] = id;
    while (sp) {
      const p = pile[--sp];
      aire++;
      const x = p % w,
        y = (p - x) / w;
      if (x > 0 && m[p - 1] && !label[p - 1]) {
        label[p - 1] = id;
        pile[sp++] = p - 1;
      }
      if (x < w - 1 && m[p + 1] && !label[p + 1]) {
        label[p + 1] = id;
        pile[sp++] = p + 1;
      }
      if (y > 0 && m[p - w] && !label[p - w]) {
        label[p - w] = id;
        pile[sp++] = p - w;
      }
      if (y < h - 1 && m[p + w] && !label[p + w]) {
        label[p + w] = id;
        pile[sp++] = p + w;
      }
    }
    aires.push(aire);
  }
  return {label, aires};
}
/** Pixels solides qui disparaissent après une ouverture k × k : les parties plus fines que k pixels. */
function fins(m, w, h, k) {
  const e1 = new Uint8Array(m.length),
    e = new Uint8Array(m.length),
    d1 = new Uint8Array(m.length),
    o = new Uint8Array(m.length);
  const hor = (src, dst, erode) => {
    for (let y = 0; y < h; y++) {
      const r = y * w,
        S = new Int32Array(w + 1);
      for (let x = 0; x < w; x++) S[x + 1] = S[x] + src[r + x];
      for (let x = 0; x < w; x++) {
        if (erode) dst[r + x] = x + k <= w && S[x + k] - S[x] === k ? 1 : 0;
        else dst[r + x] = S[x + 1] - S[Math.max(0, x - k + 1)] > 0 ? 1 : 0;
      }
    }
  };
  const ver = (src, dst, erode) => {
    for (let x = 0; x < w; x++) {
      const S = new Int32Array(h + 1);
      for (let y = 0; y < h; y++) S[y + 1] = S[y] + src[y * w + x];
      for (let y = 0; y < h; y++) {
        if (erode) dst[y * w + x] = y + k <= h && S[y + k] - S[y] === k ? 1 : 0;
        else dst[y * w + x] = S[y + 1] - S[Math.max(0, y - k + 1)] > 0 ? 1 : 0;
      }
    }
  };
  hor(m, e1, true);
  ver(e1, e, true);
  hor(e, d1, false);
  ver(d1, o, false);
  let n = 0;
  for (let i = 0; i < m.length; i++) if (m[i] && !o[i]) n++;
  return n;
}

/**
 * @param {Uint8ClampedArray} d RGBA, @param {number} w @param {number} h
 * @param {{dpi:number, maxPx?:number, mm?:number}} o  dpi = DPI réel de l'image à la taille d'impression
 * @returns {{semiRatio:number, isoles:number, blancRatio:number, finRatio:number}}
 */
export function analyser(d, w, h, {dpi, maxPx = 4_000_000, mm = 0.3}) {
  let visibles = 0,
    semi = 0,
    solides = 0,
    blancs = 0;
  for (let i = 0; i < w * h; i++) {
    const a = d[i * 4 + 3];
    if (a >= A_VISIBLE) {
      visibles++;
      if (a <= A_PLEIN) semi++;
    }
    if (a >= A_SOLIDE) {
      solides++;
      if (Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) >= BLANC) blancs++;
    }
  }
  if (!visibles || !solides) return {semiRatio: 0, isoles: 0, blancRatio: 0, finRatio: 0};
  const f = w * h > maxPx ? Math.ceil(Math.sqrt((w * h) / maxPx)) : 1,
    {m, w: sw, h: sh} = masque(d, w, h, f);
  const {aires} = composantes(m, sw, sh),
    plusGrand = Math.max(...aires, 0),
    seuilAire = Math.max(1, Math.floor(AIRE_POUSSIERE / (f * f)));
  const isoles =
    plusGrand >= AIRE_SUJET_MIN / (f * f) ? aires.slice(1).filter(a => a <= seuilAire).length : 0;
  let msolides = 0;
  for (let i = 0; i < m.length; i++) msolides += m[i];
  const k = minPx(dpi / f, mm),
    finRatio = msolides ? fins(m, sw, sh, k) / msolides : 0;
  return {semiRatio: semi / visibles, isoles, blancRatio: blancs / solides, finRatio};
}

/** Alpha tout ou rien : sous le seuil → transparent, sinon opaque. Renvoie le nombre de pixels changés. */
export function appliquerSeuilAlpha(d, seuil = 128) {
  let n = 0;
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i];
    if (a === 0 || a === 255) continue;
    d[i] = a >= seuil ? 255 : 0;
    n++;
  }
  return n;
}
/** Efface les îlots minuscules loin du sujet (si le sujet est assez grand). Renvoie le nombre d'îlots retirés. */
export function retirerIsoles(d, w, h) {
  const {m} = masque(d, w, h, 1),
    {label, aires} = composantes(m, w, h);
  if (Math.max(...aires, 0) < AIRE_SUJET_MIN) return 0;
  const sup = new Set(aires.map((a, i) => (i && a <= AIRE_POUSSIERE ? i : 0)).filter(Boolean));
  for (let i = 0; i < label.length; i++) if (sup.has(label[i])) d[i * 4 + 3] = 0;
  return sup.size;
}

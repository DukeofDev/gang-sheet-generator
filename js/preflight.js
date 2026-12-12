// Préflight d'impression : détecte ce qui s'imprime mal (pixels semi-transparents, poussière, blanc sur blanc, lignes trop fines)
// et corrige ce qui peut l'être. Pixels RGBA seulement, aucune dépendance au navigateur.
const ALPHA_VISIBLE = 10,
  ALPHA_FULL = 245,
  ALPHA_SOLID = 128,
  DUST_AREA = 6,
  MIN_SUBJECT_AREA = 200,
  WHITE = 240;

/** Largeur minimale d'un trait, en pixels, pour un DPI donné (0,3 mm par défaut), jamais sous 2 px. */
export const minPx = (dpi, mm = 0.3) => Math.max(2, Math.round((mm / 25.4) * dpi));

/** Masque binaire des pixels solides (alpha ≥ 128), éventuellement sous-échantillonné par pas f. */
function mask(d, w, h, f) {
  const sw = Math.ceil(w / f),
    sh = Math.ceil(h / f),
    m = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) m[y * sw + x] = d[(y * f * w + x * f) * 4 + 3] >= ALPHA_SOLID ? 1 : 0;
  return {m, w: sw, h: sh};
}
/** Connected components (4 neighbours): returns {label, areas}. */
function components(m, w, h) {
  const label = new Int32Array(w * h),
    areas = [0],
    stack = new Int32Array(w * h);
  let sp = 0,
    id = 0;
  const visit = q => {
    if (!m[q] || label[q]) return;
    label[q] = id;
    stack[sp++] = q;
  };
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || label[i]) continue;
    id = areas.length;
    let area = 0;
    visit(i);
    while (sp) {
      const p = stack[--sp],
        x = p % w,
        y = (p - x) / w;
      area++;
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (y > 0) visit(p - w);
      if (y < h - 1) visit(p + w);
    }
    areas.push(area);
  }
  return {label, areas};
}
/** Solid pixels that disappear after a k x k opening: the parts thinner than k pixels. */
function thinPixels(m, w, h, k) {
  const e1 = new Uint8Array(m.length),
    e = new Uint8Array(m.length),
    d1 = new Uint8Array(m.length),
    o = new Uint8Array(m.length);
  const horizontalPass = (src, dst, erode) => {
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
  const verticalPass = (src, dst, erode) => {
    for (let x = 0; x < w; x++) {
      const S = new Int32Array(h + 1);
      for (let y = 0; y < h; y++) S[y + 1] = S[y] + src[y * w + x];
      for (let y = 0; y < h; y++) {
        if (erode) dst[y * w + x] = y + k <= h && S[y + k] - S[y] === k ? 1 : 0;
        else dst[y * w + x] = S[y + 1] - S[Math.max(0, y - k + 1)] > 0 ? 1 : 0;
      }
    }
  };
  horizontalPass(m, e1, true);
  verticalPass(e1, e, true);
  horizontalPass(e, d1, false);
  verticalPass(d1, o, false);
  let n = 0;
  for (let i = 0; i < m.length; i++) if (m[i] && !o[i]) n++;
  return n;
}

/**
 * @param {Uint8ClampedArray} d RGBA, @param {number} w @param {number} h
 * @param {{dpi:number, maxPx?:number, mm?:number}} o  dpi = DPI réel de l'image à la taille d'impression
 * @returns {{semiRatio:number, isoles:number, whiteRatio:number, thinRatio:number}}
 */
export function analyze(d, w, h, {dpi, maxPx = 4_000_000, mm = 0.3}) {
  let visible = 0,
    semiTransparent = 0,
    solidMask = 0,
    whites = 0;
  for (let i = 0; i < w * h; i++) {
    const a = d[i * 4 + 3];
    if (a >= ALPHA_VISIBLE) {
      visible++;
      if (a <= ALPHA_FULL) semiTransparent++;
    }
    if (a >= ALPHA_SOLID) {
      solidMask++;
      if (Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) >= WHITE) whites++;
    }
  }
  if (!visible || !solidMask) return {semiRatio: 0, isolated: 0, whiteRatio: 0, thinRatio: 0};
  const f = w * h > maxPx ? Math.ceil(Math.sqrt((w * h) / maxPx)) : 1,
    {m, w: sw, h: sh} = mask(d, w, h, f);
  const {areas} = components(m, sw, sh),
    largestArea = Math.max(...areas, 0),
    areaThreshold = Math.max(1, Math.floor(DUST_AREA / (f * f)));
  const isolated =
    largestArea >= MIN_SUBJECT_AREA / (f * f) ? areas.slice(1).filter(a => a <= areaThreshold).length : 0;
  let solidCount = 0;
  for (let i = 0; i < m.length; i++) solidCount += m[i];
  const k = minPx(dpi / f, mm),
    thinRatio = solidCount ? thinPixels(m, sw, sh, k) / solidCount : 0;
  return {semiRatio: semiTransparent / visible, isolated, whiteRatio: whites / solidMask, thinRatio};
}

/** Alpha tout ou rien : sous le seuil → transparent, sinon opaque. Renvoie le nombre de pixels changés. */
export function applyAlphaThreshold(d, threshold = 128) {
  let n = 0;
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i];
    if (a === 0 || a === 255) continue;
    d[i] = a >= threshold ? 255 : 0;
    n++;
  }
  return n;
}
/** Efface les îlots minuscules loin du sujet (si le sujet est assez grand). Renvoie le nombre d'îlots retirés. */
export function removeIsolated(d, w, h) {
  const {m} = mask(d, w, h, 1),
    {label, areas} = components(m, w, h);
  if (Math.max(...areas, 0) < MIN_SUBJECT_AREA) return 0;
  const sup = new Set(areas.map((a, i) => (i && a <= DUST_AREA ? i : 0)).filter(Boolean));
  for (let i = 0; i < label.length; i++) if (sup.has(label[i])) d[i * 4 + 3] = 0;
  return sup.size;
}

// Largeur × hauteur d'un design, avec proportions liées ou déliées. `hk` = étirement de la hauteur (1 = proportions de l'image).
export const HEIGHT_SCALE_MIN = 0.2,
  HEIGHT_SCALE_MAX = 5,
  MIN_WIDTH = 0.25,
  MAX_WIDTH = 40;
const heightScale = e => (e.heightScale > 0 ? e.heightScale : 1);
const bestCandidate = v => Number.isFinite(v) && v > 0;
const r2 = v => Math.round(v * 1e6) / 1e6;

export const heightIn = e => (e.widthIn / e.source.ratio) * heightScale(e);
export const isStretched = e => Math.abs(heightScale(e) - 1) > 1e-3;
export function restoreOriginalProportions(e) {
  e.heightScale = 1;
}

/** Largeur en pouces. Lié : la hauteur suit. Délié : la hauteur reste, l'image s'étire. Renvoie false si la valeur est refusée. */
export function changeWidth(e, w, linked) {
  if (!bestCandidate(w)) return false;
  const h = heightIn(e);
  w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w));
  if (linked) {
    e.widthIn = r2(w);
    return true;
  }
  const k = (h * e.source.ratio) / w;
  if (k > HEIGHT_SCALE_MAX || k < HEIGHT_SCALE_MIN) {
    w = (h * e.source.ratio) / Math.min(HEIGHT_SCALE_MAX, Math.max(HEIGHT_SCALE_MIN, k));
    w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w));
  }
  e.widthIn = r2(w);
  e.heightScale = (h * e.source.ratio) / e.widthIn;
  return true;
}
/** Hauteur en pouces. Lié : la largeur suit. Délié : la largeur reste, l'image s'étire. */
export function changeHeight(e, h, linked) {
  if (!bestCandidate(h)) return false;
  h = Math.max(MIN_WIDTH, h);
  if (linked) {
    e.widthIn = r2(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, (h * e.source.ratio) / heightScale(e))));
    return true;
  }
  e.heightScale = Math.min(HEIGHT_SCALE_MAX, Math.max(HEIGHT_SCALE_MIN, (h * e.source.ratio) / e.widthIn));
  return true;
}
/** Largeur « équivalente » pour le calcul du DPI : la direction la plus étirée limite la netteté. */
export const inchesPourDpi = e => Math.max(e.widthIn, heightIn(e) * e.source.ratio);

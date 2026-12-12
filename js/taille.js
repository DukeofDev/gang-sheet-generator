// Largeur × hauteur d'un design, avec proportions liées ou déliées. `hk` = étirement de la hauteur (1 = proportions de l'image).
export const HK_MIN = 0.2,
  HK_MAX = 5,
  LARGEUR_MIN = 0.25,
  LARGEUR_MAX = 40;
const hk = e => (e.hk > 0 ? e.hk : 1);
const bon = v => Number.isFinite(v) && v > 0;
const r2 = v => Math.round(v * 1e6) / 1e6;

export const hauteurIn = e => (e.widthIn / e.source.ratio) * hk(e);
export const estEtire = e => Math.abs(hk(e) - 1) > 1e-3;
export function proportionsOrigine(e) {
  e.hk = 1;
}

/** Largeur en pouces. Lié : la hauteur suit. Délié : la hauteur reste, l'image s'étire. Renvoie false si la valeur est refusée. */
export function changerLargeur(e, w, lie) {
  if (!bon(w)) return false;
  const h = hauteurIn(e);
  w = Math.min(LARGEUR_MAX, Math.max(LARGEUR_MIN, w));
  if (lie) {
    e.widthIn = r2(w);
    return true;
  }
  const k = (h * e.source.ratio) / w;
  if (k > HK_MAX || k < HK_MIN) {
    w = (h * e.source.ratio) / Math.min(HK_MAX, Math.max(HK_MIN, k));
    w = Math.min(LARGEUR_MAX, Math.max(LARGEUR_MIN, w));
  }
  e.widthIn = r2(w);
  e.hk = (h * e.source.ratio) / e.widthIn;
  return true;
}
/** Hauteur en pouces. Lié : la largeur suit. Délié : la largeur reste, l'image s'étire. */
export function changerHauteur(e, h, lie) {
  if (!bon(h)) return false;
  h = Math.max(LARGEUR_MIN, h);
  if (lie) {
    e.widthIn = r2(Math.min(LARGEUR_MAX, Math.max(LARGEUR_MIN, (h * e.source.ratio) / hk(e))));
    return true;
  }
  e.hk = Math.min(HK_MAX, Math.max(HK_MIN, (h * e.source.ratio) / e.widthIn));
  return true;
}
/** Largeur « équivalente » pour le calcul du DPI : la direction la plus étirée limite la netteté. */
export const inchesPourDpi = e => Math.max(e.widthIn, hauteurIn(e) * e.source.ratio);

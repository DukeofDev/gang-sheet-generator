// Réglages de vectorisation : préréglages, simplification des tracés, avertissement de poids.

export const MAX_SHAPES = 2000;

export const PRESETS = {
  logo: {label: 'Design plat / logo', ncol: 8, simp: 45, minArea: 12, noise: 1},
  photo: {label: 'Photo', ncol: 16, simp: 70, minArea: 40, noise: 2}
};

/** Curseur 0-100 -> réglages du traceur : 0 garde tous les détails, 100 simplifie le plus. */
export function simplifyParams(s) {
  const v = Math.min(100, Math.max(0, +s || 0));
  return {ltres: 0.5 * Math.pow(6, v / 100), pathomit: Math.round(6 + v * 0.3)};
}

const nb = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
/** Texte d'avertissement si le SVG a trop de formes, sinon null. */
export function svgWarning(shapes) {
  if (!(shapes > MAX_SHAPES)) return null;
  return (
    'SVG lourd : ' +
    nb(shapes) +
    ' formes (idéal : ' +
    nb(MAX_SHAPES) +
    ' au plus). Essaie le préréglage « Photo », moins de couleurs, ou ignore plus de petites formes.'
  );
}

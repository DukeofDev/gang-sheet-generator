// Résolution réelle d'un design imprimé : pixels de l'image source ÷ pouces imprimés.
import {t} from './i18n.js';
import {inch} from './units.js';

export const effectiveDpi = (srcPx, inches) => Math.round(srcPx / inches);

/** Plus grande largeur (en po, arrondie vers le bas au centième) qui garde `dpi` DPI. */
export const maxInches = (srcPx, dpi = 300) => Math.floor((srcPx / dpi) * 100 + 1e-9) / 100;

/** 'ok' (vert) dès 300 DPI, 'warn' (orange) de 200 à 299, 'bad' (rouge) en dessous. */
export function dpiLevel(dpi) {
  if (dpi >= 300) return 'ok';
  return dpi >= 200 ? 'warn' : 'bad';
}

/**
 * Résumé affiché dans la liste des designs.
 * @param {{srcPx?:number, inches:number, vector?:boolean}} o
 */
export function dpiInfo({srcPx, inches, vector = false}) {
  if (vector)
    return {dpi: Infinity, level: 'ok', maxIn: Infinity, vector: true, text: t('dpi.vectorNoLimit')};
  const dpi = effectiveDpi(srcPx, inches),
    maxIn = maxInches(srcPx);
  return {dpi, level: dpiLevel(dpi), maxIn, vector: false, text: t('dpi.max', {dpi, max: inch(maxIn)})};
}

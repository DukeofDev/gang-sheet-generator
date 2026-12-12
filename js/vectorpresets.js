import {t} from './i18n.js';
// Vectorisation settings: presets, path simplification, weight warning.

export const MAX_SHAPES = 2000;

export const PRESETS = {
  logo: {label: t('preset.flatLogo'), ncol: 8, simp: 45, minArea: 12, noise: 1},
  photo: {label: t('preset.photo'), ncol: 16, simp: 70, minArea: 40, noise: 2}
};

/** 0-100 slider -> tracer settings: 0 keeps every detail, 100 simplifies the most. */
export function simplifyParams(s) {
  const v = Math.min(100, Math.max(0, +s || 0));
  return {ltres: 0.5 * Math.pow(6, v / 100), pathomit: Math.round(6 + v * 0.3)};
}

const nb = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
/** Warning text if the SVG has too many shapes, otherwise null. */
export function svgWarning(shapes) {
  if (!(shapes > MAX_SHAPES)) return null;
  return t('preset.heavySvg', {shapes: nb(shapes), max: nb(MAX_SHAPES)});
}

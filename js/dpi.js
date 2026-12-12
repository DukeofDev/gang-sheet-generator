// Real resolution of a printed design: source image pixels / printed inches.
import {t} from './i18n.js';
import {inch} from './units.js';

export const effectiveDpi = (srcPx, inches) => Math.round(srcPx / inches);

/** Largest width (in inches, rounded down to the hundredth) that keeps `dpi` DPI. */
export const maxInches = (srcPx, dpi = 300) => Math.floor((srcPx / dpi) * 100 + 1e-9) / 100;

/** 'ok' (green) from 300 DPI, 'warn' (orange) from 200 to 299, 'bad' (red) below. */
export function dpiLevel(dpi) {
  if (dpi >= 300) return 'ok';
  return dpi >= 200 ? 'warn' : 'bad';
}

/**
 * Summary displayed in the design list.
 * @param {{srcPx?:number, inches:number, vector?:boolean}} o
 */
export function dpiInfo({srcPx, inches, vector = false}) {
  if (vector)
    return {dpi: Infinity, level: 'ok', maxIn: Infinity, vector: true, text: t('dpi.vectorNoLimit')};
  const dpi = effectiveDpi(srcPx, inches),
    maxIn = maxInches(srcPx);
  return {dpi, level: dpiLevel(dpi), maxIn, vector: false, text: t('dpi.max', {dpi, max: inch(maxIn)})};
}

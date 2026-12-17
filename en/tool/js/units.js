import {t, getLocale} from './i18n.js';
// Units and conversions. All print calculation is done in pixels at 300 DPI.
export const DPI = 300;
export const PER_INCH = {in: 1, cm: 2.54, mm: 25.4};

export const mmToIn = mm => mm / 25.4;
export const inToMm = inches => inches * 25.4;
/** Millimetres -> pixels, rounded up (a margin must never be smaller than requested). */
export const mmToPx = (mm, dpi = DPI) => Math.max(0, Math.ceil((mm / 25.4) * dpi - 1e-6));
export const inToPx = (inches, dpi = DPI) => Math.round(inches * dpi);
export const pxToIn = (px, dpi = DPI) => px / dpi;

/** 1.5 -> « 1,5 » in French, « 1.5 » in English (3 decimals at most). */
export const fmt = v => {
  const text = String(Math.round(v * 1000) / 1000);
  return getLocale() === 'fr' ? text.replace('.', ',') : text;
};
/** « 2 po » / « 2 in ». */
export const inch = v => fmt(v) + ' ' + t('unit.in');
/** « 8,5 × 11 po » / « 8.5 × 11 in ». */
export const dims = (w, h) => fmt(w) + ' × ' + fmt(h) + ' ' + t('unit.in');
/** "1,5" or "1.5" -> 1.5; NaN if unreadable. */
export function parseNum(text) {
  const v = parseFloat(String(text).trim().replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
}

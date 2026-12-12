// Formats de feuille (en pouces) et conversion en pixels à 300 DPI.
import {t} from './i18n.js';
import {DPI, dims} from './units.js';

export const PRESETS = [
  {id: '8.5x11', w: 8.5, h: 11, label: dims(8.5, 11), note: ''},
  {id: '8.5x14', w: 8.5, h: 14, label: dims(8.5, 14), note: ''},
  {id: '11x17', w: 11, h: 17, label: dims(11, 17), note: ''},
  {id: '13x19', w: 13, h: 19, label: dims(13, 19), note: 'sublimation'},
  {id: '22x24', w: 22, h: 24, label: dims(22, 24), note: 'DTF gang sheet'}
];
export const presetById = id => PRESETS.find(p => p.id === id);

/** 8.5, 11 -> « 8.5x11 » (sert dans les noms de fichiers). */
export const sheetId = (w, h) => +w + 'x' + +h;
export const sheetPx = (w, h) => ({W: Math.round(w * DPI), H: Math.round(h * DPI)});

const MIN = 1,
  MAX = 60,
  MAX_AREA = 1500;
/** Taille personnalisée : {ok:true, w, h, id} ou {ok:false, why}. */
export function customSheet(w, h) {
  if (!(w >= MIN && w <= MAX && h >= MIN && h <= MAX)) return {ok: false, why: t('sheets.sizeRange')};
  if (w * h > MAX_AREA)
    return {
      ok: false,
      why: t('sheets.tooLarge', {MAX_AREA})
    };
  return {ok: true, w, h, id: sheetId(w, h)};
}

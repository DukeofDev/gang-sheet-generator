// Formats de feuille (en pouces) et conversion en pixels à 300 DPI.
import {DPI} from './units.js';

export const PRESETS = [
  {id: '8.5x11', w: 8.5, h: 11, label: '8,5 × 11 po', note: ''},
  {id: '8.5x14', w: 8.5, h: 14, label: '8,5 × 14 po', note: ''},
  {id: '11x17', w: 11, h: 17, label: '11 × 17 po', note: ''},
  {id: '13x19', w: 13, h: 19, label: '13 × 19 po', note: 'sublimation'},
  {id: '22x24', w: 22, h: 24, label: '22 × 24 po', note: 'DTF gang sheet'}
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
  if (!(w >= MIN && w <= MAX && h >= MIN && h <= MAX))
    return {ok: false, why: 'Largeur et hauteur : entre 1 et 60 po.'};
  if (w * h > MAX_AREA)
    return {
      ok: false,
      why: 'Feuille trop grande pour le navigateur (surface maximale : ' + MAX_AREA + ' po²).'
    };
  return {ok: true, w, h, id: sheetId(w, h)};
}

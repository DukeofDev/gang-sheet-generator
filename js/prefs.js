// Réglages mémorisés sur l'appareil (jamais envoyés nulle part) : thème, mode, feuille, marge, espace.
import {THEMES} from './themes.js';
import {PRESETS} from './sheets.js';

export const MODES = {
  sublimation: {label: 'Sublimation', mirror: true, sheet: '13x19'},
  dtf: {label: 'DTF', mirror: false, sheet: '22x24'}
};
export const DEFAUTS = {
  theme: 'graphite-menthe',
  scheme: 'auto',
  mode: 'sublimation',
  sheet: '8.5x11',
  margin: '6,35',
  gap: '3',
  prix: '',
  bord: '0',
  bordCol: '#ffffff',
  decoupe: false,
  placement: 'rect',
  pdfVec: true
};
const CLE = 'gsg.prefs';

export const reglagesDuMode = mode => {
  const m = MODES[mode] || MODES.sublimation;
  return {mirror: m.mirror, sheet: m.sheet};
};

const mm = v => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 50;
};

/** Lit les préférences ; toute valeur invalide retombe sur son défaut. */
export function chargerPrefs(stockage) {
  let brut = {};
  try {
    brut = JSON.parse((stockage && stockage.getItem(CLE)) || '{}') || {};
  } catch {
    brut = {};
  }
  const p = {...DEFAUTS};
  if (THEMES.some(t => t.id === brut.theme)) p.theme = brut.theme;
  if (['auto', 'clair', 'sombre'].includes(brut.scheme)) p.scheme = brut.scheme;
  if (brut.mode in MODES) p.mode = brut.mode;
  if (brut.sheet === 'custom' || PRESETS.some(x => x.id === brut.sheet)) p.sheet = brut.sheet;
  if (mm(brut.margin)) p.margin = String(brut.margin);
  if (mm(brut.gap)) p.gap = String(brut.gap);
  if (typeof brut.prix === 'string' && brut.prix.length <= 12 && /^[\d.,\s$]*$/.test(brut.prix))
    p.prix = brut.prix;
  if (mm(brut.bord) && parseFloat(String(brut.bord).replace(',', '.')) <= 5) p.bord = String(brut.bord);
  if (typeof brut.bordCol === 'string' && /^#[0-9a-f]{6}$/i.test(brut.bordCol))
    p.bordCol = brut.bordCol.toLowerCase();
  if (brut.decoupe === true) p.decoupe = true;
  if (brut.placement === 'contour') p.placement = 'contour';
  if (brut.pdfVec === false) p.pdfVec = false;
  return p;
}

/** Renvoie true si c'est enregistré (false si le navigateur refuse : navigation privée, stockage plein). */
export function enregistrerPrefs(stockage, prefs) {
  try {
    stockage.setItem(CLE, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

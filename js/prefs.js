// Réglages mémorisés sur l'appareil (jamais envoyés nulle part) : thème, mode, feuille, marge, espace.
import {THEMES} from './themes.js';
import {PRESETS} from './sheets.js';
import {upgradePrefs} from './legacy.js';

export const MODES = {
  sublimation: {label: 'Sublimation', mirror: true, sheet: '13x19'},
  dtf: {label: 'DTF', mirror: false, sheet: '22x24'}
};
export const DEFAULTS = {
  theme: 'graphite-menthe',
  scheme: 'auto',
  language: 'auto',
  mode: 'sublimation',
  sheet: '8.5x11',
  margin: '6,35',
  gap: '3',
  price: '',
  outline: '0',
  outlineColor: '#ffffff',
  cutLines: false,
  placement: 'rect',
  pdfVec: true
};
const STORAGE_KEY = 'gsg.prefs';

export const modeSettings = mode => {
  const m = MODES[mode] || MODES.sublimation;
  return {mirror: m.mirror, sheet: m.sheet};
};

const mm = v => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 50;
};

/** Lit les préférences ; toute valeur invalide retombe sur son défaut. */
export function loadPrefs(storage) {
  let raw = {};
  try {
    raw = upgradePrefs(JSON.parse((storage && storage.getItem(STORAGE_KEY)) || '{}') || {});
  } catch {
    raw = {};
  }
  const p = {...DEFAULTS};
  if (THEMES.some(t => t.id === raw.theme)) p.theme = raw.theme;
  if (['auto', 'light', 'dark'].includes(raw.scheme)) p.scheme = raw.scheme;
  if (['auto', 'fr', 'en'].includes(raw.language)) p.language = raw.language;
  if (raw.mode in MODES) p.mode = raw.mode;
  if (raw.sheet === 'custom' || PRESETS.some(x => x.id === raw.sheet)) p.sheet = raw.sheet;
  if (mm(raw.margin)) p.margin = String(raw.margin);
  if (mm(raw.gap)) p.gap = String(raw.gap);
  if (typeof raw.price === 'string' && raw.price.length <= 12 && /^[\d.,\s$]*$/.test(raw.price))
    p.price = raw.price;
  if (mm(raw.outline) && parseFloat(String(raw.outline).replace(',', '.')) <= 5)
    p.outline = String(raw.outline);
  if (typeof raw.outlineColor === 'string' && /^#[0-9a-f]{6}$/i.test(raw.outlineColor))
    p.outlineColor = raw.outlineColor.toLowerCase();
  if (raw.cutLines === true) p.cutLines = true;
  if (raw.placement === 'contour') p.placement = 'contour';
  if (raw.pdfVec === false) p.pdfVec = false;
  return p;
}

/** Renvoie true si c'est enregistré (false si le navigateur refuse : navigation privée, stockage plein). */
export function savePrefs(storage, prefs) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

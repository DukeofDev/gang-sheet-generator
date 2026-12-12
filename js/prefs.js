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

const asNumber = v => parseFloat(String(v).replace(',', '.'));

/** For each stored preference: returns the cleaned value, or undefined when it is invalid (the default is kept). */
const PREF_SANITIZERS = {
  theme: v => (THEMES.some(t => t.id === v) ? v : undefined),
  scheme: v => (['auto', 'light', 'dark'].includes(v) ? v : undefined),
  language: v => (['auto', 'fr', 'en'].includes(v) ? v : undefined),
  mode: v => (typeof v === 'string' && Object.hasOwn(MODES, v) ? v : undefined),
  sheet: v => (v === 'custom' || PRESETS.some(x => x.id === v) ? v : undefined),
  margin: v => (mm(v) ? String(v) : undefined),
  gap: v => (mm(v) ? String(v) : undefined),
  price: v => (typeof v === 'string' && v.length <= 12 && /^[\d.,\s$]*$/.test(v) ? v : undefined),
  outline: v => (mm(v) && asNumber(v) <= 5 ? String(v) : undefined),
  outlineColor: v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined),
  cutLines: v => (v === true ? true : undefined),
  placement: v => (v === 'contour' ? 'contour' : undefined),
  pdfVec: v => (v === false ? false : undefined)
};

/** Reads the preferences; any invalid value falls back to its default. */
export function loadPrefs(storage) {
  let raw = {};
  try {
    raw = upgradePrefs(JSON.parse((storage && storage.getItem(STORAGE_KEY)) || '{}') || {});
  } catch {
    raw = {};
  }
  const prefs = {...DEFAULTS};
  for (const [key, sanitize] of Object.entries(PREF_SANITIZERS)) {
    const value = sanitize(raw[key]);
    if (value !== undefined) prefs[key] = value;
  }
  return prefs;
}

/** Returns true when saved (false when the browser refuses: private browsing, storage full). */
export function savePrefs(storage, prefs) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

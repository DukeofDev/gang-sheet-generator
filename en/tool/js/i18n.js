// Interface text lives in catalogs (js/i18n/fr.js, js/i18n/en.js); code only refers to keys.
import fr from './i18n/fr.js';
import en from './i18n/en.js';

export const SUPPORTED_LOCALES = ['fr', 'en'];
const FALLBACK_LOCALE = 'fr';

/** Saved choice ('fr' | 'en' | 'auto') first, then the browser language, then French. */
export function detectLocale(preference, browserLanguage) {
  if (SUPPORTED_LOCALES.includes(preference)) return preference;
  const base = String(browserLanguage || '')
    .slice(0, 2)
    .toLowerCase();
  return SUPPORTED_LOCALES.includes(base) ? base : FALLBACK_LOCALE;
}

const fill = (text, params) =>
  params
    ? text.replace(/\{(\w+)\}/g, (whole, name) => (name in params ? String(params[name]) : whole))
    : text;

/** @param catalogs {fr: {...}, en: {...}} — an entry is a string, or {one, other} chosen with params.count. */
export function createTranslator(catalogs, startLocale = FALLBACK_LOCALE) {
  let locale = SUPPORTED_LOCALES.includes(startLocale) ? startLocale : FALLBACK_LOCALE;
  const lookup = (code, key) => (catalogs[code] ? catalogs[code][key] : undefined);
  return {
    getLocale: () => locale,
    setLocale(code) {
      if (SUPPORTED_LOCALES.includes(code)) locale = code;
    },
    t(key, params) {
      let entry = lookup(locale, key);
      if (entry === undefined) entry = lookup(FALLBACK_LOCALE, key);
      if (entry === undefined) return key;
      if (typeof entry === 'object') {
        const form = new Intl.PluralRules(locale).select(Number(params && params.count));
        entry = entry[form] ?? entry.other;
      }
      return fill(entry, params);
    }
  };
}

/** The saved language choice lives in the preferences; read it here so t() works in module-level constants. */
function initialLocale() {
  if (typeof window === 'undefined') return FALLBACK_LOCALE;
  let saved;
  try {
    saved = JSON.parse(window.localStorage.getItem('gsg.prefs') || '{}').language;
  } catch {
    saved = undefined;
  }
  return detectLocale(saved, window.navigator.language);
}

const translator = createTranslator({fr, en}, initialLocale());
export const t = translator.t;
export const getLocale = translator.getLocale;
export const setLocale = translator.setLocale;
/** BCP 47 tag for dates and numbers shown to the person. */
export const dateLocale = () => (getLocale() === 'fr' ? 'fr-CA' : 'en-CA');
/** "A, B and C" / "A, B, and C" in the active language. */
export const formatList = items =>
  new Intl.ListFormat(getLocale(), {style: 'long', type: 'conjunction'}).format(items);

/** Fills every [data-i18n] (text), [data-i18n-title], [data-i18n-label] (aria-label), [data-i18n-placeholder]. */
export function applyTranslations(root = document) {
  const attributes = {
    title: 'title',
    label: 'aria-label',
    placeholder: 'placeholder',
    alt: 'alt',
    content: 'content'
  };
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const [suffix, attribute] of Object.entries(attributes))
    for (const el of root.querySelectorAll('[data-i18n-' + suffix + ']'))
      el.setAttribute(attribute, t(el.getAttribute('data-i18n-' + suffix)));
  document.documentElement.lang = getLocale();
}

// Readers for data written by earlier versions, when identifiers and stored keys were still French.
// Every upgrade is idempotent and lets current keys win, so new data passes through untouched.

/** Copies `oldKey` to `newKey` unless the new key is already set, and drops the old one. */
function moveKey(record, oldKey, newKey) {
  if (!(oldKey in record)) return;
  if (!(newKey in record)) record[newKey] = record[oldKey];
  delete record[oldKey];
}

function moveKeys(record, keyMap) {
  for (const [oldKey, newKey] of Object.entries(keyMap)) moveKey(record, oldKey, newKey);
  return record;
}

const SOURCE_KEYS = {
  fixSeuil: 'fixAlphaThreshold',
  fixNet: 'fixDust',
  fixDebruit: 'fixDenoise',
  fixNettete: 'fixSharpen',
  usesvg: 'useSvg',
  vopts: 'vectorOptions',
  fichier: 'file'
};
const SETTINGS_KEYS = {bord: 'outline', bordCol: 'outlineColor', decoupe: 'cutLines'};
const ENTRY_KEYS = {hk: 'heightScale', lie: 'linked'};
const PREFS_KEYS = {...SETTINGS_KEYS, prix: 'price'};
const SCHEME_NAMES = {clair: 'light', sombre: 'dark'};
const THEME_IDS = {
  'graphite-menthe': 'graphite-mint',
  'chaud-famille': 'warm-family',
  'foret-douce': 'soft-forest',
  'bord-de-mer': 'seaside',
  lavande: 'lavender',
  framboise: 'raspberry'
};
const RECIPE_KEYS = {tailles: 'sizes', sorties: 'outputs', perso: 'custom'};
const LIBRARY_META_KEYS = {nom: 'name', nbDesigns: 'designCount', octets: 'bytes'};
const LIBRARY_TYPES = {copie: 'copy', modele: 'template'};

/** localStorage key under which personal recipes used to be saved. */
export const LEGACY_RECIPES_STORAGE_KEY = 'gsg.recettes';
export const LEGACY_PROJECT_FILE_NAME = 'projet.json';
export const LEGACY_PROJECT_FORMAT = 'gang-sheet-projet';

/** Source record as stored in IndexedDB or in a .gangsheet file. */
export function upgradeSourceRecord(record) {
  return moveKeys({...record}, SOURCE_KEYS);
}

/** Autosave / library project record (settings + entries). */
export function upgradeProjectRecord(record) {
  if (!record || typeof record !== 'object') return record;
  return {
    ...record,
    settings:
      record.settings && typeof record.settings === 'object'
        ? moveKeys({...record.settings}, SETTINGS_KEYS)
        : record.settings,
    entries: Array.isArray(record.entries)
      ? record.entries.map(entry =>
          entry && typeof entry === 'object' ? moveKeys({...entry}, ENTRY_KEYS) : entry
        )
      : record.entries
  };
}

/** Preferences from localStorage. */
export function upgradePrefs(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const prefs = moveKeys({...raw}, PREFS_KEYS);
  if (prefs.scheme in SCHEME_NAMES) prefs.scheme = SCHEME_NAMES[prefs.scheme];
  if (prefs.theme in THEME_IDS) prefs.theme = THEME_IDS[prefs.theme];
  return prefs;
}

/** One personal recipe from localStorage. */
export function upgradeRecipe(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const recipe = moveKeys({...raw}, RECIPE_KEYS);
  if (typeof recipe.id === 'string' && recipe.id.startsWith('perso-'))
    recipe.id = 'custom-' + recipe.id.slice(6);
  return recipe;
}

/** One lightweight library entry (name, counts, type). */
export function upgradeLibraryMeta(meta) {
  if (!meta || typeof meta !== 'object') return meta;
  const upgraded = moveKeys({...meta}, LIBRARY_META_KEYS);
  if (upgraded.type in LIBRARY_TYPES) upgraded.type = LIBRARY_TYPES[upgraded.type];
  return upgraded;
}

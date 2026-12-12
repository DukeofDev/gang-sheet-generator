// Recettes : des réglages complets en un tap (feuille, miroir, marges, tailles proposées, exports).
// Les recettes personnelles restent sur l'appareil (localStorage), jamais envoyées nulle part.
import {PRESETS} from './sheets.js';
import {MODES} from './prefs.js';
import {upgradeRecipe} from './legacy.js';

const STORAGE_KEY = 'gsg.recettes';
const OUTPUT_KEYS = ['indiv', 'svg', 'png', 'psd', 'pdf'];

export const RECIPES = [
  {
    id: 'etsy-sublimation',
    label: 'Pack Etsy sublimation',
    description: 'Feuille 13 × 19 po en miroir, designs à 2, 3 et 4 po, ZIP complet.',
    mode: 'sublimation',
    sheet: '13x19',
    mirror: true,
    margin: '6,35',
    gap: '3',
    sizes: [2, 3, 4],
    outputs: {indiv: true, svg: true, png: true, psd: false, pdf: true}
  },
  {
    id: 'dtf',
    label: 'Gang sheet DTF',
    description: "Grande feuille 22 × 24 po sans miroir, prête pour l'imprimeur.",
    mode: 'dtf',
    sheet: '22x24',
    mirror: false,
    margin: '6,35',
    gap: '4',
    sizes: [3, 4, 6],
    outputs: {indiv: false, svg: false, png: true, psd: false, pdf: true}
  },
  {
    id: 'stickers',
    label: 'Stickers',
    description: 'Feuille 8,5 × 11 po, espace large pour découper, petites tailles.',
    mode: 'dtf',
    sheet: '8.5x11',
    mirror: false,
    margin: '6,35',
    gap: '5',
    sizes: [2, 3],
    outputs: {indiv: true, svg: false, png: true, psd: false, pdf: true}
  },
  {
    id: 'mug',
    label: 'Mug / tumbler',
    description: 'Feuille 8,5 × 11 po en miroir, un grand design de 8 po.',
    mode: 'sublimation',
    sheet: '8.5x11',
    mirror: true,
    margin: '6,35',
    gap: '3',
    sizes: [8, 9],
    outputs: {indiv: true, svg: false, png: true, psd: false, pdf: true}
  },
  {
    id: 'tshirt',
    label: 'T-shirt',
    description: 'Feuille 11 × 17 po sans miroir, designs de 10 à 12 po.',
    mode: 'dtf',
    sheet: '11x17',
    mirror: false,
    margin: '6,35',
    gap: '4',
    sizes: [10, 12],
    outputs: {indiv: true, svg: false, png: true, psd: false, pdf: true}
  }
];

const mmOk = v => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 50;
};
const sizes = l =>
  [
    ...new Set((Array.isArray(l) ? l : []).map(Number).filter(n => Number.isFinite(n) && n > 0 && n <= 22))
  ].sort((a, b) => a - b);
const outputs = s => Object.fromEntries(OUTPUT_KEYS.map(k => [k, !!(s && s[k])]));
const slug = t =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'recette';

/** Une recette perso valide (feuille connue, mode connu, marges lisibles, tailles et exports présents), nettoyée ; sinon null. */
function sanitizeRecipe(r) {
  if (
    !r ||
    typeof r !== 'object' ||
    typeof r.label !== 'string' ||
    !r.label.trim() ||
    typeof r.id !== 'string'
  )
    return null;
  if (!PRESETS.some(p => p.id === r.sheet) || !(r.mode in MODES) || !mmOk(r.margin) || !mmOk(r.gap))
    return null;
  const t = sizes(r.sizes),
    s = outputs(r.outputs);
  if (!t.length || !Object.values(s).some(Boolean)) return null;
  return {
    id: r.id,
    label: r.label.trim(),
    description: typeof r.description === 'string' ? r.description : 'Recette personnelle.',
    custom: true,
    mode: r.mode,
    sheet: r.sheet,
    mirror: !!r.mirror,
    margin: String(r.margin),
    gap: String(r.gap),
    sizes: t,
    outputs: s
  };
}

export function recipeFromSettings({name, mode, sheet, mirror, margin, gap, sizes: t, outputs: s}) {
  const label = String(name || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!label) throw new Error('Donne un nom à la recette.');
  const r = sanitizeRecipe({
    id: 'perso-' + slug(label),
    label,
    mode,
    sheet,
    mirror,
    margin,
    gap,
    sizes: t,
    outputs: s,
    description:
      'Recette personnelle : feuille ' +
      (PRESETS.find(p => p.id === sheet) || {label: sheet}).label +
      (mirror ? ', miroir' : ', sans miroir') +
      '.'
  });
  if (!r) throw new Error('Réglages invalides pour la recette.');
  return r;
}

export function loadRecipes(storage) {
  let raw = [];
  try {
    raw = JSON.parse((storage && storage.getItem(STORAGE_KEY)) || '[]');
  } catch {
    raw = [];
  }
  return (Array.isArray(raw) ? raw : []).map(upgradeRecipe).map(sanitizeRecipe).filter(Boolean);
}
function writeRecipes(storage, list) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    throw new Error("Impossible d'enregistrer la recette sur cet appareil.");
  }
  return list;
}
export function saveRecipe(storage, recipe) {
  const r = sanitizeRecipe(recipe);
  if (!r) throw new Error("Recette invalide : impossible de l'enregistrer.");
  return writeRecipes(storage, [...loadRecipes(storage).filter(x => x.id !== r.id), r]);
}
export function deleteRecipe(storage, id) {
  return writeRecipes(
    storage,
    loadRecipes(storage).filter(x => x.id !== id)
  );
}
export function recipeById(id, custom = []) {
  return RECIPES.find(r => r.id === id) || custom.find(r => r.id === id);
}
export const allRecipeChoices = storage => [...RECIPES, ...loadRecipes(storage)];

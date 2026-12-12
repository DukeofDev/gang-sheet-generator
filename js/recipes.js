// Recipes: complete settings in one tap (sheet, mirror, margins, suggested sizes, exports).
// Personal recipes stay on the device (localStorage), never sent anywhere.
import {t} from './i18n.js';
import {PRESETS} from './sheets.js';
import {MODES} from './prefs.js';
import {upgradeRecipe, LEGACY_RECIPES_STORAGE_KEY} from './legacy.js';

const STORAGE_KEY = 'gsg.recipes';
const OUTPUT_KEYS = ['indiv', 'svg', 'png', 'psd', 'pdf'];

export const RECIPES = [
  {
    id: 'etsy-sublimation',
    label: t('recipe.etsySublimation'),
    description: t('recipe.descriptionMirror13x19'),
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
    label: t('recipe.dtfGangSheet'),
    description: t('recipe.descriptionDtf22x24'),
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
    label: t('recipe.stickers'),
    description: t('recipe.descriptionSmallLetter'),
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
    label: t('recipe.mug'),
    description: t('recipe.descriptionLetterOneBig'),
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
    label: t('recipe.tshirt'),
    description: t('recipe.description11x17'),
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
const slug = text =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'recette';

/**
 * A valid personal recipe (known sheet, known mode, readable margins, sizes and exports present), cleaned; otherwise
 * null.
 */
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
  const sizeList = sizes(r.sizes),
    s = outputs(r.outputs);
  if (!sizeList.length || !Object.values(s).some(Boolean)) return null;
  return {
    id: r.id,
    label: r.label.trim(),
    description: typeof r.description === 'string' ? r.description : t('recipe.customDescription'),
    custom: true,
    mode: r.mode,
    sheet: r.sheet,
    mirror: !!r.mirror,
    margin: String(r.margin),
    gap: String(r.gap),
    sizes: sizeList,
    outputs: s
  };
}

export function recipeFromSettings({name, mode, sheet, mirror, margin, gap, sizes: sizeList, outputs: s}) {
  const label = String(name || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!label) throw new Error(t('recipe.nameRequired'));
  const r = sanitizeRecipe({
    id: 'custom-' + slug(label),
    label,
    mode,
    sheet,
    mirror,
    margin,
    gap,
    sizes: sizeList,
    outputs: s,
    description: t(mirror ? 'recipe.customDescriptionMirror' : 'recipe.customDescriptionNoMirror', {
      sheet: (PRESETS.find(p => p.id === sheet) || {label: sheet}).label
    })
  });
  if (!r) throw new Error(t('recipe.invalidSettings'));
  return r;
}

export function loadRecipes(storage) {
  let raw = [];
  try {
    raw = JSON.parse(
      (storage && (storage.getItem(STORAGE_KEY) ?? storage.getItem(LEGACY_RECIPES_STORAGE_KEY))) || '[]'
    );
  } catch {
    raw = [];
  }
  return (Array.isArray(raw) ? raw : []).map(upgradeRecipe).map(sanitizeRecipe).filter(Boolean);
}
function writeRecipes(storage, list) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    throw new Error(t('recipe.cannotSave'));
  }
  return list;
}
export function saveRecipe(storage, recipe) {
  const r = sanitizeRecipe(recipe);
  if (!r) throw new Error(t('recipe.invalid'));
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

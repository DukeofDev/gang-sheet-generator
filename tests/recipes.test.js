import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  RECIPES,
  recipeById,
  loadRecipes,
  saveRecipe,
  deleteRecipe,
  recipeFromSettings,
  allRecipeChoices
} from '../js/recipes.js';
import {PRESETS} from '../js/sheets.js';
import {MODES} from '../js/prefs.js';

const fakeStorage = (init = {}) => {
  const m = {...init};
  return {
    getItem: k => (k in m ? m[k] : null),
    setItem: (k, v) => {
      m[k] = String(v);
    },
    m
  };
};

test('the 5 requested recipes exist, with valid settings', () => {
  assert.deepEqual(
    RECIPES.map(r => r.label),
    ['Pack Etsy sublimation', 'Gang sheet DTF', 'Stickers', 'Mug / tumbler', 'T-shirt']
  );
  for (const r of RECIPES) {
    assert.ok(
      PRESETS.some(p => p.id === r.sheet),
      r.id + ' : feuille connue'
    );
    assert.ok(r.mode in MODES);
    assert.ok(r.sizes.length >= 1 && r.sizes.every(t => t > 0 && t <= 22), r.id + ' : tailles proposées');
    assert.ok(Object.values(r.outputs).some(Boolean), r.id + ' : au moins un export');
    assert.ok(r.description.length > 10);
  }
});
test('Sublimation = mirror; DTF = big sheet without mirror', () => {
  const s = recipeById('etsy-sublimation'),
    d = recipeById('dtf');
  assert.equal(s.mirror, true);
  assert.equal(s.mode, 'sublimation');
  assert.equal(d.mirror, false);
  assert.equal(d.sheet, '22x24');
});
test('the Etsy pack offers 2, 3 and 4 in', () => {
  assert.deepEqual(recipeById('etsy-sublimation').sizes, [2, 3, 4]);
});
test('recipeById: unknown -> undefined; also looks in the personal recipes', () => {
  assert.equal(recipeById('nimporte'), undefined);
  const custom = [{id: 'custom-a', label: 'A'}];
  assert.equal(recipeById('custom-a', custom).label, 'A');
});
test('personal recipe: created from the settings, validated, stored', () => {
  const st = fakeStorage();
  const r = recipeFromSettings({
    name: '  Mon pack  été ',
    mode: 'dtf',
    sheet: '11x17',
    mirror: false,
    margin: '5',
    gap: '4',
    sizes: [3, 5],
    outputs: {indiv: true, svg: false, png: true, psd: false, pdf: true}
  });
  assert.equal(r.label, 'Mon pack été');
  assert.match(r.id, /^custom-/);
  assert.equal(r.custom, true);
  const selectedList = saveRecipe(st, r);
  assert.equal(selectedList.length, 1);
  assert.deepEqual(loadRecipes(st), selectedList);
});
test('saving under the same name replaces instead of duplicating', () => {
  const st = fakeStorage();
  const base = {
    name: 'Pack',
    mode: 'sublimation',
    sheet: '8.5x11',
    mirror: true,
    margin: '5',
    gap: '3',
    sizes: [2],
    outputs: {png: true}
  };
  saveRecipe(st, recipeFromSettings(base));
  const selectedList = saveRecipe(st, recipeFromSettings({...base, sheet: '13x19'}));
  assert.equal(selectedList.length, 1);
  assert.equal(selectedList[0].sheet, '13x19');
});
test('delete a personal recipe', () => {
  const st = fakeStorage();
  const r = recipeFromSettings({
    name: 'X',
    mode: 'dtf',
    sheet: '22x24',
    mirror: false,
    margin: '6',
    gap: '4',
    sizes: [3],
    outputs: {png: true}
  });
  saveRecipe(st, r);
  assert.deepEqual(deleteRecipe(st, r.id), []);
  assert.deepEqual(loadRecipes(st), []);
});
test('damaged storage or invalid recipe: ignored, never an exception', () => {
  assert.deepEqual(loadRecipes(fakeStorage({'gsg.recipes': '{pas du json'})), []);
  const st = fakeStorage({
    'gsg.recipes': JSON.stringify([
      {id: 'custom-z', label: 'Z', sheet: 'inconnue', mode: 'dtf', sizes: [1], outputs: {png: true}},
      null,
      5
    ])
  });
  assert.deepEqual(loadRecipes(st), []);
});
test('recipeFromSettings refuses an empty name and cleans the sizes', () => {
  assert.throws(
    () =>
      recipeFromSettings({
        name: '   ',
        mode: 'dtf',
        sheet: '22x24',
        mirror: false,
        margin: '6',
        gap: '4',
        sizes: [3],
        outputs: {png: true}
      }),
    /nom/i
  );
  const r = recipeFromSettings({
    name: 'T',
    mode: 'dtf',
    sheet: '22x24',
    mirror: false,
    margin: '6',
    gap: '4',
    sizes: [5, -1, 'x', 3, 3, 0],
    outputs: {png: true}
  });
  assert.deepEqual(r.sizes, [3, 5]);
});
test('a storage that refuses writes breaks nothing', () => {
  const st = {
    getItem: () => null,
    setItem: () => {
      throw new Error('plein');
    }
  };
  const r = recipeFromSettings({
    name: 'Y',
    mode: 'dtf',
    sheet: '22x24',
    mirror: false,
    margin: '6',
    gap: '4',
    sizes: [3],
    outputs: {png: true}
  });
  assert.throws(() => saveRecipe(st, r), /enregistr/i);
});
test('allRecipeChoices: built-in recipes then personal ones', () => {
  const st = fakeStorage();
  saveRecipe(
    st,
    recipeFromSettings({
      name: 'Perso',
      mode: 'dtf',
      sheet: '22x24',
      mirror: false,
      margin: '6',
      gap: '4',
      sizes: [3],
      outputs: {png: true}
    })
  );
  const t = allRecipeChoices(st);
  assert.equal(t.length, RECIPES.length + 1);
  assert.equal(t.at(-1).label, 'Perso');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readProject} from '../js/project.js';
import {loadPrefs} from '../js/prefs.js';
import {loadRecipes, saveRecipe} from '../js/recipes.js';
import {Library} from '../js/library.js';
import {unpackProjectFile} from '../js/project-file.js';
import {readZip} from '../js/zipread.js';
import {inflateRawSync} from 'node:zlib';
import {upgradeSourceRecord} from '../js/legacy.js';

// These fixtures were written by the French-named version of the tool; users may still hold such data.
const fixtureUrl = name => new URL('./fixtures/legacy/' + name, import.meta.url);
const readJson = name => JSON.parse(readFileSync(fixtureUrl(name), 'utf8'));
const memoryStorage = (key, value) => ({getItem: k => (k === key ? JSON.stringify(value) : null)});

test('legacy: an old saved project keeps its settings and entries', () => {
  const project = readProject(readJson('project-record.json'));
  assert.equal(project.settings.outline, '2');
  assert.equal(project.settings.outlineColor, '#000000');
  assert.equal(project.settings.cutLines, true);
  assert.equal(project.settings.placement, 'contour');
  assert.equal(project.settings.pack, 'été');
  assert.equal(project.entries[0].heightScale, 1.5);
  assert.equal(project.entries[0].linked, false);
  assert.equal(project.entries[1].heightScale, 1);
  assert.equal(project.entries[1].linked, true);
});

test('legacy: new-format keys win over old ones when both exist', () => {
  const project = readProject({
    schema: 1,
    settings: {outline: '1', bord: '4'},
    entries: [{id: 1, sourceId: 1, widthIn: 2, qty: 1, heightScale: 2, hk: 3}]
  });
  assert.equal(project.settings.outline, '1');
  assert.equal(project.entries[0].heightScale, 2);
});

test('legacy: an old source record is translated key by key', () => {
  const source = upgradeSourceRecord(readJson('source-record.json'));
  assert.equal(source.fixAlphaThreshold, true);
  assert.equal(source.fixDust, true);
  assert.equal(source.fixDenoise, 1);
  assert.equal(source.fixSharpen, 2);
  assert.equal(source.useSvg, true);
  assert.deepEqual(source.vectorOptions, {ncol: 16});
  for (const old of ['fixSeuil', 'fixNet', 'fixDebruit', 'fixNettete', 'usesvg', 'vopts'])
    assert.equal(old in source, false, old + ' should be gone');
});

test('legacy: a current source record passes through untouched', () => {
  const current = {id: 1, fixDust: false, fixDenoise: 2, useSvg: false, vectorOptions: {ncol: 8}};
  assert.deepEqual(upgradeSourceRecord(current), current);
});

test('legacy: old preferences are read, including the light/dark scheme names', () => {
  const prefs = loadPrefs(memoryStorage('gsg.prefs', readJson('prefs-storage.json')));
  assert.equal(prefs.scheme, 'dark');
  assert.equal(prefs.price, '12,5');
  assert.equal(prefs.outline, '2');
  assert.equal(prefs.outlineColor, '#ff0066');
  assert.equal(prefs.cutLines, true);
  assert.equal(prefs.placement, 'contour');
  assert.equal(prefs.pdfVec, false);
  assert.equal(loadPrefs(memoryStorage('gsg.prefs', {scheme: 'clair'})).scheme, 'light');
  assert.equal(prefs.theme, 'graphite-mint');
});

test('legacy: old personal recipes keep their sizes and outputs', () => {
  const [recipe] = loadRecipes(memoryStorage('gsg.recettes', readJson('recipes-storage.json')));
  assert.equal(recipe.id, 'custom-ma-recette');
  assert.equal(recipe.custom, true);
  assert.deepEqual(recipe.sizes, [2, 3]);
  assert.equal(recipe.outputs.png, true);
  assert.equal(recipe.outputs.indiv, false);
});

test('legacy: the library lists old entries with their translated fields and types', async () => {
  const metas = readJson('library-meta.json');
  const library = new Library({
    all: async () => metas,
    get: async () => null,
    put: async () => {},
    del: async () => {}
  });
  const listed = await library.list();
  assert.equal(listed.length, 3);
  assert.deepEqual(listed.map(m => m.type).sort(), ['copy', 'template', 'version']);
  const version = listed.find(m => m.type === 'version');
  assert.equal(version.name, 'Version du 12 déc.');
  assert.equal(version.designCount, 2);
  assert.equal(version.bytes, 8);
});

test('legacy: an old .gangsheet file still opens', async () => {
  const files = await readZip(new Uint8Array(readFileSync(fixtureUrl('sample.gangsheet'))), async bytes =>
    inflateRawSync(bytes)
  );
  const {project, records} = unpackProjectFile(files);
  assert.equal(project.entries.length, 2);
  assert.equal(project.entries[0].heightScale, 1.5);
  assert.equal(records.length, 2);
  assert.equal(records[0].fixDenoise, 1);
  assert.equal(records[0].useSvg, true);
  assert.equal('file' in records[0], false);
});

test('legacy: the six old theme ids are renamed', () => {
  const ids = {
    'chaud-famille': 'warm-family',
    'foret-douce': 'soft-forest',
    'bord-de-mer': 'seaside',
    lavande: 'lavender',
    framboise: 'raspberry'
  };
  for (const [oldId, newId] of Object.entries(ids)) {
    assert.equal(loadPrefs(memoryStorage('gsg.prefs', {theme: oldId})).theme, newId);
  }
});

test('legacy: recipes written under the old key are still read, and new saves use the new key', () => {
  const store = new Map([['gsg.recettes', JSON.stringify(readJson('recipes-storage.json'))]]);
  const storage = {getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value)};
  assert.equal(loadRecipes(storage).length, 1);
  saveRecipe(storage, loadRecipes(storage)[0]);
  assert.ok(store.has('gsg.recipes'));
  assert.equal(loadRecipes(storage)[0].id, 'custom-ma-recette');
});

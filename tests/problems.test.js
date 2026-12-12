import {test} from 'node:test';
import assert from 'node:assert/strict';
import {listProblems, summarizeProblems} from '../js/problems.js';

const base = {
  kind: 'raster',
  srcPx: 1500,
  widthIn: 3,
  empty: false,
  background: 'transparent',
  exactDuplicateOf: null,
  nearDuplicateOf: null
};
const codes = p => p.map(x => x.code);

test('design sain : aucun problème', () => {
  assert.deepEqual(listProblems(base), []);
});
test("résolution trop basse : rouge sous 200 DPI, avec l'action « réduire »", () => {
  const p = listProblems({...base, srcPx: 500, widthIn: 3}); // 166 DPI
  assert.deepEqual(codes(p), ['dpi-low']);
  assert.equal(p[0].severity, 'bad');
  assert.equal(p[0].action, 'shrink');
  assert.match(p[0].text, /167|166/);
});
test('orange entre 200 et 299 DPI : avertissement, pas une erreur', () => {
  const p = listProblems({...base, srcPx: 750, widthIn: 3}); // 250 DPI
  assert.deepEqual(codes(p), ['dpi-medium']);
  assert.equal(p[0].severity, 'warn');
});
test('SVG : jamais de problème de DPI', () => {
  assert.deepEqual(listProblems({...base, kind: 'svg', srcPx: Infinity}), []);
});
test('image vide (tout détouré)', () => {
  const p = listProblems({...base, empty: true});
  assert.ok(codes(p).includes('empty'));
  assert.equal(p.find(x => x.code === 'empty').action, 'remove');
});
test('fond opaque non détouré : propose le détourage automatique', () => {
  const p = listProblems({...base, background: 'opaque'});
  assert.deepEqual(codes(p), ['opaque-background']);
  assert.equal(p[0].action, 'cutout');
});
test('fond détecté et déjà retiré : info seulement', () => {
  const p = listProblems({...base, background: 'removed'});
  assert.deepEqual(codes(p), ['background-removed']);
  assert.equal(p[0].severity, 'info');
});
test("doublon exact et quasi-doublon : action retirer, avec le nom de l'original", () => {
  const a = listProblems({...base, exactDuplicateOf: 'Loup'}),
    b = listProblems({...base, nearDuplicateOf: 'Loup'});
  assert.equal(a[0].code, 'duplicate');
  assert.equal(a[0].action, 'remove');
  assert.match(a[0].text, /Loup/);
  assert.equal(b[0].code, 'near-duplicate');
  assert.equal(b[0].severity, 'warn');
});
test('trop grand pour la feuille', () => {
  const p = listProblems({...base, widthIn: 12, heightIn: 5, sheet: {w: 8.5, h: 11}});
  assert.ok(codes(p).includes('too-large'));
  assert.ok(
    !codes(listProblems({...base, widthIn: 8, heightIn: 10, sheet: {w: 8.5, h: 11}})).includes('too-large')
  );
});
test("tri : graves d'abord, puis avertissements, puis infos", () => {
  const p = listProblems({...base, srcPx: 500, background: 'removed', exactDuplicateOf: 'Loup'});
  assert.deepEqual(
    p.map(x => x.severity),
    ['bad', 'bad', 'info'].sort(
      (a, b) => ['bad', 'warn', 'info'].indexOf(a) - ['bad', 'warn', 'info'].indexOf(b)
    )
  );
  assert.equal(p[p.length - 1].code, 'background-removed');
});
test('resumeCorriger : compte les designs à corriger sans compter les infos', () => {
  const r = summarizeProblems([
    [],
    [{severity: 'info'}],
    [{severity: 'warn'}],
    [{severity: 'bad'}, {severity: 'info'}]
  ]);
  assert.deepEqual(r, {designs: 2, severe: 1});
});

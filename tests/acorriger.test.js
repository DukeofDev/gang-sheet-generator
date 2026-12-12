import {test} from 'node:test';
import assert from 'node:assert/strict';
import {problemes, resumeCorriger} from '../js/acorriger.js';

const base = {
  kind: 'raster',
  srcPx: 1500,
  widthIn: 3,
  vide: false,
  fond: 'transparent',
  exactDe: null,
  quasiDe: null
};
const codes = p => p.map(x => x.code);

test('design sain : aucun problème', () => {
  assert.deepEqual(problemes(base), []);
});
test("résolution trop basse : rouge sous 200 DPI, avec l'action « réduire »", () => {
  const p = problemes({...base, srcPx: 500, widthIn: 3}); // 166 DPI
  assert.deepEqual(codes(p), ['dpi-bas']);
  assert.equal(p[0].gravite, 'bad');
  assert.equal(p[0].action, 'reduire');
  assert.match(p[0].texte, /167|166/);
});
test('orange entre 200 et 299 DPI : avertissement, pas une erreur', () => {
  const p = problemes({...base, srcPx: 750, widthIn: 3}); // 250 DPI
  assert.deepEqual(codes(p), ['dpi-moyen']);
  assert.equal(p[0].gravite, 'warn');
});
test('SVG : jamais de problème de DPI', () => {
  assert.deepEqual(problemes({...base, kind: 'svg', srcPx: Infinity}), []);
});
test('image vide (tout détouré)', () => {
  const p = problemes({...base, vide: true});
  assert.ok(codes(p).includes('vide'));
  assert.equal(p.find(x => x.code === 'vide').action, 'retirer');
});
test('fond opaque non détouré : propose le détourage automatique', () => {
  const p = problemes({...base, fond: 'opaque'});
  assert.deepEqual(codes(p), ['fond-opaque']);
  assert.equal(p[0].action, 'detourer');
});
test('fond détecté et déjà retiré : info seulement', () => {
  const p = problemes({...base, fond: 'retire'});
  assert.deepEqual(codes(p), ['fond-retire']);
  assert.equal(p[0].gravite, 'info');
});
test("doublon exact et quasi-doublon : action retirer, avec le nom de l'original", () => {
  const a = problemes({...base, exactDe: 'Loup'}),
    b = problemes({...base, quasiDe: 'Loup'});
  assert.equal(a[0].code, 'doublon');
  assert.equal(a[0].action, 'retirer');
  assert.match(a[0].texte, /Loup/);
  assert.equal(b[0].code, 'quasi-doublon');
  assert.equal(b[0].gravite, 'warn');
});
test('trop grand pour la feuille', () => {
  const p = problemes({...base, widthIn: 12, hauteurIn: 5, feuille: {w: 8.5, h: 11}});
  assert.ok(codes(p).includes('trop-grand'));
  assert.ok(
    !codes(problemes({...base, widthIn: 8, hauteurIn: 10, feuille: {w: 8.5, h: 11}})).includes('trop-grand')
  );
});
test("tri : graves d'abord, puis avertissements, puis infos", () => {
  const p = problemes({...base, srcPx: 500, fond: 'retire', exactDe: 'Loup'});
  assert.deepEqual(
    p.map(x => x.gravite),
    ['bad', 'bad', 'info'].sort(
      (a, b) => ['bad', 'warn', 'info'].indexOf(a) - ['bad', 'warn', 'info'].indexOf(b)
    )
  );
  assert.equal(p[p.length - 1].code, 'fond-retire');
});
test('resumeCorriger : compte les designs à corriger sans compter les infos', () => {
  const r = resumeCorriger([
    [],
    [{gravite: 'info'}],
    [{gravite: 'warn'}],
    [{gravite: 'bad'}, {gravite: 'info'}]
  ]);
  assert.deepEqual(r, {designs: 2, graves: 1});
});

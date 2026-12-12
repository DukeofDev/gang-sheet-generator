import {test} from 'node:test';
import assert from 'node:assert/strict';
import {estimateCost, parsePrice} from '../js/cost.js';

const designs = [
  {name: 'A', areaIn2: 4, copies: 2},
  {name: 'B', areaIn2: 1, copies: 4}
]; // A : 8 po² au total, B : 4 po²

test('parsePrix : virgule ou point, espaces, $ ; invalide → null', () => {
  assert.equal(parsePrice('12,50'), 12.5);
  assert.equal(parsePrice(' 8.25 $'), 8.25);
  assert.equal(parsePrice(''), null);
  assert.equal(parsePrice('abc'), null);
  assert.equal(parsePrice('-3'), null);
  assert.equal(parsePrice('0'), 0);
});
test("sans prix : pas d'estimation", () => {
  assert.equal(estimateCost({sheetPrice: null, pages: 2, designs, sheetAreaIn2: 20}), null);
});
test('coût total = pages × prix de la feuille', () => {
  const r = estimateCost({sheetPrice: 5, pages: 3, designs, sheetAreaIn2: 20});
  assert.equal(r.total, 15);
  assert.equal(r.perPage, 5);
});
test('perte : part de la surface imprimée qui ne sert à aucun design', () => {
  const r = estimateCost({sheetPrice: 5, pages: 1, designs, sheetAreaIn2: 20});
  assert.equal(r.usedPct, 60);
  assert.equal(r.wastePct, 40);
});
test('coût par design : partage du total au prorata de la surface, perte comprise', () => {
  const r = estimateCost({sheetPrice: 10, pages: 1, designs, sheetAreaIn2: 20}); // 12 po² utilisés sur 20 → A pèse 8/20 du coût
  assert.equal(r.designs[0].total, 4);
  assert.equal(r.designs[0].perCopy, 2);
  assert.equal(r.designs[1].total, 2);
  assert.equal(r.designs[1].perCopy, 0.5);
  assert.ok(Math.abs(r.designs.reduce((t, d) => t + d.total, 0) + r.perte - r.total) < 1e-9);
});
test('coût moyen par copie', () => {
  const r = estimateCost({sheetPrice: 10, pages: 1, designs, sheetAreaIn2: 20});
  assert.equal(r.averagePerCopy, 10 / 6);
});
test('cas vides : pas de division par zéro', () => {
  const r = estimateCost({sheetPrice: 5, pages: 0, designs: [], sheetAreaIn2: 20});
  assert.equal(r.total, 0);
  assert.equal(r.averagePerCopy, 0);
  assert.ok(Number.isFinite(r.wastePct));
});

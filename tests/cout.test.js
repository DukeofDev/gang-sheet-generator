import {test} from 'node:test';
import assert from 'node:assert/strict';
import {estimerCout, parsePrix} from '../js/cout.js';

const designs = [
  {nom: 'A', aireIn2: 4, copies: 2},
  {nom: 'B', aireIn2: 1, copies: 4}
]; // A : 8 po² au total, B : 4 po²

test('parsePrix : virgule ou point, espaces, $ ; invalide → null', () => {
  assert.equal(parsePrix('12,50'), 12.5);
  assert.equal(parsePrix(' 8.25 $'), 8.25);
  assert.equal(parsePrix(''), null);
  assert.equal(parsePrix('abc'), null);
  assert.equal(parsePrix('-3'), null);
  assert.equal(parsePrix('0'), 0);
});
test("sans prix : pas d'estimation", () => {
  assert.equal(estimerCout({prixFeuille: null, pages: 2, designs, aireFeuilleIn2: 20}), null);
});
test('coût total = pages × prix de la feuille', () => {
  const r = estimerCout({prixFeuille: 5, pages: 3, designs, aireFeuilleIn2: 20});
  assert.equal(r.total, 15);
  assert.equal(r.parPage, 5);
});
test('perte : part de la surface imprimée qui ne sert à aucun design', () => {
  const r = estimerCout({prixFeuille: 5, pages: 1, designs, aireFeuilleIn2: 20});
  assert.equal(r.utilisePct, 60);
  assert.equal(r.pertePct, 40);
});
test('coût par design : partage du total au prorata de la surface, perte comprise', () => {
  const r = estimerCout({prixFeuille: 10, pages: 1, designs, aireFeuilleIn2: 20}); // 12 po² utilisés sur 20 → A pèse 8/20 du coût
  assert.equal(r.designs[0].total, 4);
  assert.equal(r.designs[0].parCopie, 2);
  assert.equal(r.designs[1].total, 2);
  assert.equal(r.designs[1].parCopie, 0.5);
  assert.ok(Math.abs(r.designs.reduce((t, d) => t + d.total, 0) + r.perte - r.total) < 1e-9);
});
test('coût moyen par copie', () => {
  const r = estimerCout({prixFeuille: 10, pages: 1, designs, aireFeuilleIn2: 20});
  assert.equal(r.parCopieMoyenne, 10 / 6);
});
test('cas vides : pas de division par zéro', () => {
  const r = estimerCout({prixFeuille: 5, pages: 0, designs: [], aireFeuilleIn2: 20});
  assert.equal(r.total, 0);
  assert.equal(r.parCopieMoyenne, 0);
  assert.ok(Number.isFinite(r.pertePct));
});

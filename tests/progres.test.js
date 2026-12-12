import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pourcent, libelle} from '../js/progres.js';

test('pourcent : entre 0 et 100, arrondi', () => {
  assert.equal(pourcent(0, 4), 0);
  assert.equal(pourcent(1, 3), 33);
  assert.equal(pourcent(4, 4), 100);
  assert.equal(pourcent(9, 4), 100);
  assert.equal(pourcent(-1, 4), 0);
});
test('pourcent : total inconnu ou nul → null (barre indéterminée)', () => {
  assert.equal(pourcent(1, 0), null);
  assert.equal(pourcent(1, undefined), null);
  assert.equal(pourcent(NaN, 5), null);
});
test('libelle : étape et compteur', () => {
  assert.equal(libelle('Détourage', 2, 5), 'Détourage 2 / 5');
  assert.equal(libelle('Vectorisation', 0, 0), 'Vectorisation');
});

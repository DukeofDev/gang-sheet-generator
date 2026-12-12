import {test} from 'node:test';
import assert from 'node:assert/strict';
import {percent, progressLabel} from '../js/progress.js';

test('pourcent : entre 0 et 100, arrondi', () => {
  assert.equal(percent(0, 4), 0);
  assert.equal(percent(1, 3), 33);
  assert.equal(percent(4, 4), 100);
  assert.equal(percent(9, 4), 100);
  assert.equal(percent(-1, 4), 0);
});
test('pourcent : total inconnu ou nul → null (barre indéterminée)', () => {
  assert.equal(percent(1, 0), null);
  assert.equal(percent(1, undefined), null);
  assert.equal(percent(NaN, 5), null);
});
test('libelle : étape et compteur', () => {
  assert.equal(progressLabel('Détourage', 2, 5), 'Détourage 2 / 5');
  assert.equal(progressLabel('Vectorisation', 0, 0), 'Vectorisation');
});

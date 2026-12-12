import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gauge} from '../js/gauge.js';

test('aucune page : jauge cachée', () => {
  assert.equal(gauge({pages: 0, fills: []}).visible, false);
});
test('une page : pourcentage de remplissage', () => {
  const j = gauge({pages: 1, fills: [74.4]});
  assert.equal(j.visible, true);
  assert.equal(j.pct, 74);
  assert.equal(j.text, '1 page · 74 % rempli');
});
test("plusieurs pages : on parle de la dernière, celle qu'on peut encore remplir", () => {
  const j = gauge({pages: 3, fills: [91, 88, 36.6]});
  assert.equal(j.pct, 37);
  assert.equal(j.text, '3 pages · dernière page remplie à 37 %');
});
test('pourcentage borné entre 0 et 100', () => {
  assert.equal(gauge({pages: 1, fills: [140]}).pct, 100);
  assert.equal(gauge({pages: 1, fills: [-3]}).pct, 0);
});
test('niveau : faible sous 50 %, bon au-dessus', () => {
  assert.equal(gauge({pages: 1, fills: [30]}).level, 'low');
  assert.equal(gauge({pages: 1, fills: [80]}).level, 'ok');
});

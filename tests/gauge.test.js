import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gauge} from '../js/gauge.js';

test('no page: gauge hidden', () => {
  assert.equal(gauge({pages: 0, fills: []}).visible, false);
});
test('one page: fill percentage', () => {
  const j = gauge({pages: 1, fills: [74.4]});
  assert.equal(j.visible, true);
  assert.equal(j.pct, 74);
  assert.equal(j.text, '1 page · 74 % rempli');
});
test('several pages: it is about the last one, the one that can still be filled', () => {
  const j = gauge({pages: 3, fills: [91, 88, 36.6]});
  assert.equal(j.pct, 37);
  assert.equal(j.text, '3 pages · dernière page remplie à 37 %');
});
test('percentage bounded between 0 and 100', () => {
  assert.equal(gauge({pages: 1, fills: [140]}).pct, 100);
  assert.equal(gauge({pages: 1, fills: [-3]}).pct, 0);
});
test('level: low under 50 %, good above', () => {
  assert.equal(gauge({pages: 1, fills: [30]}).level, 'low');
  assert.equal(gauge({pages: 1, fills: [80]}).level, 'ok');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {percent, progressLabel} from '../js/progress.js';

test('percent: between 0 and 100, rounded', () => {
  assert.equal(percent(0, 4), 0);
  assert.equal(percent(1, 3), 33);
  assert.equal(percent(4, 4), 100);
  assert.equal(percent(9, 4), 100);
  assert.equal(percent(-1, 4), 0);
});
test('percent: unknown or zero total -> null (indeterminate bar)', () => {
  assert.equal(percent(1, 0), null);
  assert.equal(percent(1, undefined), null);
  assert.equal(percent(NaN, 5), null);
});
test('progressLabel: stage and counter', () => {
  assert.equal(progressLabel('Détourage', 2, 5), 'Détourage 2 / 5');
  assert.equal(progressLabel('Vectorisation', 0, 0), 'Vectorisation');
});

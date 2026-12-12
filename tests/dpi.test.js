import test from 'node:test';
import assert from 'node:assert/strict';
import {effectiveDpi, maxInches, dpiLevel, dpiInfo} from '../js/dpi.js';

test('effective DPI = source pixels / printed inches (1254 px at 3 in = 418)', () => {
  assert.equal(effectiveDpi(1254, 3), 418);
  assert.equal(effectiveDpi(600, 2), 300);
});

test('recommended maximum size at 300 DPI (1254 px -> 4.18 in), rounded down', () => {
  assert.equal(maxInches(1254), 4.18);
  assert.equal(maxInches(1000), 3.33);
  assert.equal(maxInches(1254, 300), 4.18);
});

test('levels: green from 300, orange from 200 to 299, red under 200', () => {
  assert.equal(dpiLevel(418), 'ok');
  assert.equal(dpiLevel(300), 'ok');
  assert.equal(dpiLevel(299), 'warn');
  assert.equal(dpiLevel(200), 'warn');
  assert.equal(dpiLevel(199), 'bad');
  assert.equal(dpiLevel(Infinity), 'ok');
});

test('dpiInfo: summary for the design list', () => {
  const a = dpiInfo({srcPx: 1254, inches: 3});
  assert.deepEqual([a.dpi, a.level, a.maxIn, a.vector], [418, 'ok', 4.18, false]);
  const b = dpiInfo({srcPx: 1254, inches: 5});
  assert.deepEqual([b.dpi, b.level], [251, 'warn']);
  const c = dpiInfo({srcPx: 1254, inches: 8});
  assert.equal(c.level, 'bad');
  const v = dpiInfo({vector: true, inches: 8});
  assert.deepEqual([v.vector, v.level, v.dpi], [true, 'ok', Infinity]);
});

test('dpiInfo: the text gives the DPI and the maximum size in inches (decimal comma)', () => {
  assert.equal(dpiInfo({srcPx: 1254, inches: 3}).text, '418 DPI · max 4,18 po');
  assert.equal(dpiInfo({vector: true, inches: 3}).text, 'Vectoriel · aucune limite');
});

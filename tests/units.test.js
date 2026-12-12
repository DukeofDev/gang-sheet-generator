import test from 'node:test';
import assert from 'node:assert/strict';
import {DPI, mmToPx, inToPx, pxToIn, mmToIn, inToMm, fmt, parseNum, PER_INCH} from '../js/units.js';

test('mm <-> pouces', () => {
  assert.equal(inToMm(1), 25.4);
  assert.equal(mmToIn(25.4), 1);
  assert.equal(mmToIn(inToMm(8.5)), 8.5);
  assert.equal(PER_INCH.cm, 2.54);
});

test('mm -> pixels à 300 DPI, arrondi vers le haut', () => {
  assert.equal(DPI, 300);
  assert.equal(mmToPx(25.4), 300);
  assert.equal(mmToPx(6.35), 75);       // 1/4 po exactement : pas de pixel en trop à cause des flottants
  assert.equal(mmToPx(3), 36);          // 35,43 -> 36
  assert.equal(mmToPx(0), 0);
});

test('pouces <-> pixels', () => {
  assert.equal(inToPx(8.5), 2550);
  assert.equal(inToPx(11), 3300);
  assert.equal(pxToIn(1254, 300), 4.18);
});

test('format et lecture des nombres (virgule décimale)', () => {
  assert.equal(fmt(1.5), '1,5');
  assert.equal(fmt(2), '2');
  assert.equal(fmt(1.23456), '1,235');
  assert.equal(parseNum('1,5'), 1.5);
  assert.equal(parseNum(' 2.25 '), 2.25);
  assert.ok(Number.isNaN(parseNum('abc')));
  assert.ok(Number.isNaN(parseNum('')));
});

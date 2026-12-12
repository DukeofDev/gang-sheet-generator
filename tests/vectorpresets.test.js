import test from 'node:test';
import assert from 'node:assert/strict';
import {PRESETS, simplifyParams, svgWarning, MAX_SHAPES} from '../js/vectorpresets.js';

test('deux préréglages : design plat / logo et photo', () => {
  assert.deepEqual(Object.keys(PRESETS), ['logo', 'photo']);
  assert.match(PRESETS.logo.label, /logo/i);
  assert.match(PRESETS.photo.label, /photo/i);
  for (const p of Object.values(PRESETS)) {
    assert.ok([4, 8, 16, 32, 64].includes(p.ncol));
    assert.ok(p.simp >= 0 && p.simp <= 100 && p.minArea >= 0 && [0, 1, 2].includes(p.noise));
  }
  assert.ok(PRESETS.photo.minArea > PRESETS.logo.minArea, 'la photo ignore plus de petites formes');
});

test('simplification : plus le curseur monte, moins il y a de détails', () => {
  const lo = simplifyParams(0),
    mid = simplifyParams(50),
    hi = simplifyParams(100);
  assert.ok(lo.ltres < mid.ltres && mid.ltres < hi.ltres);
  assert.ok(lo.pathomit < mid.pathomit && mid.pathomit < hi.pathomit);
  assert.ok(lo.ltres >= 0.5 && hi.ltres <= 3.01);
  assert.deepEqual(simplifyParams(-5), simplifyParams(0));
  assert.deepEqual(simplifyParams(500), simplifyParams(100));
});

test('avertissement au-delà de 2000 formes', () => {
  assert.equal(MAX_SHAPES, 2000);
  assert.equal(svgWarning(2000), null);
  assert.equal(svgWarning(10), null);
  assert.match(svgWarning(11759), /11\s?759 formes/);
  assert.match(svgWarning(2001), /2\s?000/);
});

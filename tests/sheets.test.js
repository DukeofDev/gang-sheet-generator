import test from 'node:test';
import assert from 'node:assert/strict';
import {PRESETS, presetById, customSheet, sheetId, sheetPx} from '../js/sheets.js';

test('préréglages : 8,5×11, 8,5×14, 11×17, 13×19 et 22×24', () => {
  assert.deepEqual(
    PRESETS.map(p => p.id),
    ['8.5x11', '8.5x14', '11x17', '13x19', '22x24']
  );
  assert.deepEqual(
    PRESETS.map(p => [p.w, p.h]),
    [
      [8.5, 11],
      [8.5, 14],
      [11, 17],
      [13, 19],
      [22, 24]
    ]
  );
  assert.match(presetById('13x19').note, /sublimation/);
  assert.match(presetById('22x24').note, /DTF/);
});

test('identifiant et taille en pixels à 300 DPI', () => {
  assert.equal(sheetId(8.5, 11), '8.5x11');
  assert.equal(sheetId(22, 24), '22x24');
  assert.deepEqual(sheetPx(8.5, 11), {W: 2550, H: 3300});
  assert.deepEqual(sheetPx(22, 24), {W: 6600, H: 7200});
});

test('taille personnalisée : acceptée entre 1 et 60 po, avec une surface raisonnable', () => {
  assert.deepEqual(customSheet(12, 18), {ok: true, w: 12, h: 18, id: '12x18'});
  assert.equal(customSheet(0.5, 10).ok, false);
  assert.equal(customSheet(61, 10).ok, false);
  assert.equal(customSheet(60, 60).ok, false);
  assert.equal(customSheet(NaN, 10).ok, false);
  assert.match(customSheet(70, 10).why, /entre 1 et 60/);
});

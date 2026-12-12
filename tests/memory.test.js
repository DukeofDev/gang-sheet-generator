import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateExportMb, memoryLevel} from '../js/memory.js';

test("mémoire : un design = w × h × 4 octets, plus autant s'il est aussi utilisé tourné", () => {
  assert.equal(
    estimateExportMb({sprites: [{w: 1024, h: 1024, rot: false}], psd: false, pageW: 100}).toFixed(1),
    '4.0'
  );
  assert.equal(
    estimateExportMb({sprites: [{w: 1024, h: 1024, rot: true}], psd: false, pageW: 100}).toFixed(1),
    '8.0'
  );
});
test('mémoire : le PSD garde en plus les plans de chaque sprite', () => {
  const a = estimateExportMb({sprites: [{w: 2048, h: 2048, rot: false}], psd: false, pageW: 10}),
    b = estimateExportMb({sprites: [{w: 2048, h: 2048, rot: false}], psd: true, pageW: 10});
  assert.ok(b > a * 1.9 && b < a * 2.1);
});
test('mémoire : une grande page compte pour sa file de lignes (une ligne ×4 octets), pas pour la page entière', () => {
  assert.ok(estimateExportMb({sprites: [], psd: false, pageW: 6600}) < 1);
});
test("niveau : seuils selon la mémoire de l'appareil", () => {
  assert.equal(memoryLevel(100, 4), 'ok');
  assert.equal(memoryLevel(900, 2), 'heavy');
  assert.equal(memoryLevel(2000, 2), 'veryHeavy');
  assert.equal(memoryLevel(900, 8), 'ok');
  assert.equal(memoryLevel(900, undefined), 'ok'); // inconnu : on suppose un ordinateur
});
test('mémoire : une valeur manquante est une erreur franche, pas un « ok » silencieux (NaN)', () =>
  assert.throws(() => estimateExportMb({sprites: [], psd: false}), /manquante/));

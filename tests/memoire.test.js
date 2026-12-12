import test from 'node:test';
import assert from 'node:assert/strict';
import {estimerExportMo, niveauMemoire} from '../js/memoire.js';

const MO = 1048576;
test('mémoire : un design = w × h × 4 octets, plus autant s\'il est aussi utilisé tourné', () => {
  assert.equal(estimerExportMo({sprites: [{w: 1024, h: 1024, rot: false}], psd: false, pageW: 100, pageH: 100}).toFixed(1), '4.0');
  assert.equal(estimerExportMo({sprites: [{w: 1024, h: 1024, rot: true}], psd: false, pageW: 100, pageH: 100}).toFixed(1), '8.0');
});
test('mémoire : le PSD garde en plus les plans de chaque sprite', () => {
  const a = estimerExportMo({sprites: [{w: 2048, h: 2048, rot: false}], psd: false, pageW: 10, pageH: 10}), b = estimerExportMo({sprites: [{w: 2048, h: 2048, rot: false}], psd: true, pageW: 10, pageH: 10});
  assert.ok(b > a * 1.9 && b < a * 2.1);
});
test('mémoire : une grande page compte pour sa file de lignes (une ligne ×4 octets), pas pour la page entière', () => {
  assert.ok(estimerExportMo({sprites: [], psd: false, pageW: 6600, pageH: 7200}) < 1);
});
test('niveau : seuils selon la mémoire de l\'appareil', () => {
  assert.equal(niveauMemoire(100, 4), 'ok'); assert.equal(niveauMemoire(900, 2), 'attention'); assert.equal(niveauMemoire(2000, 2), 'trop');
  assert.equal(niveauMemoire(900, 8), 'ok'); assert.equal(niveauMemoire(900, undefined), 'ok');   // inconnu : on suppose un ordinateur
});
test('mémoire : une valeur manquante est une erreur franche, pas un « ok » silencieux (NaN)', () => assert.throws(() => estimerExportMo({sprites: [], psd: false}), /manquante/));

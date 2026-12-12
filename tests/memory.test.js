import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateExportMb, memoryLevel} from '../js/memory.js';

test('memory: a design = w x h x 4 bytes, plus as much if it is also used rotated', () => {
  assert.equal(
    estimateExportMb({sprites: [{w: 1024, h: 1024, rot: false}], psd: false, pageW: 100}).toFixed(1),
    '4.0'
  );
  assert.equal(
    estimateExportMb({sprites: [{w: 1024, h: 1024, rot: true}], psd: false, pageW: 100}).toFixed(1),
    '8.0'
  );
});
test('memory: the PSD also keeps the planes of each sprite', () => {
  const a = estimateExportMb({sprites: [{w: 2048, h: 2048, rot: false}], psd: false, pageW: 10}),
    b = estimateExportMb({sprites: [{w: 2048, h: 2048, rot: false}], psd: true, pageW: 10});
  assert.ok(b > a * 1.9 && b < a * 2.1);
});
test('memory: a big page counts for its row queue (one row x 4 bytes), not for the whole page', () => {
  assert.ok(estimateExportMb({sprites: [], psd: false, pageW: 6600}) < 1);
});
test('level: thresholds depending on the device memory', () => {
  assert.equal(memoryLevel(100, 4), 'ok');
  assert.equal(memoryLevel(900, 2), 'heavy');
  assert.equal(memoryLevel(2000, 2), 'veryHeavy');
  assert.equal(memoryLevel(900, 8), 'ok');
  assert.equal(memoryLevel(900, undefined), 'ok'); // unknown: assume a computer
});
test('memory: a missing value is a plain error, not a silent "ok" (NaN)', () =>
  assert.throws(() => estimateExportMb({sprites: [], psd: false}), /manquante/));

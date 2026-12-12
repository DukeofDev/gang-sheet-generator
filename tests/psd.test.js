import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPSD, rle, toPlanes} from '../js/psd.js';

function sprite(w, h, rgba) { return toPlanes(new Uint8ClampedArray(Array.from({length: w * h}, () => rgba).flat()), w, h); }

test('rle : décodage PackBits identique à la source', () => {
  const plane = new Uint8Array([5, 5, 5, 5, 1, 2, 3, 9, 9, 9, 9, 9, 0, 0]);
  const {counts, data} = rle(plane, 7, 2);
  const out = [];
  let o = 0;
  for (let row = 0; row < 2; row++) {
    const n = counts[row * 2] * 256 + counts[row * 2 + 1], end = o + n;
    while (o < end) {
      const c = data[o++] << 24 >> 24;
      if (c >= 0) { for (let k = 0; k <= c; k++) out.push(data[o++]); } else if (c !== -128) { const v = data[o++]; for (let k = 0; k < 1 - c; k++) out.push(v); }
    }
  }
  assert.deepEqual(out, [...plane]);
});

test('PSD : en-tête, taille, 300 DPI, un calque par copie', async () => {
  const s = sprite(10, 6, [200, 30, 60, 255]);
  const blob = buildPSD(100, 80, [{x: 5, y: 5, sprite: s}, {x: 30, y: 20, sprite: s}, {x: 60, y: 40, sprite: s}]);
  assert.equal(blob.type, 'image/vnd.adobe.photoshop');
  const b = Buffer.from(await blob.arrayBuffer());
  assert.equal(b.toString('latin1', 0, 4), '8BPS');
  assert.equal(b.readUInt16BE(4), 1);                    // version
  assert.equal(b.readUInt16BE(12), 4);                   // canaux
  assert.equal(b.readUInt32BE(14), 80);                  // hauteur
  assert.equal(b.readUInt32BE(18), 100);                 // largeur
  assert.equal(b.readUInt16BE(22), 8);                   // profondeur
  assert.equal(b.readUInt16BE(24), 3);                   // RVB
  assert.equal(b.toString('latin1', 34, 38), '8BIM');
  assert.equal(b.readUInt16BE(38), 1005);                // résolution
  assert.equal(b.readUInt32BE(46), 300 * 65536);         // 300 DPI horizontal
  assert.equal(b.readUInt32BE(54), 300 * 65536);         // 300 DPI vertical
  assert.equal(b.readInt16BE(70), -3);                   // 3 calques (négatif : alpha du composite)
});

test('PSD : les noms de calques personnalisés sont écrits', async () => {
  const s = sprite(4, 4, [0, 0, 0, 255]);
  const b = Buffer.from(await buildPSD(20, 20, [{x: 0, y: 0, sprite: s, name: 'mon-design'}]).arrayBuffer());
  assert.ok(b.includes(Buffer.from('mon-design')));
});

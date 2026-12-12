import test from 'node:test';
import assert from 'node:assert/strict';
import {rleEncode, rleDecode} from '../js/maskrle.js';

test('RLE du masque : aller-retour exact', () => {
  let seed = 3;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (const n of [1, 2, 17, 1000]) {
    const m = new Uint8Array(n).map(() => (rnd() > 0.6 ? 1 : 0));
    assert.deepEqual([...rleDecode(rleEncode(m), n)], [...m]);
  }
});

test('RLE du masque : un masque qui commence par 1 démarre par une série de 0 de longueur nulle', () => {
  assert.deepEqual([...rleEncode(new Uint8Array([1, 1, 0, 0, 0, 1]))], [0, 2, 3, 1]);
  assert.deepEqual([...rleEncode(new Uint8Array([0, 0, 1]))], [2, 1]);
});

test('RLE du masque : un grand masque presque uniforme tient dans quelques nombres', () => {
  const m = new Uint8Array(4_000_000).fill(1);
  m[123456] = 0;
  assert.ok(rleEncode(m).length <= 4);
  assert.deepEqual(
    [...rleDecode(rleEncode(m), m.length).subarray(123450, 123460)],
    [1, 1, 1, 1, 1, 1, 0, 1, 1, 1]
  );
});

test('RLE : masque vide', () => {
  assert.deepEqual([...rleDecode(rleEncode(new Uint8Array(0)), 0)], []);
});

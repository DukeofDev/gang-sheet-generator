import test from 'node:test';
import assert from 'node:assert/strict';
import {mirrorRgba, rotate90Rgba} from '../js/sprite.js';

const px = (r, g, b, a) => [r, g, b, a];
const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4); return d; };
const at = (d, w, x, y) => [...d.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];

test('miroir horizontal : le pixel (x, y) va en (w-1-x, y)', () => {
  const d = img(3, 2, (x, y) => px(x * 10, y * 10, 0, 255));
  const m = mirrorRgba(d, 3, 2);
  assert.deepEqual(at(m, 3, 0, 0), [20, 0, 0, 255]);
  assert.deepEqual(at(m, 3, 2, 1), [0, 10, 0, 255]);
  assert.deepEqual(at(m, 3, 1, 1), [10, 10, 0, 255]);
});

test('miroir : deux fois = image d\'origine, et l\'original n\'est pas modifié', () => {
  const d = img(5, 4, (x, y) => px(x * 7, y * 9, x + y, 200));
  const copy = d.slice();
  assert.deepEqual([...mirrorRgba(mirrorRgba(d, 5, 4), 5, 4)], [...d]);
  assert.deepEqual([...d], [...copy]);
});

test('rotation 90° horaire : gauche -> haut', () => {
  const d = img(2, 1, x => px(x ? 200 : 100, 0, 0, 255));          // [A][B]
  const r = rotate90Rgba(d, 2, 1);
  assert.deepEqual(at(r, 1, 0, 0), [100, 0, 0, 255]);              // A en haut
  assert.deepEqual(at(r, 1, 0, 1), [200, 0, 0, 255]);              // B en bas
});

test('rotation : quatre quarts de tour = image d\'origine', () => {
  const d = img(3, 5, (x, y) => px(x, y, x * y, 255));
  let r = d, w = 3, h = 5;
  for (let i = 0; i < 4; i++) { r = rotate90Rgba(r, w, h); [w, h] = [h, w]; }
  assert.deepEqual([...r], [...d]);
});

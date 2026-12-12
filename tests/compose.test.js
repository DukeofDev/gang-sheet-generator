import test from 'node:test';
import assert from 'node:assert/strict';
import {composeRow} from '../js/compose.js';

const solid = (w, h, c) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set(c, i * 4);
  return d;
};

test('une ligne contient les designs qui la traversent, le reste est transparent', () => {
  const items = [
    {x: 1, y: 1, w: 2, h: 2, rgba: solid(2, 2, [255, 0, 0, 255])},
    {x: 5, y: 2, w: 2, h: 3, rgba: solid(2, 3, [0, 0, 255, 255])}
  ];
  const row = new Uint8ClampedArray(8 * 4);
  composeRow(items, 0, 8, row);
  assert.ok(row.every(v => v === 0));
  composeRow(items, 2, 8, row);
  assert.deepEqual([...row.subarray(0, 4)], [0, 0, 0, 0]);
  assert.deepEqual([...row.subarray(4, 8)], [255, 0, 0, 255]);
  assert.deepEqual([...row.subarray(12, 16)], [0, 0, 0, 0]);
  assert.deepEqual([...row.subarray(20, 24)], [0, 0, 255, 255]);
  composeRow(items, 4, 8, row);
  assert.deepEqual([...row.subarray(4, 8)], [0, 0, 0, 0]);
  assert.deepEqual([...row.subarray(24, 28)], [0, 0, 255, 255]);
});

test('la ligne est bien remise à zéro entre deux appels', () => {
  const items = [{x: 0, y: 0, w: 1, h: 1, rgba: solid(1, 1, [9, 9, 9, 255])}];
  const row = new Uint8ClampedArray(4 * 4);
  composeRow(items, 0, 4, row);
  composeRow(items, 1, 4, row);
  assert.ok(row.every(v => v === 0));
});

test("chaque ligne d'un design utilise la bonne ligne de ses pixels", () => {
  const rgba = new Uint8ClampedArray([1, 0, 0, 255, 2, 0, 0, 255, 3, 0, 0, 255, 4, 0, 0, 255]); // 2 x 2
  const row = new Uint8ClampedArray(2 * 4);
  composeRow([{x: 0, y: 10, w: 2, h: 2, rgba}], 11, 2, row);
  assert.deepEqual([...row], [3, 0, 0, 255, 4, 0, 0, 255]);
});

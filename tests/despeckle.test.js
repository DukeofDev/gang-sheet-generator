import test from 'node:test';
import assert from 'node:assert/strict';
import {quantize, despeckle} from '../js/despeckle.js';

const grid = (W, rows) => Uint8Array.from(rows.join('').split('').map(Number));

test('quantize: each pixel takes the index of the closest colour, 0 = transparent', () => {
  const pal = [
    [255, 0, 0],
    [0, 0, 255]
  ];
  const d = new Uint8ClampedArray([250, 10, 5, 255, 5, 5, 240, 255, 100, 100, 100, 0, 200, 40, 40, 255]);
  assert.deepEqual([...quantize(d, 4, 1, pal)], [1, 2, 0, 1]);
});

test('a speck smaller than the threshold is absorbed by the neighbouring colour', () => {
  const W = 6,
    lab = grid(W, ['111111', '111111', '112111', '111111', '111111']);
  const n = despeckle(lab, W, 5, 4);
  assert.equal(lab[2 * W + 2], 1);
  assert.equal(n, 1);
});

test('a big enough shape is kept', () => {
  const W = 6,
    lab = grid(W, ['111111', '112211', '112211', '111111']);
  despeckle(lab, W, 4, 4);
  assert.equal(lab[1 * W + 2], 2);
});

test('a tiny isolated island on a transparent background disappears', () => {
  const W = 8,
    lab = grid(W, ['00000000', '00200000', '00200000', '00000000', '00000111', '00000111']);
  despeckle(lab, W, 6, 4);
  assert.equal(lab[1 * W + 2], 0);
  assert.equal(lab[2 * W + 2], 0);
  assert.equal(lab[4 * W + 6], 1);
});

test('a small transparent hole surrounded by colour is filled, not the background touching the edge', () => {
  const W = 6,
    lab = grid(W, ['000000', '011110', '011110', '010110', '011110', '000000']);
  despeckle(lab, W, 6, 4);
  assert.equal(lab[3 * W + 2], 1); // inner hole filled
  assert.equal(lab[0], 0); // outer background kept
});

test('connection is by the sides: two pixels on a diagonal are two specks', () => {
  const W = 4,
    lab = grid(W, ['1111', '1211', '1121', '1111']);
  despeckle(lab, W, 4, 2); // each speck = 1 px < 2
  assert.ok([...lab].every(v => v === 1));
});

test('threshold 0 or 1: nothing changes', () => {
  const W = 4,
    lab = grid(W, ['1111', '1211', '1111']),
    copy = lab.slice();
  assert.equal(despeckle(lab, W, 3, 0), 0);
  assert.deepEqual([...lab], [...copy]);
});

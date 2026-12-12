import {test} from 'node:test';
import assert from 'node:assert/strict';
import {budget} from '../js/yielding.js';
import {encodePngRows} from '../js/pngstream.js';
import {buildPdfRows} from '../js/pdf.js';
import {buildPSD, buildPSDAsync} from '../js/psd.js';

test('budget: does not yield until the allotted time has elapsed, then yields and restarts from zero', async () => {
  let t = 0,
    yields = 0;
  const c = budget(
    20,
    () => t,
    async () => {
      yields++;
    }
  );
  t = 10;
  assert.equal(await c(), false);
  t = 19;
  assert.equal(await c(), false);
  t = 20;
  assert.equal(await c(), true);
  assert.equal(yields, 1);
  t = 30;
  assert.equal(await c(), false);
  t = 41;
  assert.equal(await c(), true);
  assert.equal(yields, 2);
});
test('PNG: the result is identical with or without yielding, and it yields regularly', async () => {
  const W = 40,
    H = 200,
    row = y => new Uint8Array(W * 4).fill(y % 256);
  let yields = 0;
  const a = await encodePngRows(W, H, row, 300),
    b = await encodePngRows(W, H, row, 300, async () => {
      yields++;
      return true;
    });
  assert.deepEqual(Buffer.from(await a.arrayBuffer()), Buffer.from(await b.arrayBuffer()));
  assert.ok(yields >= 1);
});
test('PDF: the result is identical with or without yielding', async () => {
  const W = 40,
    H = 100,
    row = y => new Uint8Array(W * 4).fill(y % 256);
  const a = await buildPdfRows(W, H, row),
    b = await buildPdfRows(W, H, row, {yieldNow: async () => true});
  assert.deepEqual(Buffer.from(await a.arrayBuffer()), Buffer.from(await b.arrayBuffer()));
});
test('async PSD: same bytes as the sync version, with yielding', async () => {
  const n = 10 * 10,
    s = {w: 10, h: 10, p: [0, 1, 2, 3].map(k => new Uint8Array(n).fill(k * 60 + 10))};
  const items = [
    {x: 2, y: 3, sprite: s},
    {x: 30, y: 30, sprite: s, name: 'b'}
  ];
  let yields = 0;
  const a = buildPSD(100, 100, items),
    b = await buildPSDAsync(100, 100, items, async () => {
      yields++;
      return true;
    });
  assert.deepEqual(Buffer.from(await a.arrayBuffer()), Buffer.from(await b.arrayBuffer()));
  assert.ok(yields >= 2);
});

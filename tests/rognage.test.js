import test from 'node:test';
import assert from 'node:assert/strict';
import {limitesOpaques} from '../js/rognage.js';

const naif = (d, w, h, s) => {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > s) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
  return x1 < 0 ? null : {x0, y0, x1, y1};
};
const img = (w, h, f) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[(y * w + x) * 4 + 3] = f(x, y);
  return d;
};

test('rognage : image vide → null', () =>
  assert.equal(
    limitesOpaques(
      img(10, 8, () => 0),
      10,
      8,
      2
    ),
    null
  ));
test('rognage : seuil respecté (alpha ≤ 2 compte comme vide)', () => {
  assert.equal(
    limitesOpaques(
      img(5, 5, () => 2),
      5,
      5,
      2
    ),
    null
  );
  assert.deepEqual(
    limitesOpaques(
      img(5, 5, (x, y) => (x === 3 && y === 1 ? 3 : 0)),
      5,
      5,
      2
    ),
    {x0: 3, y0: 1, x1: 3, y1: 1}
  );
});
test('rognage : image pleine → tout le cadre', () =>
  assert.deepEqual(
    limitesOpaques(
      img(7, 4, () => 255),
      7,
      4,
      2
    ),
    {x0: 0, y0: 0, x1: 6, y1: 3}
  ));
test('rognage : même résultat que le balayage complet sur 300 images au hasard', () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let k = 0; k < 300; k++) {
    const w = 1 + Math.floor(rnd() * 40),
      h = 1 + Math.floor(rnd() * 40),
      nb = Math.floor(rnd() * 6),
      pts = Array.from({length: nb}, () => [
        Math.floor(rnd() * w),
        Math.floor(rnd() * h),
        Math.floor(rnd() * 256)
      ]);
    const d = img(w, h, (x, y) => {
      const p = pts.find(q => q[0] === x && q[1] === y);
      return p ? p[2] : 0;
    });
    assert.deepEqual(limitesOpaques(d, w, h, 2), naif(d, w, h, 2), 'image ' + k + ' ' + w + 'x' + h);
  }
});
test('rognage : marge transparente 2000 × 2000, cadre exact', () => {
  const w = 2000,
    h = 2000,
    d = img(w, h, (x, y) => (x > 300 && x < 1700 && y > 200 && y < 1800 ? 255 : 0));
  assert.deepEqual(limitesOpaques(d, w, h, 2), {x0: 301, y0: 201, x1: 1699, y1: 1799});
});
test('rognage : image pleine 2000 × 2000 (cas courant des photos) : au moins 10 fois plus rapide que le balayage complet', () => {
  const w = 2000,
    h = 2000,
    d = img(w, h, () => 255);
  const t0 = performance.now();
  limitesOpaques(d, w, h, 2);
  const t1 = performance.now();
  naif(d, w, h, 2);
  const t2 = performance.now();
  assert.ok((t1 - t0) * 10 < t2 - t1, 'rapide ' + (t1 - t0) + ' vs ' + (t2 - t1));
});

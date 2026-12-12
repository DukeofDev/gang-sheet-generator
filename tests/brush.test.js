import test from 'node:test';
import assert from 'node:assert/strict';
import {stroke} from '../js/brush.js';

const sum = m => m.reduce((a, b) => a + b, 0);

test('pinceau : un point efface un disque de rayon r', () => {
  const W = 21,
    H = 21,
    m = new Uint8Array(W * H).fill(1);
  stroke(m, {W: W, H: H, x0: 10, y0: 10, x1: 10, y1: 10, r: 3, value: 0});
  assert.equal(m[10 * W + 10], 0);
  assert.equal(m[10 * W + 13], 0); // à 3 px : dedans
  assert.equal(m[10 * W + 14], 1); // à 4 px : dehors
  assert.equal(m[13 * W + 13], 1); // coin du carré : hors du disque
  const n = W * H - sum(m);
  assert.ok(n >= 25 && n <= 37, 'surface du disque : ' + n);
});

test('pinceau : un trait continu sans trou entre deux points éloignés', () => {
  const W = 60,
    H = 20,
    m = new Uint8Array(W * H).fill(1);
  stroke(m, {W: W, H: H, x0: 5, y0: 10, x1: 54, y1: 10, r: 2, value: 0});
  for (let x = 5; x <= 54; x++) assert.equal(m[10 * W + x], 0, 'trou en x = ' + x);
  assert.equal(m[10 * W + 2], 1);
});

test("pinceau : restaurer remet à 1, et rien ne sort de l'image", () => {
  const W = 10,
    H = 10,
    m = new Uint8Array(W * H);
  stroke(m, {W: W, H: H, x0: 0, y0: 0, x1: 0, y1: 0, r: 4, value: 1});
  assert.equal(m[0], 1);
  assert.equal(m.length, 100);
  stroke(m, {W: W, H: H, x0: -50, y0: -50, x1: -40, y1: -40, r: 3, value: 1});
  stroke(m, {W: W, H: H, x0: 200, y0: 200, x1: 300, y1: 300, r: 3, value: 1});
  assert.equal(m.length, 100);
});

test("pinceau : les pixels verrouillés (déjà transparents dans l'image d'origine) ne sont jamais restaurés", () => {
  const W = 9,
    H = 1,
    m = new Uint8Array(W),
    lock = new Uint8Array(W);
  lock[4] = 1;
  stroke(m, {W: W, H: H, x0: 4, y0: 0, x1: 4, y1: 0, r: 4, value: 1, lock});
  assert.equal(m[4], 0);
  assert.equal(m[3], 1);
  assert.equal(m[5], 1);
});

test('pinceau : renvoie le nombre de pixels modifiés', () => {
  const m = new Uint8Array(100).fill(1);
  const n = stroke(m, {W: 10, H: 10, x0: 5, y0: 5, x1: 5, y1: 5, r: 1, value: 0});
  assert.equal(n, 100 - sum(m));
  assert.equal(stroke(m, {W: 10, H: 10, x0: 5, y0: 5, x1: 5, y1: 5, r: 1, value: 0}), 0);
});

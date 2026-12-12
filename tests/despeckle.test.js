import test from 'node:test';
import assert from 'node:assert/strict';
import {quantize, despeckle} from '../js/despeckle.js';

const grid = (W, rows) => Uint8Array.from(rows.join('').split('').map(Number));

test("quantize : chaque pixel prend l'indice de la couleur la plus proche, 0 = transparent", () => {
  const pal = [
    [255, 0, 0],
    [0, 0, 255]
  ];
  const d = new Uint8ClampedArray([250, 10, 5, 255, 5, 5, 240, 255, 100, 100, 100, 0, 200, 40, 40, 255]);
  assert.deepEqual([...quantize(d, 4, 1, pal)], [1, 2, 0, 1]);
});

test('une tache plus petite que le seuil est absorbée par la couleur voisine', () => {
  const W = 6,
    lab = grid(W, ['111111', '111111', '112111', '111111', '111111']);
  const n = despeckle(lab, W, 5, 4);
  assert.equal(lab[2 * W + 2], 1);
  assert.equal(n, 1);
});

test('une forme assez grande est conservée', () => {
  const W = 6,
    lab = grid(W, ['111111', '112211', '112211', '111111']);
  despeckle(lab, W, 4, 4);
  assert.equal(lab[1 * W + 2], 2);
});

test('une îlot isolé minuscule sur fond transparent disparaît', () => {
  const W = 8,
    lab = grid(W, ['00000000', '00200000', '00200000', '00000000', '00000111', '00000111']);
  despeckle(lab, W, 6, 4);
  assert.equal(lab[1 * W + 2], 0);
  assert.equal(lab[2 * W + 2], 0);
  assert.equal(lab[4 * W + 6], 1);
});

test('un petit trou transparent entouré de couleur est rempli, pas le fond qui touche le bord', () => {
  const W = 6,
    lab = grid(W, ['000000', '011110', '011110', '010110', '011110', '000000']);
  despeckle(lab, W, 6, 4);
  assert.equal(lab[3 * W + 2], 1); // trou intérieur comblé
  assert.equal(lab[0], 0); // fond extérieur gardé
});

test('la connexion se fait par les côtés : deux pixels en diagonale sont deux taches', () => {
  const W = 4,
    lab = grid(W, ['1111', '1211', '1121', '1111']);
  despeckle(lab, W, 4, 2); // chaque tache = 1 px < 2
  assert.ok([...lab].every(v => v === 1));
});

test('seuil 0 ou 1 : rien ne change', () => {
  const W = 4,
    lab = grid(W, ['1111', '1211', '1111']),
    copy = lab.slice();
  assert.equal(despeckle(lab, W, 3, 0), 0);
  assert.deepEqual([...lab], [...copy]);
});

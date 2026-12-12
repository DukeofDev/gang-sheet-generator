import {test} from 'node:test';
import assert from 'node:assert/strict';
import {debruiter, rendreNet, ameliorer} from '../js/ameliorer.js';
import {executer} from '../js/taches.js';

function img(W, H, f) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set(f(x, y), (y * W + x) * 4);
  return d;
}
const ecartType = (d, ch = 0) => {
  let s = 0,
    s2 = 0;
  const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    s += d[i + ch];
    s2 += d[i + ch] ** 2;
  }
  const m = s / n;
  return Math.sqrt(s2 / n - m * m);
};
let graine = 42;
const alea = () => (graine = (graine * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

test('débruiter : un aplat bruité devient plus lisse', () => {
  const W = 40,
    H = 40,
    d = img(W, H, () => {
      const b = Math.round((alea() - 0.5) * 24);
      return [120 + b, 120 + b, 120 + b, 255];
    });
  const avant = ecartType(d);
  debruiter(d, W, H, 1);
  assert.ok(ecartType(d) < avant * 0.7, 'le bruit doit baisser nettement');
});
test('débruiter : un contour net est conservé', () => {
  const W = 40,
    H = 20,
    d = img(W, H, x => (x < 20 ? [10, 10, 10, 255] : [240, 240, 240, 255]));
  debruiter(d, W, H, 2);
  assert.ok(d[(10 * W + 18) * 4] < 20 && d[(10 * W + 21) * 4] > 230, 'le bord noir/blanc reste net');
});
test("débruiter : l'alpha n'est jamais modifié", () => {
  const W = 10,
    H = 10,
    d = img(W, H, (x, y) => [100 + ((x * y) % 9), 100, 100, (x + y) % 2 ? 255 : 90]),
    a0 = Array.from(d).filter((_, i) => i % 4 === 3);
  debruiter(d, W, H, 2);
  assert.deepEqual(
    Array.from(d).filter((_, i) => i % 4 === 3),
    a0
  );
});
test('rendre net : un bord flou gagne en contraste, un aplat ne bouge pas', () => {
  const W = 40,
    H = 10,
    flou = img(W, H, x => {
      const v = Math.round(60 + 135 / (1 + Math.exp(-(x - 20) / 2.5)));
      return [v, v, v, 255];
    });
  const avant = ecartType(flou);
  rendreNet(flou, W, H, 1);
  assert.ok(ecartType(flou) > avant);
  const plat = img(W, H, () => [90, 90, 90, 255]);
  rendreNet(plat, W, H, 2);
  assert.ok(Array.from(plat).every((v, i) => (i % 4 === 3 ? v === 255 : v === 90)));
});
test('rendre net : jamais hors de 0 à 255, alpha intact', () => {
  const W = 20,
    H = 20,
    d = img(W, H, (x, y) => [(x * 13) % 256, (y * 29) % 256, 255, 200]);
  rendreNet(d, W, H, 2);
  assert.ok(d.every((v, i) => (i % 4 === 3 ? v === 200 : v >= 0 && v <= 255)));
});
test('niveau 0 : rien ne change', () => {
  const d = img(8, 8, (x, y) => [x * 20, y * 20, 7, 255]),
    c = d.slice();
  ameliorer(d, 8, 8, {debruit: 0, nettete: 0});
  assert.deepEqual(d, c);
});
test('la tâche « ameliorer » du Worker donne le même résultat que le calcul direct', async () => {
  const W = 30,
    H = 30,
    d = img(W, H, () => [120 + Math.round((alea() - 0.5) * 20), 100, 80, 255]),
    ref = d.slice();
  ameliorer(ref, W, H, {debruit: 1, nettete: 1});
  const r = await executer(
    'ameliorer',
    {data: d.slice(), width: W, height: H, debruit: 1, nettete: 1},
    () => {},
    {}
  );
  assert.deepEqual(Array.from(r), Array.from(ref));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {flood, autoMask, erode, buildCutData, alphaMask} from '../js/mask.js';

/** Image de test : fond blanc, carré rouge au centre (cx..cx+s). */
function scene(W, H, {x0, y0, s, bg = [255, 255, 255], fg = [200, 20, 20]}) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const inside = x >= x0 && x < x0 + s && y >= y0 && y < y0 + s,
        c = inside ? fg : bg,
        o = (y * W + x) * 4;
      d[o] = c[0];
      d[o + 1] = c[1];
      d[o + 2] = c[2];
      d[o + 3] = 255;
    }
  return {d, W, H};
}
const sum = m => m.reduce((a, b) => a + b, 0);

test('fond automatique : retire le fond uni, garde le sujet', () => {
  const img = scene(10, 10, {x0: 3, y0: 3, s: 4});
  const m = autoMask(img, 40);
  assert.equal(sum(m), 16);
  assert.equal(m[5 * 10 + 5], 1);
  assert.equal(m[0], 0);
});

test("fond automatique : un trou fermé garde la couleur du fond tant qu'on ne le touche pas", () => {
  const img = scene(12, 12, {x0: 2, y0: 2, s: 8});
  const o = (5 * 12 + 5) * 4; // trou blanc dans le carré
  img.d[o] = img.d[o + 1] = img.d[o + 2] = 255;
  const m = autoMask(img, 40);
  assert.equal(m[5 * 12 + 5], 1); // pas connecté au bord : gardé
  flood(img, m, {seeds: [5 * 12 + 5], ref: [255, 255, 255], tol: 40, value: 0, contig: true});
  assert.equal(m[5 * 12 + 5], 0); // retiré au clic
  assert.equal(m[4 * 12 + 4], 1); // le sujet reste
});

test('fond automatique : bruit léger toléré selon la tolérance', () => {
  const img = scene(10, 10, {x0: 3, y0: 3, s: 4, bg: [250, 250, 250]});
  for (let i = 0; i < 100; i++) img.d[i * 4] -= i % 7; // ±6 sur le rouge du fond
  assert.equal(sum(autoMask(img, 30)), 16);
  assert.ok(sum(autoMask(img, 0)) > 16); // tolérance 0 : le bruit empêche de tout retirer
});

test('fond déjà transparent : rien à retirer', () => {
  const img = scene(6, 6, {x0: 1, y0: 1, s: 4});
  for (let i = 0; i < 36; i++) {
    const x = i % 6,
      y = (i / 6) | 0;
    if (x < 1 || y < 1 || x > 4 || y > 4) img.d[i * 4 + 3] = 0;
  }
  assert.equal(sum(autoMask(img, 40)), 16);
});

test('flood global vs connecté', () => {
  const img = scene(8, 3, {x0: 0, y0: 0, s: 0}); // tout blanc
  const m = new Uint8Array(24).fill(1);
  for (let y = 0; y < 3; y++) {
    const o = (y * 8 + 4) * 4;
    img.d[o] = img.d[o + 1] = img.d[o + 2] = 0;
  } // colonne noire au milieu
  const a = m.slice();
  flood(img, a, {seeds: [0], ref: [255, 255, 255], tol: 10, value: 0, contig: true});
  assert.equal(sum(a), 12); // connecté : seul le blanc à gauche part ; la colonne noire et la droite (coupée du départ) restent
  const g = m.slice();
  flood(img, g, {seeds: [0], ref: [255, 255, 255], tol: 10, value: 0, contig: false});
  assert.equal(sum(g), 3); // global : tout le blanc est retiré, la colonne noire reste
});

test('flood restaurer', () => {
  const img = scene(4, 1, {x0: 0, y0: 0, s: 0});
  const m = new Uint8Array(4);
  flood(img, m, {seeds: [0], ref: [255, 255, 255], tol: 5, value: 1, contig: true});
  assert.equal(sum(m), 4);
});

test('contraction des bords', () => {
  const m = new Uint8Array(25);
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) m[y * 5 + x] = 1;
  assert.equal(sum(erode(m, 5, 5, 0)), 9);
  assert.equal(sum(erode(m, 5, 5, 1)), 1);
  assert.equal(sum(erode(m, 5, 5, 2)), 0);
});

test("contraction : le bord de l'image ne compte pas comme du vide", () => {
  const full = new Uint8Array(16).fill(1);
  assert.equal(sum(erode(full, 4, 4, 3)), 16);
});

test("découpe : pixels hors masque transparents, bord adouci vers l'intérieur", () => {
  const img = scene(7, 7, {x0: 0, y0: 0, s: 0});
  const m = new Uint8Array(49);
  for (let y = 2; y < 5; y++) for (let x = 2; x < 5; x++) m[y * 7 + x] = 1;
  const hard = buildCutData(img, m, false),
    soft = buildCutData(img, m, true);
  assert.equal(hard[(3 * 7 + 3) * 4 + 3], 255);
  assert.equal(hard[0 * 4 + 3], 0);
  assert.equal(soft[(3 * 7 + 3) * 4 + 3], 255); // centre : opaque
  const edge = soft[(2 * 7 + 2) * 4 + 3];
  assert.ok(edge > 0 && edge < 255, 'coin adouci : ' + edge);
  assert.equal(soft[(1 * 7 + 1) * 4 + 3], 0); // pas de débordement vers l'extérieur
});

test("masque d'une image déjà transparente", () => {
  const img = {d: new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 100, 0, 0, 0, 0]), W: 3, H: 1};
  assert.deepEqual([...alphaMask(img)], [1, 0, 0]);
  assert.deepEqual([...alphaMask(img, 50)], [1, 1, 0]);
});

test("bords adoucis : 2 px donne un dégradé plus long que 1 px, sans déborder à l'extérieur", () => {
  const W = 20,
    img = {d: new Uint8ClampedArray(W * W * 4).fill(200), W, H: W};
  const m = new Uint8Array(W * W);
  for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) m[y * W + x] = 1;
  const a = (c, x, y) => c[(y * W + x) * 4 + 3];
  const one = buildCutData(img, m, 1),
    two = buildCutData(img, m, 2);
  assert.ok(a(two, 5, 10) < 255 && a(two, 6, 10) < 255 && a(two, 7, 10) === 255, 'dégradé sur 2 px');
  assert.ok(a(one, 5, 10) < 255 && a(one, 6, 10) === 255, 'dégradé sur 1 px');
  assert.ok(a(two, 5, 10) < a(two, 6, 10), "plus on s'éloigne du bord, plus c'est opaque");
  assert.equal(a(two, 4, 10), 0);
  assert.equal(a(two, 10, 10), 255);
  assert.equal(a(buildCutData(img, m, 0), 5, 10), 255); // 0 = bord net
  assert.equal(a(buildCutData(img, m, true), 5, 10), a(one, 5, 10)); // true = 1 px, comme avant
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addOutline, outlinePx, parseColor} from '../js/contour.js';
import {extractPolygons} from '../js/cut-paths.js';
import {buildPdfRows} from '../js/pdf.js';

function img(W, H, f) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set(f(x, y), (y * W + x) * 4);
  return d;
}
const square = (x, y) => (x >= 10 && x < 20 && y >= 10 && y < 20 ? [200, 30, 30, 255] : [0, 0, 0, 0]);
const at = (r, x, y) => Array.from(r.rgba.slice((y * r.w + x) * 4, (y * r.w + x) * 4 + 4));

test('pxContour : mm → pixels à 300 DPI, 0 reste 0', () => {
  assert.equal(outlinePx(0, 300), 0);
  assert.equal(outlinePx(2, 300), 24);
  assert.equal(outlinePx(0.5, 300), 6);
});
test('parseCouleur : #rrggbb et noms usuels, sinon blanc', () => {
  assert.deepEqual(parseColor('#ff8000'), [255, 128, 0]);
  assert.deepEqual(parseColor('white'), [255, 255, 255]);
  assert.deepEqual(parseColor('???'), [255, 255, 255]);
});
test("contour : l'image grandit de px de chaque côté, le design reste centré", () => {
  const r = addOutline(img(30, 30, square), 30, 30, 4, [255, 255, 255]);
  assert.equal(r.w, 38);
  assert.equal(r.h, 38);
  assert.deepEqual(at(r, 4 + 15, 4 + 15), [200, 30, 30, 255]);
});
test('contour : le pixel juste à côté du design est de la couleur du contour, plein', () => {
  const r = addOutline(img(30, 30, square), 30, 30, 4, [0, 128, 255]);
  assert.deepEqual(at(r, 4 + 9, 4 + 15), [0, 128, 255, 255]);
});
test('contour : rond, pas carré — le coin du carré est plus proche que px mais pas la diagonale lointaine', () => {
  const r = addOutline(img(30, 30, square), 30, 30, 4, [255, 255, 255]);
  assert.equal(at(r, 4 + 9, 4 + 9)[3] > 200, true); // diagonale à 1,4 px : dans le contour
  assert.equal(at(r, 4 + 6, 4 + 6)[3], 0); // diagonale à 5,6 px : dehors
});
test('contour : au-delà de px pixels, transparent', () => {
  const r = addOutline(img(30, 30, square), 30, 30, 4, [255, 255, 255]);
  assert.equal(at(r, 4 + 4, 4 + 15)[3], 0);
});
test('contour : px = 0 ne change rien', () => {
  const d = img(30, 30, square),
    r = addOutline(d, 30, 30, 0, [255, 255, 255]);
  assert.equal(r.w, 30);
  assert.deepEqual(Array.from(r.rgba), Array.from(d));
});
test('contour : un design qui touche le bord est entièrement entouré (pas de coupe)', () => {
  const r = addOutline(
    img(10, 10, () => [9, 9, 9, 255]),
    10,
    10,
    3,
    [255, 255, 255]
  );
  assert.deepEqual(at(r, 0, 5), [255, 255, 255, 255]);
  assert.deepEqual(at(r, 3, 3), [9, 9, 9, 255]);
});

/* ---- lignes de découpe ---- */
const bbox = p => {
  const xs = p.map(q => q[0]),
    ys = p.map(q => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
test("découpe : un carré donne un polygone qui l'entoure", () => {
  const ps = extractPolygons(img(30, 30, square), 30, 30);
  assert.equal(ps.length, 1);
  const [x0, y0, x1, y1] = bbox(ps[0]);
  assert.ok(
    Math.abs(x0 - 10) <= 1 && Math.abs(y0 - 10) <= 1 && Math.abs(x1 - 20) <= 1 && Math.abs(y1 - 20) <= 1,
    JSON.stringify(bbox(ps[0]))
  );
});
test('découpe : un carré se résume à peu de points (simplifié)', () => {
  assert.ok(extractPolygons(img(30, 30, square), 30, 30)[0].length <= 8);
});
test('découpe : un anneau ne donne que son contour extérieur', () => {
  const ps = extractPolygons(
    img(40, 40, (x, y) => {
      const d = Math.hypot(x - 20, y - 20);
      return d < 15 && d > 7 ? [0, 0, 0, 255] : [0, 0, 0, 0];
    }),
    40,
    40
  );
  assert.equal(ps.length, 1);
  const [x0, , x1] = bbox(ps[0]);
  assert.ok(x1 - x0 > 26);
});
test('découpe : deux formes séparées, deux polygones ; la poussière est ignorée', () => {
  const ps = extractPolygons(
    img(60, 30, (x, y) =>
      (x >= 5 && x < 20 && y >= 5 && y < 20) ||
      (x >= 35 && x < 50 && y >= 5 && y < 20) ||
      (x === 28 && y === 25)
        ? [1, 1, 1, 255]
        : [0, 0, 0, 0]
    ),
    60,
    30
  );
  assert.equal(ps.length, 2);
});
test('découpe : image vide → aucun polygone', () => {
  assert.deepEqual(
    extractPolygons(
      img(10, 10, () => [0, 0, 0, 0]),
      10,
      10
    ),
    []
  );
});
test("découpe : coordonnées dans l'image d'origine même si on analyse en réduit", () => {
  const W = 1200,
    ps = extractPolygons(
      img(W, W, (x, y) => (x >= 400 && x < 800 && y >= 300 && y < 900 ? [1, 1, 1, 255] : [0, 0, 0, 0])),
      W,
      W
    );
  const [x0, y0, x1, y1] = bbox(ps[0]);
  assert.ok(
    Math.abs(x0 - 400) <= 6 && Math.abs(y0 - 300) <= 6 && Math.abs(x1 - 800) <= 6 && Math.abs(y1 - 900) <= 6
  );
});

/* ---- PDF ---- */
test("PDF : lignes de découpe en couleur d'accompagnement CutContour, y inversé, sans toucher l'image", async () => {
  const row = new Uint8Array(40 * 4).fill(255);
  const withoutCuts = await buildPdfRows(40, 40, () => row, 300),
    withCuts = await buildPdfRows(
      40,
      40,
      () => row,
      300,
      async () => false,
      [
        [
          [10, 10],
          [30, 10],
          [30, 20]
        ]
      ]
    );
  const t = Buffer.from(await withCuts.arrayBuffer()).toString('latin1');
  assert.match(t, /\/Separation \/CutContour \/DeviceCMYK/);
  assert.match(t, /\/CS0 CS 1 SCN/);
  assert.match(t, /2\.4 7\.2 m 7\.2 7\.2 l 7\.2 4\.8 l h S/);
  assert.ok(
    !Buffer.from(await withoutCuts.arrayBuffer())
      .toString('latin1')
      .includes('CutContour')
  );
});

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

test('outlinePx: mm -> pixels at 300 DPI, 0 stays 0', () => {
  assert.equal(outlinePx(0, 300), 0);
  assert.equal(outlinePx(2, 300), 24);
  assert.equal(outlinePx(0.5, 300), 6);
});
test('parseColor: #rrggbb and common names, otherwise white', () => {
  assert.deepEqual(parseColor('#ff8000'), [255, 128, 0]);
  assert.deepEqual(parseColor('white'), [255, 255, 255]);
  assert.deepEqual(parseColor('???'), [255, 255, 255]);
});
test('outline: the image grows by px on each side, the design stays centred', () => {
  const r = addOutline(img(30, 30, square), 30, 30, 4, [255, 255, 255]);
  assert.equal(r.w, 38);
  assert.equal(r.h, 38);
  assert.deepEqual(at(r, 4 + 15, 4 + 15), [200, 30, 30, 255]);
});
test('outline: the pixel right next to the design is the outline colour, solid', () => {
  const r = addOutline(img(30, 30, square), 30, 30, 4, [0, 128, 255]);
  assert.deepEqual(at(r, 4 + 9, 4 + 15), [0, 128, 255, 255]);
});
test('outline: round, not square — the square corner is closer than px but not the far diagonal', () => {
  const r = addOutline(img(30, 30, square), 30, 30, 4, [255, 255, 255]);
  assert.equal(at(r, 4 + 9, 4 + 9)[3] > 200, true); // diagonal at 1.4 px: inside the outline
  assert.equal(at(r, 4 + 6, 4 + 6)[3], 0); // diagonal at 5.6 px: outside
});
test('outline: beyond px pixels, transparent', () => {
  const r = addOutline(img(30, 30, square), 30, 30, 4, [255, 255, 255]);
  assert.equal(at(r, 4 + 4, 4 + 15)[3], 0);
});
test('contour : px = 0 ne change rien', () => {
  const d = img(30, 30, square),
    r = addOutline(d, 30, 30, 0, [255, 255, 255]);
  assert.equal(r.w, 30);
  assert.deepEqual(Array.from(r.rgba), Array.from(d));
});
test('outline: a design touching the edge is entirely surrounded (no cut)', () => {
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

/* ---- cut lines ---- */
const bbox = p => {
  const xs = p.map(q => q[0]),
    ys = p.map(q => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
test('cut: a square gives a polygon around it', () => {
  const ps = extractPolygons(img(30, 30, square), 30, 30);
  assert.equal(ps.length, 1);
  const [x0, y0, x1, y1] = bbox(ps[0]);
  assert.ok(
    Math.abs(x0 - 10) <= 1 && Math.abs(y0 - 10) <= 1 && Math.abs(x1 - 20) <= 1 && Math.abs(y1 - 20) <= 1,
    JSON.stringify(bbox(ps[0]))
  );
});
test('cut: a square boils down to few points (simplified)', () => {
  assert.ok(extractPolygons(img(30, 30, square), 30, 30)[0].length <= 8);
});
test('cut: a ring gives only its outer contour', () => {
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
test('cut: two separate shapes, two polygons; dust is ignored', () => {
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
test('cut: empty image -> no polygon', () => {
  assert.deepEqual(
    extractPolygons(
      img(10, 10, () => [0, 0, 0, 0]),
      10,
      10
    ),
    []
  );
});
test('cut: coordinates in the original image even when analysing a reduced one', () => {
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
test('PDF: cut lines in the CutContour spot colour, y flipped, without touching the image', async () => {
  const row = new Uint8Array(40 * 4).fill(255);
  const withoutCuts = await buildPdfRows(40, 40, () => row),
    withCuts = await buildPdfRows(40, 40, () => row, {
      cutPaths: [
        [
          [10, 10],
          [30, 10],
          [30, 20]
        ]
      ]
    });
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

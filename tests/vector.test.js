import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {svgInfo, sizedSvg, medianCut, denoise, solidify, traceRgba} from '../js/vector.js';

const ctx = {self: {}};
vm.runInNewContext(fs.readFileSync(new URL('../js/vendor/imagetracer.min.js', import.meta.url), 'utf8'), ctx);
const tracer = ctx.self.ImageTracer;

test('svgInfo : viewBox, sinon width/height, sinon rien', () => {
  assert.deepEqual(svgInfo('<svg xmlns="x" viewBox="0 0 200 100"><rect/></svg>'), [0, 0, 200, 100]);
  assert.deepEqual(svgInfo('<svg viewBox="10,20,30,40">'), [10, 20, 30, 40]);
  assert.deepEqual(svgInfo('<svg width="50px" height="25px">'), [0, 0, 50, 25]);
  assert.equal(svgInfo('<svg>'), null);
  assert.equal(svgInfo('pas un svg'), null);
  assert.equal(svgInfo('<svg viewBox="0 0 0 10">'), null);
});

test('sizedSvg : taille exacte en pixels, remplit tout le cadre', () => {
  const out = sizedSvg(
    {
      text: '<?xml version="1.0"?><svg width="10" height="10" viewBox="0 0 1 1" stroke-width="2"><g/></svg>',
      vb: [5, 6, 200, 100]
    },
    600,
    300
  );
  assert.match(
    out,
    /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="600" height="300" viewBox="5 6 200 100" preserveAspectRatio="none"/
  );
  assert.match(out, /stroke-width="2"/); // un autre attribut n'est pas touché
  assert.equal((out.match(/width="/g) || []).length, 2); // width + stroke-width : pas de doublon
  assert.equal((out.match(/viewBox=/g) || []).length, 1);
});

test('sizedSvg : garde un xmlns existant', () => {
  const out = sizedSvg(
    {text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"></svg>', vb: [0, 0, 2, 2]},
    10,
    10
  );
  assert.equal((out.match(/xmlns=/g) || []).length, 1);
});

test('medianCut : retrouve deux groupes de couleurs', () => {
  const pts = [];
  for (let i = 0; i < 50; i++) {
    pts.push([250, 5 + (i % 3), 5]);
    pts.push([5, 5, 250 - (i % 3)]);
  }
  const pal = medianCut(pts, 2);
  assert.equal(pal.length, 2);
  const reds = pal.filter(c => c[0] > 200),
    blues = pal.filter(c => c[2] > 200);
  assert.equal(reds.length, 1);
  assert.equal(blues.length, 1);
  assert.ok(medianCut(pts, 8).length <= 8);
});

test('denoise : efface le bruit mais garde un bord net', () => {
  const W = 8,
    H = 4,
    d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4,
        base = x < 4 ? 20 : 220,
        n = ((x + y) % 2) * 6;
      d[o] = base + n;
      d[o + 1] = base;
      d[o + 2] = base;
      d[o + 3] = 255;
    }
  const out = denoise(d, W, H, 1, 26, 1);
  assert.ok(Math.abs(out[(1 * W + 1) * 4] - out[(1 * W + 2) * 4]) <= 3, 'zone gauche lissée');
  assert.ok(out[(1 * W + 6) * 4] - out[(1 * W + 1) * 4] > 150, 'le bord reste net');
});

test("solidify : une jointure semi-transparente à l'intérieur devient opaque, pas le bord", () => {
  const W = 5,
    H = 5,
    d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) d[i * 4 + 3] = 255;
  d[(2 * W + 2) * 4 + 3] = 230; // jointure intérieure
  d[(0 * W + 2) * 4 + 3] = 200; // bord de l'image : gardé tel quel
  solidify(d, W, H);
  assert.equal(d[(2 * W + 2) * 4 + 3], 255);
  assert.equal(d[(0 * W + 2) * 4 + 3], 200);
});

test('traceRgba : un carré rouge sur fond transparent donne un SVG valide', async () => {
  const W = 40,
    H = 40,
    data = new Uint8ClampedArray(W * H * 4);
  for (let y = 10; y < 30; y++)
    for (let x = 10; x < 30; x++) {
      const o = (y * W + x) * 4;
      data[o] = 220;
      data[o + 1] = 20;
      data[o + 2] = 30;
      data[o + 3] = 255;
    }
  const stages = [];
  const r = await traceRgba(tracer, {data, width: W, height: H}, {ncol: 4, prec: 'norm', noise: 1}, s =>
    stages.push(s)
  );
  assert.equal(r.W, 40);
  assert.equal(r.H, 40);
  assert.ok(r.shapes >= 1);
  assert.match(
    r.text,
    /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="40" height="40" viewBox="0 0 40 40">/
  );
  assert.match(r.text, /<\/svg>$/);
  assert.doesNotMatch(r.text, /opacity="0"/); // pas de forme transparente
  assert.ok(stages.length >= 1);
});

test('traceRgba : image vide -> erreur claire', async () => {
  await assert.rejects(
    () => traceRgba(tracer, {data: new Uint8ClampedArray(16 * 4), width: 4, height: 4}),
    /sujet est vide/
  );
});

function speckled() {
  const W = 90,
    H = 90,
    data = new Uint8ClampedArray(W * H * 4);
  const put = (x, y, c) => data.set([...c, 255], (y * W + x) * 4);
  for (let y = 10; y < 80; y++) for (let x = 10; x < 80; x++) put(x, y, [220, 20, 30]);
  for (let k = 0; k < 10; k++) {
    const sx = 14 + (k % 5) * 13,
      sy = 16 + Math.floor(k / 5) * 30;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) put(sx + x, sy + y, [20, 30, 220]);
  }
  return {data, width: W, height: H};
}

test('traceRgba : « ignorer les petites formes » allège le SVG', async () => {
  const base = {ncol: 4, prec: 'fine', noise: 0};
  const full = await traceRgba(tracer, speckled(), {...base, minArea: 0});
  const light = await traceRgba(tracer, speckled(), {...base, minArea: 20});
  assert.ok(full.shapes >= 10, 'avec les taches : ' + full.shapes);
  assert.ok(light.shapes <= 3, 'sans les taches : ' + light.shapes);
  assert.ok(light.text.length < full.text.length / 2);
});

test('traceRgba : la simplification (curseur 0-100) réduit le poids du tracé', async () => {
  const W = 80,
    H = 80,
    data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const r = Math.hypot(x - 40, y - 40),
        a = r < 30 + 3 * Math.sin(Math.atan2(y - 40, x - 40) * 9);
      data.set(a ? [30, 120, 200, 255] : [0, 0, 0, 0], (y * W + x) * 4);
    }
  const fine = await traceRgba(tracer, {data, width: W, height: H}, {ncol: 4, simp: 0, noise: 0});
  const coarse = await traceRgba(tracer, {data, width: W, height: H}, {ncol: 4, simp: 100, noise: 0});
  assert.ok(coarse.text.length < fine.text.length, coarse.text.length + ' < ' + fine.text.length);
});

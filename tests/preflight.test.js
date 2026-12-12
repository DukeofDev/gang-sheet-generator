import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyze, applyAlphaThreshold, removeIsolated, minPx} from '../js/preflight.js';
import {listProblems} from '../js/problems.js';

/** Image w × h transparente ; dessine avec rect(x,y,w,h,[r,g,b,a]). */
const img = (w, h) => {
  const d = new Uint8ClampedArray(w * h * 4);
  const rect = (x, y, rw, rh, c = [200, 30, 30, 255]) => {
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) d.set(c, (j * w + i) * 4);
  };
  const px = (x, y) => d.slice((y * w + x) * 4, (y * w + x) * 4 + 4);
  return {d, w, h, rect, px};
};

test('une forme pleine et nette : aucun problème', () => {
  const a = img(100, 100);
  a.rect(20, 20, 60, 60);
  const r = analyze(a.d, 100, 100, {dpi: 300});
  assert.equal(r.semiRatio, 0);
  assert.equal(r.isolated, 0);
  assert.equal(r.whiteRatio, 0);
  assert.ok(r.thinRatio < 0.001);
});
test('pixels semi-transparents : proportion mesurée parmi les pixels visibles', () => {
  const a = img(100, 100);
  a.rect(10, 10, 40, 80);
  a.rect(50, 10, 40, 80, [200, 30, 30, 120]);
  const r = analyze(a.d, 100, 100, {dpi: 300});
  assert.ok(Math.abs(r.semiRatio - 0.5) < 0.01, 'moitié du design est semi-transparent : ' + r.semiRatio);
});
test('quasi invisible (alpha ≤ 10) ou presque plein (≥ 245) ne compte pas comme semi-transparent', () => {
  const a = img(50, 50);
  a.rect(5, 5, 20, 40, [0, 0, 0, 250]);
  a.rect(25, 5, 20, 40, [0, 0, 0, 5]);
  assert.equal(analyze(a.d, 50, 50, {dpi: 300}).semiRatio, 0);
});
test('pixels isolés : de la poussière loin du sujet est comptée', () => {
  const a = img(100, 100);
  a.rect(30, 30, 40, 40);
  for (const [x, y] of [
    [2, 2],
    [95, 5],
    [5, 90],
    [90, 92]
  ])
    a.rect(x, y, 1, 1);
  assert.equal(analyze(a.d, 100, 100, {dpi: 300}).isolated, 4);
});
test("un tout petit design n'est pas de la poussière", () => {
  const a = img(10, 10);
  a.rect(4, 4, 2, 2);
  assert.equal(analyze(a.d, 10, 10, {dpi: 300}).isolated, 0);
});
test('retirerIsoles efface la poussière et garde le sujet', () => {
  const a = img(100, 100);
  a.rect(30, 30, 40, 40);
  a.rect(2, 2, 1, 1);
  a.rect(95, 95, 2, 2);
  const n = removeIsolated(a.d, 100, 100);
  assert.equal(n, 2);
  assert.equal(a.px(2, 2)[3], 0);
  assert.equal(a.px(95, 95)[3], 0);
  assert.equal(a.px(40, 40)[3], 255);
  assert.equal(analyze(a.d, 100, 100, {dpi: 300}).isolated, 0);
});
test('blanc sur blanc : un design presque entièrement blanc est signalé', () => {
  const a = img(60, 60);
  a.rect(10, 10, 40, 40, [255, 255, 255, 255]);
  assert.ok(analyze(a.d, 60, 60, {dpi: 300}).whiteRatio > 0.99);
  const b = img(60, 60);
  b.rect(10, 10, 40, 40, [255, 255, 255, 255]);
  b.rect(10, 10, 40, 4, [0, 0, 0, 255]);
  assert.ok(
    analyze(b.d, 60, 60, {dpi: 300}).whiteRatio > 0.85 && analyze(b.d, 60, 60, {dpi: 300}).whiteRatio < 0.95
  );
  const c = img(60, 60);
  c.rect(10, 10, 40, 40);
  assert.equal(analyze(c.d, 60, 60, {dpi: 300}).whiteRatio, 0);
});
test('lignes trop fines : une ligne de 1 px à 300 DPI est repérée, un trait épais non', () => {
  const a = img(200, 200);
  a.rect(20, 100, 160, 1); // 1 px ≈ 0,08 mm
  assert.ok(analyze(a.d, 200, 200, {dpi: 300}).thinRatio > 0.9);
  const b = img(200, 200);
  b.rect(20, 100, 160, 8); // 8 px ≈ 0,68 mm
  assert.ok(analyze(b.d, 200, 200, {dpi: 300}).thinRatio < 0.01);
});
test('lignes fines : la largeur minimale dépend du DPI réel (même trait, DPI plus bas = plus épais en vrai)', () => {
  assert.equal(minPx(300, 0.3), 4);
  assert.equal(minPx(150, 0.3), 2);
  assert.ok(minPx(50, 0.3) >= 2);
  const a = img(200, 200);
  a.rect(20, 100, 160, 3); // 3 px
  assert.ok(analyze(a.d, 200, 200, {dpi: 300}).thinRatio > 0.9, '3 px à 300 DPI = 0,25 mm : trop fin');
  assert.ok(analyze(a.d, 200, 200, {dpi: 150}).thinRatio < 0.01, '3 px à 150 DPI = 0,5 mm : correct');
});
test("forme pleine avec une fine antenne : seule l'antenne est fine", () => {
  const a = img(200, 200);
  a.rect(60, 60, 80, 80);
  a.rect(100, 20, 1, 40);
  const r = analyze(a.d, 200, 200, {dpi: 300});
  assert.ok(r.thinRatio > 0.005 && r.thinRatio < 0.02);
});
test('appliquerSeuilAlpha : pixels nets (0 ou 255), nombre de pixels changés renvoyé', () => {
  const a = img(10, 10);
  a.rect(0, 0, 5, 10, [10, 20, 30, 200]);
  a.rect(5, 0, 5, 10, [10, 20, 30, 60]);
  const n = applyAlphaThreshold(a.d, 128);
  assert.equal(n, 100);
  assert.equal(a.px(0, 0)[3], 255);
  assert.equal(a.px(7, 3)[3], 0);
  assert.equal(analyze(a.d, 10, 10, {dpi: 300}).semiRatio, 0);
});
test('analyser gère une image vide sans diviser par zéro', () => {
  const a = img(20, 20);
  const r = analyze(a.d, 20, 20, {dpi: 300});
  assert.deepEqual([r.semiRatio, r.isolated, r.whiteRatio, r.thinRatio], [0, 0, 0, 0]);
});
test('grande image : analysée en sous-échantillonnant, résultat cohérent', () => {
  const a = img(4000, 3000);
  a.rect(500, 500, 3000, 2000);
  const r = analyze(a.d, 4000, 3000, {dpi: 300, maxPx: 1_000_000});
  assert.equal(r.isolated, 0);
  assert.ok(r.thinRatio < 0.001);
});

// --- liens avec « À corriger »
const base = {
  kind: 'raster',
  srcPx: 1500,
  widthIn: 3,
  empty: false,
  background: 'transparent',
  exactDuplicateOf: null,
  nearDuplicateOf: null
};
test('« À corriger » : semi-transparents → avertissement avec correction « seuil »', () => {
  const p = listProblems({...base, preflight: {semiRatio: 0.3, isolated: 0, whiteRatio: 0, thinRatio: 0}});
  const x = p.find(q => q.code === 'semi-transparent');
  assert.equal(x.severity, 'warn');
  assert.equal(x.action, 'threshold');
  assert.match(x.text, /30 %/);
});
test('« À corriger » : poussière → correction « nettoyer » ; blanc et lignes fines sans correction automatique', () => {
  const p = listProblems({...base, preflight: {semiRatio: 0, isolated: 7, whiteRatio: 0.97, thinRatio: 0.2}});
  assert.equal(p.find(q => q.code === 'isolated-pixels').action, 'removeDust');
  assert.equal(p.find(q => q.code === 'white-on-white').action, undefined);
  assert.equal(p.find(q => q.code === 'thin-lines').action, undefined);
});
test("« À corriger » : rien d'anormal → rien de plus ; SVG ignoré ; corrections déjà faites masquent le problème", () => {
  assert.equal(
    listProblems({...base, preflight: {semiRatio: 0.01, isolated: 1, whiteRatio: 0.1, thinRatio: 0.001}})
      .length,
    0
  );
  assert.equal(
    listProblems({
      ...base,
      kind: 'svg',
      srcPx: Infinity,
      preflight: {semiRatio: 0.9, isolated: 9, whiteRatio: 1, thinRatio: 1}
    }).length,
    0
  );
  assert.equal(
    listProblems({
      ...base,
      preflight: {semiRatio: 0.3, isolated: 7, whiteRatio: 0, thinRatio: 0},
      applied: {threshold: true, removeDust: true}
    }).length,
    0
  );
  assert.equal(listProblems(base).length, 0, 'pas encore analysé');
});

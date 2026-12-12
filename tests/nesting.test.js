import test from 'node:test';
import assert from 'node:assert/strict';
import {rotate90Mask, nestShapes, chooseBestPlan} from '../js/nesting.js';
import {rotate90Rgba} from '../js/sprite.js';

const mask = (gw, gh, f) => {
  const data = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) data[y * gw + x] = f(x, y) ? 1 : 0;
  return {gw, gh, data};
};
const rect = (w, h) => mask(w, h, () => true);
const L_SHAPE = mask(10, 10, (x, y) => x < 3 || y >= 7); // « L » : épaisseur 3, coin libre en haut à droite
const dsn = (id, m, o = {}) => ({id, w: m.gw, h: m.gh, qty: 1, rotate: false, mask: m, ...o});
const base = (designs, o = {}) => ({pageW: 10, pageH: 12, margin: 0, gap: 0, cell: 1, designs, ...o});

/** Cellules occupées par chaque copie placée, d'après le masque (tourné si rot). */
function cellules(items, designs) {
  return items.map(it => {
    const d = designs.find(x => x.id === it.id);
    let m = d.mask;
    const w = m.gw,
      h = m.gh;
    if (it.rot) {
      m = {gw: h, gh: w, data: rotate90Mask(m.data, w, h)};
    }
    const out = [];
    for (let y = 0; y < m.gh; y++)
      for (let x = 0; x < m.gw; x++) if (m.data[y * m.gw + x]) out.push([it.x + x, it.y + y]);
    return out;
  });
}

test('rotate90Mask : même rotation que rotate90Rgba (celle des sprites exportés)', () => {
  const w = 5,
    h = 3,
    m = mask(w, h, (x, y) => (x * 7 + y * 3) % 4 === 0),
    rgba = new Uint8ClampedArray(w * h * 4);
  m.data.forEach((v, i) => {
    rgba[i * 4 + 3] = v ? 255 : 0;
  });
  const r = rotate90Rgba(rgba, w, h),
    a = rotate90Mask(m.data, w, h);
  for (let i = 0; i < a.length; i++) assert.equal(a[i], r[i * 4 + 3] ? 1 : 0);
});
test("emboiter : un petit carré se glisse dans le creux d'un L (1 page au lieu de 2)", () => {
  const ds = [dsn('L', L_SHAPE), dsn('c', rect(3, 3))],
    r = nestShapes(base(ds));
  assert.equal(r.pages.length, 1);
  assert.equal(r.pages[0].items.length, 2);
  const [a, b] = cellules(r.pages[0].items, ds),
    occupied = new Set(a.map(c => c.join()));
  assert.ok(
    b.every(c => !occupied.has(c.join())),
    'aucune cellule partagée'
  );
});
test('emboiter : jamais deux copies sur la même cellule (80 copies de formes variées)', () => {
  const ds = [
    dsn('L', L_SHAPE, {qty: 20, rotate: true}),
    dsn('c', rect(3, 3), {qty: 40}),
    dsn('b', rect(6, 2), {qty: 20, rotate: true})
  ];
  const r = nestShapes(base(ds, {pageW: 60, pageH: 60}));
  for (const pg of r.pages) {
    const seen = new Set();
    for (const cs of cellules(pg.items, ds))
      for (const c of cs) {
        assert.ok(!seen.has(c.join()));
        seen.add(c.join());
      }
  }
  assert.equal(
    r.pages.reduce((t, p) => t + p.items.length, 0),
    80
  );
});
test("emboiter : l'écart demandé est respecté entre silhouettes (distance ≥ gap)", () => {
  const ds = [dsn('L', L_SHAPE, {qty: 3, rotate: true}), dsn('c', rect(3, 3), {qty: 3})],
    gap = 3,
    r = nestShapes(base(ds, {pageW: 40, pageH: 40, gap}));
  const cs = cellules(r.pages[0].items, ds);
  for (let i = 0; i < cs.length; i++)
    for (let j = i + 1; j < cs.length; j++)
      for (const a of cs[i])
        for (const b of cs[j]) assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) >= gap, 'trop proches');
});
test('emboiter : marge respectée et dessin dans la page', () => {
  const ds = [dsn('L', L_SHAPE, {qty: 6, rotate: true})],
    r = nestShapes(base(ds, {pageW: 50, pageH: 50, margin: 4, gap: 1}));
  for (const it of r.pages.flatMap(p => p.items))
    assert.ok(it.x >= 4 && it.y >= 4 && it.x + it.w <= 46 && it.y + it.h <= 46, JSON.stringify(it));
});
test('emboiter : sans masque, se comporte comme des rectangles qui ne se chevauchent pas', () => {
  const ds = [{id: 'a', w: 8, h: 5, qty: 6, rotate: false, mask: null}],
    r = nestShapes(base(ds, {pageW: 20, pageH: 20}));
  const it = r.pages.flatMap(p => p.items);
  for (let i = 0; i < it.length; i++)
    for (let j = i + 1; j < it.length; j++) {
      const a = it[i],
        b = it[j];
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
    }
});
test('emboiter : design trop grand → non placé, comme planSheet', () => {
  const r = nestShapes(base([dsn('g', rect(30, 30), {qty: 2})]));
  assert.deepEqual(r.unplaced, [{id: 'g', count: 2, reason: 'too-large'}]);
  assert.equal(r.pages.length, 0);
});
test('emboiter : déterministe', () => {
  const ds = [dsn('L', L_SHAPE, {qty: 9, rotate: true}), dsn('c', rect(3, 3), {qty: 5})],
    o = base(ds, {pageW: 40, pageH: 40});
  assert.deepEqual(nestShapes(o), nestShapes(o));
});
test('emboiter : la rotation est utilisée quand elle aide', () => {
  const ds = [dsn('b', rect(11, 3), {qty: 3, rotate: true})],
    r = nestShapes(base(ds, {pageW: 10, pageH: 12})); // 11 × 3 ne tient que couché sur le côté
  assert.equal(r.pages.length, 1);
  assert.ok(r.pages[0].items.every(i => i.rot));
});
test('planChoisi : jamais pire que les rectangles, et choisit le contour quand il gagne', () => {
  const ds = [dsn('L', L_SHAPE), dsn('c', rect(3, 3))],
    r = chooseBestPlan(base(ds));
  assert.equal(r.mode, 'contour');
  assert.equal(r.pages.length, 1);
  const ds2 = [dsn('a', rect(5, 5), {qty: 4})],
    r2 = chooseBestPlan(base(ds2, {pageW: 10, pageH: 10}));
  assert.equal(r2.pages.length, 1);
  assert.equal(r2.mode, 'rect'); // égalité : on garde le plan classique
});
test('planChoisi : le taux de remplissage compte la forme visible, pas le rectangle', () => {
  const r = chooseBestPlan(base([dsn('L', L_SHAPE), dsn('c', rect(3, 3))])),
    vu = L_SHAPE.data.reduce((t, v) => t + v, 0) + 9;
  assert.ok(Math.abs(r.pages[0].fill - (vu / 120) * 100) < 0.01, String(r.pages[0].fill));
});
test('emboiter : 100 copies sur une page de 220 × 280 cellules en moins de 3 s', () => {
  const bigL = mask(40, 40, (x, y) => x < 12 || y >= 28),
    ds = [dsn('L', bigL, {qty: 60, rotate: true}), dsn('c', rect(12, 12), {qty: 40})];
  const t0 = performance.now(),
    r = nestShapes(base(ds, {pageW: 220, pageH: 280, gap: 2}));
  const dt = performance.now() - t0;
  assert.ok(r.pages.length >= 1 && dt < 3000, 'durée ' + Math.round(dt) + ' ms');
});

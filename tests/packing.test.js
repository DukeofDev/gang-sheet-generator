import test from 'node:test';
import assert from 'node:assert/strict';
import {pack, layout} from '../js/packing.js';
import {mmToPx} from '../js/units.js';

/** Checks: everything is inside the area, no overlap, `gap` px between two designs. */
function check(items, areaW, areaH, gap) {
  for (const p of items) {
    assert.ok(
      p.x >= 0 && p.y >= 0 && p.x + p.w <= areaW && p.y + p.h <= areaH,
      'hors de la zone : ' + JSON.stringify(p)
    );
  }
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i],
        b = items[j];
      const farApart =
        a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y;
      assert.ok(farApart, 'trop proches ou chevauchés : ' + JSON.stringify([a, b]));
    }
}

test('pack: simple grid without rotation', () => {
  // 2400 x 3150 area, 600 px squares, 36 px gap: 3 columns x 5 rows
  const items = pack(2400, 3150, 600, 600, 36, false);
  assert.equal(items.length, 15);
  check(items, 2400, 3150, 36);
});

test('pack: too big for the area -> nothing', () => {
  assert.deepEqual(pack(1000, 1000, 1200, 1200, 36, true), []);
});

test('pack: 90° rotation can fit more and stays valid', () => {
  const areaW = 2400,
    areaH = 3150,
    gap = 36;
  const flat = pack(areaW, areaH, 700, 400, gap, false),
    turned = pack(areaW, areaH, 700, 400, gap, true);
  assert.ok(turned.length >= flat.length);
  check(turned, areaW, areaH, gap);
  check(flat, areaW, areaH, gap);
});

test('pack: rotation is used when it is the only way to fit', () => {
  // 3000 px long does not fit in 2400 wide: only the rotated orientation fits
  const items = pack(2400, 3150, 3000, 500, 36, true);
  assert.ok(items.length >= 1);
  assert.ok(items.every(p => p.rot));
  check(items, 2400, 3150, 36);
  assert.deepEqual(pack(2400, 3150, 3000, 500, 36, false).length, 0);
});

test('pack: stable result (same input, same output)', () => {
  assert.deepEqual(pack(2400, 3150, 613, 417, 36, true), pack(2400, 3150, 613, 417, 36, true));
});

test('pack: random cases, never any overlap', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let n = 0; n < 25; n++) {
    const w = 120 + Math.floor(rnd() * 900),
      h = 120 + Math.floor(rnd() * 900);
    check(pack(2400, 4050, w, h, 36, true), 2400, 4050, 36);
  }
});

test('layout: page margin respected, block centred', () => {
  const margin = mmToPx(6.35),
    gap = mmToPx(3); // 75 and 36 px
  const L = layout({pageW: 2550, pageH: 3300, w: 600, h: 600, margin, gap, rotate: false});
  assert.equal(L.H, 3300);
  assert.equal(L.items.length, 15);
  for (const p of L.items)
    assert.ok(p.x >= margin && p.y >= margin && p.x + p.w <= 2550 - margin && p.y + p.h <= 3300 - margin);
  check(
    L.items.map(p => ({...p, x: p.x - margin, y: p.y - margin})),
    2550 - 2 * margin,
    3300 - 2 * margin,
    gap
  );
  const left = Math.min(...L.items.map(p => p.x)),
    right = 2550 - Math.max(...L.items.map(p => p.x + p.w));
  assert.ok(Math.abs(left - right) <= 1, 'block centred');
});

test('layout : marge trop grande -> aucun design', () => {
  assert.deepEqual(
    layout({pageW: 2550, pageH: 3300, w: 600, h: 600, margin: 1300, gap: 36, rotate: true}).items,
    []
  );
});

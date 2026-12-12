import test from 'node:test';
import assert from 'node:assert/strict';
import {planSheet, fillPercent} from '../js/multipack.js';
import {pack} from '../js/packing.js';

const PW = 2550,
  PH = 3300,
  M = 75,
  G = 36;
const plan = (designs, o = {}) => planSheet({pageW: PW, pageH: PH, margin: M, gap: G, designs, ...o});

/** No overlap, `gap` between two designs, margin respected. */
function verify(pages) {
  for (const pg of pages) {
    const it = pg.items;
    for (const p of it)
      assert.ok(
        p.x >= M && p.y >= M && p.x + p.w <= PW - M && p.y + p.h <= PH - M,
        'dans la marge : ' + JSON.stringify(p)
      );
    for (let i = 0; i < it.length; i++)
      for (let j = i + 1; j < it.length; j++) {
        const a = it[i],
          b = it[j];
        assert.ok(
          a.x + a.w + G <= b.x || b.x + b.w + G <= a.x || a.y + a.h + G <= b.y || b.y + b.h + G <= a.y,
          'trop proches : ' + JSON.stringify([a, b])
        );
      }
  }
}
const count = pages => pages.reduce((t, p) => t + p.items.length, 0);

test('a single design: same capacity as the old fill (15 squares of 2 in)', () => {
  const r = plan([{id: 'a', w: 600, h: 600, qty: 15, rotate: false}]);
  assert.equal(r.pages.length, 1);
  assert.equal(r.pages[0].items.length, 15);
  verify(r.pages);
});

test('a single design: the 16th goes on page 2', () => {
  const r = plan([{id: 'a', w: 600, h: 600, qty: 16, rotate: false}]);
  assert.equal(r.pages.length, 2);
  assert.deepEqual(
    r.pages.map(p => p.items.length),
    [15, 1]
  );
  verify(r.pages);
});

test('a single design with rotation: as many as the best exact fill', () => {
  const cap = pack(PW - 2 * M, PH - 2 * M, 1000, 700, G, true).length;
  const r = plan([{id: 'a', w: 1000, h: 700, qty: cap, rotate: true}]);
  assert.equal(r.pages.length, 1);
  assert.equal(r.pages[0].items.length, cap);
  verify(r.pages);
});

test('several different designs: everything is placed, without overlap', () => {
  const r = plan([
    {id: 'a', w: 900, h: 600, qty: 4, rotate: true},
    {id: 'b', w: 450, h: 450, qty: 9, rotate: true},
    {id: 'c', w: 1200, h: 300, qty: 3, rotate: true},
    {id: 'd', w: 300, h: 600, qty: 6, rotate: true}
  ]);
  assert.equal(count(r.pages), 22);
  assert.deepEqual(r.unplaced, []);
  verify(r.pages);
  for (const id of 'abcd')
    assert.equal(r.pages.flatMap(p => p.items).filter(i => i.id === id).length, {a: 4, b: 9, c: 3, d: 6}[id]);
});

test('overflow: a page 2 opens automatically', () => {
  const r = plan([
    {id: 'a', w: 750, h: 750, qty: 20, rotate: true},
    {id: 'b', w: 500, h: 900, qty: 12, rotate: true}
  ]);
  assert.ok(r.pages.length >= 2, 'pages : ' + r.pages.length);
  assert.equal(count(r.pages), 32);
  verify(r.pages);
});

test('automatic rotation when it is the only way to fit', () => {
  const r = plan([
    {id: 'a', w: 3000, h: 400, qty: 2, rotate: true},
    {id: 'b', w: 500, h: 500, qty: 2, rotate: true}
  ]);
  const placedCopies = r.pages.flatMap(p => p.items).filter(i => i.id === 'a');
  assert.equal(placedCopies.length, 2);
  assert.ok(placedCopies.every(i => i.rot && i.w === 400 && i.h === 3000));
  verify(r.pages);
});

test('rotation disabled: a design too long is refused, not rotated', () => {
  const r = plan([
    {id: 'a', w: 3000, h: 400, qty: 2, rotate: false},
    {id: 'b', w: 500, h: 500, qty: 1, rotate: true}
  ]);
  assert.deepEqual(r.unplaced, [{id: 'a', count: 2, reason: 'too-large'}]);
  assert.equal(count(r.pages), 1);
});

test('a design bigger than the sheet is reported', () => {
  const r = plan([{id: 'x', w: 2600, h: 3400, qty: 1, rotate: true}]);
  assert.equal(r.unplaced[0].reason, 'too-large');
  assert.equal(r.pages.length, 0);
});

test('each copy has its number and its design', () => {
  const r = plan([
    {id: 'a', w: 600, h: 600, qty: 3, rotate: false},
    {id: 'b', w: 400, h: 400, qty: 2, rotate: false}
  ]);
  const all = r.pages.flatMap(p => p.items);
  assert.deepEqual(
    all
      .filter(i => i.id === 'a')
      .map(i => i.copy)
      .sort(),
    [0, 1, 2]
  );
  assert.deepEqual(
    all
      .filter(i => i.id === 'b')
      .map(i => i.copy)
      .sort(),
    [0, 1]
  );
});

test('quantity 0 or design without a size: ignored', () => {
  const r = plan([
    {id: 'a', w: 600, h: 600, qty: 0, rotate: true},
    {id: 'b', w: 500, h: 500, qty: 2, rotate: true}
  ]);
  assert.equal(count(r.pages), 2);
  assert.deepEqual(r.unplaced, []);
});

test('identical result at each computation (deterministic)', () => {
  const d = [
    {id: 'a', w: 813, h: 517, qty: 7, rotate: true},
    {id: 'b', w: 433, h: 701, qty: 5, rotate: true},
    {id: 'c', w: 250, h: 250, qty: 11, rotate: true}
  ];
  assert.deepEqual(plan(d), plan(d));
});

test('random cases: never any overlap, all copies counted', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let n = 0; n < 12; n++) {
    const ds = Array.from({length: 1 + Math.floor(rnd() * 5)}, (_, i) => ({
      id: 'd' + i,
      w: 150 + Math.floor(rnd() * 1000),
      h: 150 + Math.floor(rnd() * 1000),
      qty: 1 + Math.floor(rnd() * 8),
      rotate: rnd() > 0.3
    }));
    const r = plan(ds),
      want = ds.reduce((t, d) => t + d.qty, 0),
      lost = r.unplaced.reduce((t, u) => t + u.count, 0);
    assert.equal(count(r.pages) + lost, want);
    verify(r.pages);
  }
});

test('fill rate: area of the designs / area of the sheet', () => {
  const r = plan([{id: 'a', w: 600, h: 600, qty: 15, rotate: false}]);
  assert.equal(r.pages[0].fill, fillPercent(r.pages[0].items, PW, PH));
  assert.ok(Math.abs(r.pages[0].fill - ((15 * 600 * 600) / (PW * PH)) * 100) < 1e-9);
  assert.equal(fillPercent([], PW, PH), 0);
});

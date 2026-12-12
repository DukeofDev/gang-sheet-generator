import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  snapshot,
  restore,
  applyWidth,
  applyQuantity,
  applyRotation,
  selectProblemEntries,
  sourcesNeedingCutout,
  UndoStack,
  MIN_WIDTH,
  MAX_WIDTH
} from '../js/bulk.js';

const mk = () => [
  {id: 1, name: 'a', widthIn: 2, qty: 1, rotate: true, source: {id: 's1', backgroundState: () => 'opaque'}},
  {
    id: 2,
    name: 'b',
    widthIn: 3,
    qty: 4,
    rotate: false,
    source: {id: 's2', backgroundState: () => 'transparent'}
  },
  {id: 3, name: 'c', widthIn: 4, qty: 2, rotate: true, source: {id: 's1', backgroundState: () => 'opaque'}}
];

test('same width for the selection only, the others do not move', () => {
  const e = mk();
  const n = applyWidth(e, new Set([1, 2]), 3.5);
  assert.equal(n, 2);
  assert.deepEqual(
    e.map(x => x.widthIn),
    [3.5, 3.5, 4]
  );
});
test('the width is bounded (never 0, never huge) and rounded to the hundredth', () => {
  const e = mk();
  applyWidth(e, new Set([1]), 0);
  assert.equal(e[0].widthIn, MIN_WIDTH);
  applyWidth(e, new Set([1]), 999);
  assert.equal(e[0].widthIn, MAX_WIDTH);
  applyWidth(e, new Set([1]), 2.3456);
  assert.equal(e[0].widthIn, 2.35);
  applyWidth(e, new Set([1]), NaN);
  assert.equal(e[0].widthIn, 2.35, 'NaN ignored');
});
test('same quantity: integer >= 0, bounded', () => {
  const e = mk();
  applyQuantity(e, new Set([1, 3]), 12);
  assert.deepEqual(
    e.map(x => x.qty),
    [12, 4, 12]
  );
  applyQuantity(e, new Set([2]), -5);
  assert.equal(e[1].qty, 0);
  applyQuantity(e, new Set([2]), 7.8);
  assert.equal(e[1].qty, 8);
  applyQuantity(e, new Set([2]), 1e9);
  assert.equal(e[1].qty, 9999);
});
test('rotation: turn all on, or all off if already all on', () => {
  const e = mk();
  assert.equal(applyRotation(e, new Set([1, 2, 3])), true);
  assert.deepEqual(
    e.map(x => x.rotate),
    [true, true, true]
  );
  assert.equal(applyRotation(e, new Set([1, 2, 3])), false);
  assert.deepEqual(
    e.map(x => x.rotate),
    [false, false, false]
  );
});
test('global undo: restores the previous width, quantity and rotation', () => {
  const e = mk(),
    snap = snapshot(e);
  applyWidth(e, new Set([1, 2, 3]), 5);
  applyQuantity(e, new Set([1, 2, 3]), 20);
  applyRotation(e, new Set([1, 2, 3]));
  restore(e, snap);
  assert.deepEqual(
    e.map(x => [x.widthIn, x.qty, x.rotate]),
    [
      [2, 1, true],
      [3, 4, false],
      [4, 2, true]
    ]
  );
});
test('the snapshot is a copy: changing afterwards does not alter it', () => {
  const e = mk(),
    snap = snapshot(e);
  e[0].widthIn = 9;
  assert.equal(snap[0].widthIn, 2);
});
test('"select the problems": only those with a real issue, not the plain infos', () => {
  const e = mk(),
    pb = {1: [{severity: 'bad'}], 2: [{severity: 'info'}], 3: [{severity: 'warn'}]};
  assert.deepEqual([...selectProblemEntries(e, x => pb[x.id])].sort(), [1, 3]);
  assert.deepEqual([...selectProblemEntries(e, () => [])], []);
});
test('bulk cut-out: each solid-background image once, even if shared by 2 designs', () => {
  const e = mk();
  const l = sourcesNeedingCutout(e, new Set([1, 2, 3]));
  assert.deepEqual(
    l.map(s => s.id),
    ['s1']
  );
  assert.deepEqual(sourcesNeedingCutout(e, new Set([2])), []);
});
test('undo stack: last done, first undone; empty = nothing', async () => {
  const p = new UndoStack();
  const log = [];
  assert.equal(await p.undo(), null);
  p.push('A', () => log.push('a'));
  p.push('B', () => log.push('b'));
  assert.equal(p.last(), 'B');
  assert.equal(await p.undo(), 'B');
  assert.equal(await p.undo(), 'A');
  assert.deepEqual(log, ['b', 'a']);
  assert.equal(p.last(), null);
});
test('the stack keeps at most 20 actions', () => {
  const p = new UndoStack();
  for (let i = 0; i < 30; i++) p.push('x' + i, () => {});
  assert.equal(p.size, 20);
  assert.equal(p.last(), 'x29');
});

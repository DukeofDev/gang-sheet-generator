import {test} from 'node:test';
import assert from 'node:assert/strict';
import {estimateCost, parsePrice} from '../js/cost.js';

const designs = [
  {name: 'A', areaIn2: 4, copies: 2},
  {name: 'B', areaIn2: 1, copies: 4}
]; // A: 8 in² in total, B: 4 in²

test('parsePrice: comma or dot, spaces, $; invalid -> null', () => {
  assert.equal(parsePrice('12,50'), 12.5);
  assert.equal(parsePrice(' 8.25 $'), 8.25);
  assert.equal(parsePrice(''), null);
  assert.equal(parsePrice('abc'), null);
  assert.equal(parsePrice('-3'), null);
  assert.equal(parsePrice('0'), 0);
});
test('no price: no estimate', () => {
  assert.equal(estimateCost({sheetPrice: null, pages: 2, designs, sheetAreaIn2: 20}), null);
});
test('total cost = pages x sheet price', () => {
  const r = estimateCost({sheetPrice: 5, pages: 3, designs, sheetAreaIn2: 20});
  assert.equal(r.total, 15);
  assert.equal(r.perPage, 5);
});
test('waste: share of the printed area that serves no design', () => {
  const r = estimateCost({sheetPrice: 5, pages: 1, designs, sheetAreaIn2: 20});
  assert.equal(r.usedPct, 60);
  assert.equal(r.wastePct, 40);
});
test('cost per design: the total is shared in proportion to the area, waste included', () => {
  // 12 in² used out of 20 -> A weighs 8/20 of the cost
  const r = estimateCost({sheetPrice: 10, pages: 1, designs, sheetAreaIn2: 20});
  assert.equal(r.designs[0].total, 4);
  assert.equal(r.designs[0].perCopy, 2);
  assert.equal(r.designs[1].total, 2);
  assert.equal(r.designs[1].perCopy, 0.5);
  assert.ok(Math.abs(r.designs.reduce((t, d) => t + d.total, 0) + r.waste - r.total) < 1e-9);
});
test('average cost per copy', () => {
  const r = estimateCost({sheetPrice: 10, pages: 1, designs, sheetAreaIn2: 20});
  assert.equal(r.averagePerCopy, 10 / 6);
});
test('empty cases: no division by zero', () => {
  const r = estimateCost({sheetPrice: 5, pages: 0, designs: [], sheetAreaIn2: 20});
  assert.equal(r.total, 0);
  assert.equal(r.averagePerCopy, 0);
  assert.ok(Number.isFinite(r.wastePct));
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  heightIn,
  changeWidth,
  changeHeight,
  inchesForDpi,
  restoreOriginalProportions,
  isStretched,
  HEIGHT_SCALE_MIN,
  HEIGHT_SCALE_MAX
} from '../js/size.js';

const e = (w, heightScale, ratio = 2) => ({widthIn: w, heightScale, source: {ratio}});

test('height = width / image ratio, x stretch (1 by default)', () => {
  assert.equal(heightIn(e(4, undefined)), 2);
  assert.equal(heightIn(e(4, 1)), 2);
  assert.equal(heightIn(e(4, 1.5)), 3);
});
test('linked: changing the width changes the height in the same proportions', () => {
  const x = e(4, 1);
  changeWidth(x, 6, true);
  assert.equal(x.widthIn, 6);
  assert.equal(heightIn(x), 3);
  assert.equal(x.heightScale, 1);
});
test('linked: changing the height changes the width', () => {
  const x = e(4, 1);
  changeHeight(x, 1, true);
  assert.equal(heightIn(x), 1);
  assert.equal(x.widthIn, 2);
});
test('linked keeps the stretch already chosen', () => {
  const x = e(4, 1.5);
  changeWidth(x, 8, true);
  assert.equal(x.heightScale, 1.5);
  assert.equal(heightIn(x), 6);
});
test('unlinked: changing the width does not touch the height (the image stretches)', () => {
  const x = e(4, 1);
  changeWidth(x, 6, false);
  assert.equal(x.widthIn, 6);
  assert.equal(heightIn(x), 2);
  assert.ok(Math.abs(x.heightScale - 2 / 3) < 1e-9);
});
test('unlinked: changing the height does not touch the width', () => {
  const x = e(4, 1);
  changeHeight(x, 4, false);
  assert.equal(x.widthIn, 4);
  assert.equal(heightIn(x), 4);
  assert.equal(x.heightScale, 2);
});
test('invalid values ignored (NaN, 0, negative)', () => {
  const x = e(4, 1);
  for (const v of [NaN, 0, -3, Infinity]) {
    assert.equal(changeWidth(x, v, true), false);
    assert.equal(changeHeight(x, v, false), false);
  }
  assert.deepEqual([x.widthIn, x.heightScale], [4, 1]);
});
test('limits: width 0.25 to 40 in, height at least 0.25 in', () => {
  const x = e(4, 1);
  changeWidth(x, 100, true);
  assert.equal(x.widthIn, 40);
  changeWidth(x, 0.01, true);
  assert.equal(x.widthIn, 0.25);
  const y = e(4, 1);
  changeHeight(y, 0.01, true);
  assert.ok(heightIn(y) >= 0.25 - 1e-9);
});
test('stretch limited (never more than x5 nor less than x0.2) when unlinking', () => {
  const x = e(4, 1);
  changeHeight(x, 100, false);
  assert.equal(x.heightScale, HEIGHT_SCALE_MAX);
  assert.equal(x.widthIn, 4);
  const y = e(4, 1);
  changeHeight(y, 0.25, false);
  assert.ok(y.heightScale >= HEIGHT_SCALE_MIN);
});
test('"original proportions" resets the stretch to 1 while keeping the width', () => {
  const x = e(4, 1.5);
  assert.equal(isStretched(x), true);
  restoreOriginalProportions(x);
  assert.equal(x.heightScale, 1);
  assert.equal(x.widthIn, 4);
  assert.equal(isStretched(x), false);
  assert.equal(isStretched(e(4, undefined)), false);
  assert.equal(isStretched(e(4, 1.0000001)), false);
});
test('DPI: the worse of the two directions counts (equivalent width)', () => {
  // 2:1 image; 4 in wide but 1 in high = the height is stretched (2 in of original height / 1 in)... equivalent to 4 in
  // wide in height
  assert.equal(inchesForDpi(e(4, 1)), 4);
  // height 1 in <-> equivalent width 2 in: the width (4) is the most stretched
  assert.equal(inchesForDpi(e(4, 0.5)), 4);
  assert.equal(inchesForDpi(e(2, 2)), 4); // height 2 in <-> equivalent to 4 in wide: the height is the most stretched
});

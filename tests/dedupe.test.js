import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fnv1a, grayOf, dhash, hamming, groupDuplicates} from '../js/dedupe.js';

// Test image: disc + bar, drawn at any size.
function scene(w, h, {noise = 0, mirror = false, inverted = false} = {}) {
  const px = new Uint8Array(w * h * 4);
  let s = 12345;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (mirror ? w - 1 - x : x) / w,
        v = y / h,
        i = (y * w + x) * 4;
      const disk = (u - 0.35) ** 2 + (v - 0.4) ** 2 < 0.06,
        bar = u > 0.6 && u < 0.75 && v > 0.2;
      let g = 120 + 60 * u;
      if (bar) g = 220;
      if (disk) g = 30;
      if (inverted) g = 255 - g;
      g = Math.max(0, Math.min(255, g + (rnd() - 0.5) * noise));
      px[i] = px[i + 1] = px[i + 2] = g;
      px[i + 3] = 255;
    }
  return px;
}
const h = (w, hh, o) => dhash(grayOf(scene(w, hh, o), w, hh), w, hh);

test('fnv1a: same bytes, same fingerprint; one byte changes, the fingerprint changes', () => {
  const a = new Uint8Array([1, 2, 3, 4]),
    b = new Uint8Array([1, 2, 3, 4]),
    c = new Uint8Array([1, 2, 3, 5]);
  assert.equal(fnv1a(a), fnv1a(b));
  assert.notEqual(fnv1a(a), fnv1a(c));
  assert.match(fnv1a(a), /^[0-9a-f]{16}$/);
});
test('grayOf: a transparent pixel becomes mid grey, an opaque pixel keeps its luminance', () => {
  const g = grayOf(new Uint8Array([255, 255, 255, 0, 0, 0, 0, 255]), 2, 1);
  assert.equal(g[0], 128);
  assert.equal(g[1], 0);
});
test('the same image at two sizes gives almost the same fingerprint', () => {
  assert.ok(hamming(h(400, 400), h(97, 97)) <= 4);
});
test('a little JPG noise changes almost nothing', () => {
  assert.ok(hamming(h(300, 300), h(300, 300, {noise: 24})) <= 6);
});
test('a different image (mirror, negative) is far away', () => {
  assert.ok(hamming(h(300, 300), h(300, 300, {mirror: true})) > 10);
  assert.ok(hamming(h(300, 300), h(300, 300, {inverted: true})) > 10);
});
test('groups: exact duplicates on one side, near-duplicates on the other, each with its ids', () => {
  const A = h(300, 300),
    A2 = h(120, 120),
    B = h(300, 300, {mirror: true});
  const out = groupDuplicates([
    {id: 1, exact: 'aa', dh: A},
    {id: 2, exact: 'aa', dh: A},
    {id: 3, exact: 'bb', dh: A2},
    {id: 4, exact: 'cc', dh: B}
  ]);
  assert.deepEqual(out.exactGroups, [[1, 2]]);
  assert.deepEqual(out.near, [[1, 3]]); // 2 is already an exact duplicate of 1: not repeated
  assert.ok(!JSON.stringify(out).includes('4'));
});
test('groups: without a fingerprint, no comparison (SVG, error) and no crash', () => {
  const out = groupDuplicates([
    {id: 1, exact: 'aa', dh: null},
    {id: 2, exact: 'bb', dh: null}
  ]);
  assert.deepEqual(out, {exactGroups: [], near: []});
});

test('a reduced design, whose anti-aliased edge is different, stays a near-duplicate', () => {
  const large = scene(600, 300),
    renderSmallSprite = scene(246, 126);
  // blurred edge: 2 semi-transparent outline pixels on the small version only
  for (let x = 0; x < 246; x++)
    for (const y of [0, 1, 124, 125]) renderSmallSprite[(y * 246 + x) * 4 + 3] = 90;
  for (let y = 0; y < 126; y++)
    for (const x of [0, 1, 244, 245]) renderSmallSprite[(y * 246 + x) * 4 + 3] = 90;
  const a = dhash(grayOf(large, 600, 300), 600, 300),
    b = dhash(grayOf(renderSmallSprite, 246, 126), 246, 126);
  assert.ok(hamming(a, b) <= 6, 'distance ' + hamming(a, b));
});

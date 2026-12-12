import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPSD, rle, toPlanes} from '../js/psd.js';

function sprite(w, h, rgba) {
  return toPlanes(new Uint8ClampedArray(Array.from({length: w * h}, () => rgba).flat()), w, h);
}

test('rle: PackBits decoding identical to the source', () => {
  const plane = new Uint8Array([5, 5, 5, 5, 1, 2, 3, 9, 9, 9, 9, 9, 0, 0]);
  const {counts, data} = rle(plane, 7, 2);
  const out = [];
  let o = 0;
  for (let row = 0; row < 2; row++) {
    const n = counts[row * 2] * 256 + counts[row * 2 + 1],
      end = o + n;
    while (o < end) {
      const c = (data[o++] << 24) >> 24;
      if (c >= 0) {
        for (let k = 0; k <= c; k++) out.push(data[o++]);
      } else if (c !== -128) {
        const v = data[o++];
        for (let k = 0; k < 1 - c; k++) out.push(v);
      }
    }
  }
  assert.deepEqual(out, [...plane]);
});

test('PSD: header, size, 300 DPI, one layer per copy', async () => {
  const s = sprite(10, 6, [200, 30, 60, 255]);
  const blob = buildPSD(100, 80, [
    {x: 5, y: 5, sprite: s},
    {x: 30, y: 20, sprite: s},
    {x: 60, y: 40, sprite: s}
  ]);
  assert.equal(blob.type, 'image/vnd.adobe.photoshop');
  const b = Buffer.from(await blob.arrayBuffer());
  assert.equal(b.toString('latin1', 0, 4), '8BPS');
  assert.equal(b.readUInt16BE(4), 1); // version
  assert.equal(b.readUInt16BE(12), 4); // canaux
  assert.equal(b.readUInt32BE(14), 80); // hauteur
  assert.equal(b.readUInt32BE(18), 100); // largeur
  assert.equal(b.readUInt16BE(22), 8); // profondeur
  assert.equal(b.readUInt16BE(24), 3); // RVB
  assert.equal(b.toString('latin1', 34, 38), '8BIM');
  assert.equal(b.readUInt16BE(38), 1005); // resolution
  assert.equal(b.readUInt32BE(46), 300 * 65536); // 300 DPI horizontal
  assert.equal(b.readUInt32BE(54), 300 * 65536); // 300 DPI vertical
  assert.equal(b.readInt16BE(70), -3); // 3 layers (negative: alpha of the composite)
});

test('PSD: custom layer names are written', async () => {
  const s = sprite(4, 4, [0, 0, 0, 255]);
  const b = Buffer.from(await buildPSD(20, 20, [{x: 0, y: 0, sprite: s, name: 'mon-design'}]).arrayBuffer());
  assert.ok(b.includes(Buffer.from('mon-design')));
});

/** PackBits-decodes b[o..end) into `plane`; returns the new offset. */
function unpackBits(b, o, end, plane) {
  while (o < end) {
    const c = b.readInt8(o++);
    if (c >= 0) {
      for (let i = 0; i <= c; i++) plane.push(b[o++]);
    } else if (c !== -128) {
      const v = b[o++];
      for (let i = 0; i < 1 - c; i++) plane.push(v);
    }
  }
  return o;
}

/** Reads back the composite image (RLE) of a PSD produced by buildPSD. */
function readComposite(b, W, H) {
  let o = 26;
  o += 4 + b.readUInt32BE(o); // colour data
  o += 4 + b.readUInt32BE(o); // image resources
  o += 4 + b.readUInt32BE(o); // layers and masks
  assert.equal(b.readUInt16BE(o), 1);
  o += 2;
  const counts = [];
  for (let k = 0; k < 4 * H; k++) {
    counts.push(b.readUInt16BE(o));
    o += 2;
  }
  const ch = [];
  for (let k = 0; k < 4; k++) {
    const plane = [];
    for (let y = 0; y < H; y++) o = unpackBits(b, o, o + counts[k * H + y], plane);
    ch.push(plane);
  }
  assert.equal(o, b.length, 'the whole file is consumed');
  return ch;
}

test('PSD: the composite image is the design on white, with its alpha', async () => {
  const W = 9,
    H = 5,
    s1 = sprite(3, 2, [200, 40, 20, 255]),
    s2 = sprite(2, 2, [0, 100, 200, 128]);
  const b = Buffer.from(
    await buildPSD(W, H, [
      {x: 1, y: 1, sprite: s1},
      {x: 6, y: 2, sprite: s2}
    ]).arrayBuffer()
  );
  const [R, G, B, A] = readComposite(b, W, H);
  const at = (x, y) => y * W + x;
  assert.deepEqual([R[at(1, 1)], G[at(1, 1)], B[at(1, 1)], A[at(1, 1)]], [200, 40, 20, 255]);
  assert.deepEqual([R[at(0, 0)], G[at(0, 0)], B[at(0, 0)], A[at(0, 0)]], [255, 255, 255, 0]);
  assert.equal(A[at(6, 2)], 128);
  assert.equal(R[at(6, 2)], Math.round((0 * 128) / 255 + 255 - 128));
  assert.equal(B[at(7, 3)], Math.round((200 * 128) / 255 + 255 - 128));
});

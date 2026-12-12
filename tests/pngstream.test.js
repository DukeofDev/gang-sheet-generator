import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {encodePngRows} from '../js/pngstream.js';
import {crc32} from '../js/png.js';

function chunks(buf) {
  const out = [];
  let o = 8;
  while (o < buf.length) {
    const len = buf.readUInt32BE(o);
    out.push({
      type: buf.toString('latin1', o + 4, o + 8),
      data: buf.subarray(o + 8, o + 8 + len),
      crc: buf.readUInt32BE(o + 8 + len),
      body: buf.subarray(o + 4, o + 8 + len)
    });
    o += 12 + len;
  }
  return out;
}
const pixel = (x, y) => [(x * 13) & 255, (y * 7) & 255, (x + y) & 255, (x * y) % 3 === 0 ? 0 : 255];

test('PNG en flux : signature, IHDR, pHYs 300 DPI, IDAT, IEND, CRC valides', async () => {
  const W = 37,
    H = 21;
  const blob = await encodePngRows(
    W,
    H,
    y => {
      const r = new Uint8ClampedArray(W * 4);
      for (let x = 0; x < W; x++) r.set(pixel(x, y), x * 4);
      return r;
    },
    300
  );
  assert.equal(blob.type, 'image/png');
  const buf = Buffer.from(await blob.arrayBuffer());
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const cs = chunks(buf),
    types = cs.map(c => c.type);
  assert.equal(types[0], 'IHDR');
  assert.equal(types[1], 'pHYs');
  assert.equal(types.at(-1), 'IEND');
  assert.ok(types.slice(2, -1).every(t => t === 'IDAT'));
  for (const c of cs) assert.equal(crc32(c.body), c.crc, 'CRC ' + c.type);
  assert.equal(cs[0].data.readUInt32BE(0), W);
  assert.equal(cs[0].data.readUInt32BE(4), H);
  assert.deepEqual([...cs[0].data.subarray(8)], [8, 6, 0, 0, 0]);
  assert.equal(cs[1].data.readUInt32BE(0), 11811);
  assert.equal(cs[1].data.readUInt32BE(4), 11811);
});

test('PNG en flux : les pixels décodés sont exactement ceux fournis', async () => {
  const W = 40,
    H = 25;
  const blob = await encodePngRows(
    W,
    H,
    y => {
      const r = new Uint8ClampedArray(W * 4);
      for (let x = 0; x < W; x++) r.set(pixel(x, y), x * 4);
      return r;
    },
    300
  );
  const buf = Buffer.from(await blob.arrayBuffer());
  const raw = zlib.inflateSync(
    Buffer.concat(
      chunks(buf)
        .filter(c => c.type === 'IDAT')
        .map(c => c.data)
    )
  );
  assert.equal(raw.length, H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    assert.equal(raw[y * (1 + W * 4)], 0, 'filtre 0');
    for (let x = 0; x < W; x++)
      assert.deepEqual(
        [...raw.subarray(y * (1 + W * 4) + 1 + x * 4, y * (1 + W * 4) + 5 + x * 4)],
        pixel(x, y)
      );
  }
});

test('PNG en flux : une grande feuille presque vide reste petite et rapide', async () => {
  const W = 2550,
    H = 3300,
    row = new Uint8ClampedArray(W * 4);
  const t = Date.now();
  const blob = await encodePngRows(W, H, () => row, 300);
  assert.ok(blob.size < 60000, 'taille : ' + blob.size);
  assert.ok(Date.now() - t < 20000);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {crc32, withDpi} from '../js/png.js';

const u32 = n => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
};
function chunk(type, data) {
  const t = Buffer.from(type, 'latin1'),
    body = Buffer.concat([t, data]);
  return Buffer.concat([u32(data.length), body, u32(crc32(body))]);
}
function tinyPng() {
  const ihdr = Buffer.concat([u32(1), u32(1), Buffer.from([8, 6, 0, 0, 0])]);
  const idat = zlib.deflateSync(Buffer.from([0, 255, 0, 0, 255]));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0))
  ]);
}
function chunks(buf) {
  const out = [];
  let o = 8;
  while (o < buf.length) {
    const len = buf.readUInt32BE(o),
      type = buf.toString('latin1', o + 4, o + 8);
    out.push({
      type,
      data: buf.subarray(o + 8, o + 8 + len),
      crc: buf.readUInt32BE(o + 8 + len),
      body: buf.subarray(o + 4, o + 8 + len)
    });
    o += 12 + len;
  }
  return out;
}

test('crc32 : valeur de référence', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('withDpi : insère pHYs (300 DPI = 11811 px/m) juste après IHDR, CRC valide', async () => {
  const blob = withDpi(new Uint8Array(tinyPng()), 300);
  const out = Buffer.from(await blob.arrayBuffer());
  const cs = chunks(out);
  assert.deepEqual(
    cs.map(c => c.type),
    ['IHDR', 'pHYs', 'IDAT', 'IEND']
  );
  const p = cs[1];
  assert.equal(p.data.readUInt32BE(0), 11811);
  assert.equal(p.data.readUInt32BE(4), 11811);
  assert.equal(p.data[8], 1);
  for (const c of cs) assert.equal(crc32(c.body), c.crc, 'CRC de ' + c.type);
  assert.equal(blob.type, 'image/png');
});

test("withDpi : l'image décodée ne change pas", async () => {
  const src = tinyPng(),
    out = Buffer.from(await withDpi(new Uint8Array(src), 300).arrayBuffer());
  const a = zlib.inflateSync(chunks(src)[1].data),
    b = zlib.inflateSync(chunks(out)[2].data);
  assert.deepEqual([...a], [...b]);
});

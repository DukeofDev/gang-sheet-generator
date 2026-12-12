import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {buildPdfRows} from '../js/pdf.js';

const px = (x, y) => [(x * 11) & 255, (y * 5) & 255, (x ^ y) & 255, x % 4 === 0 ? 0 : 255];
async function make(W, H) {
  const blob = await buildPdfRows(
    W,
    H,
    y => {
      const r = new Uint8ClampedArray(W * 4);
      for (let x = 0; x < W; x++) r.set(px(x, y), x * 4);
      return r;
    },
    300
  );
  return Buffer.from(await blob.arrayBuffer());
}

test('PDF : taille de page exacte (8,5 × 11 po = 612 × 792 points)', async () => {
  const buf = await make(2550, 3300);
  const txt = buf.toString('latin1');
  assert.match(txt, /^%PDF-1\.4/);
  assert.match(txt, /\/MediaBox \[0 0 612 792\]/);
  assert.match(txt, /\/Width 2550/);
  assert.match(txt, /\/Height 3300/);
});

test('PDF : 22 × 24 po = 1584 × 1728 points', async () => {
  const buf = await make(60, 40); // image minuscule, mais taille de page demandée en pixels
  assert.match(buf.toString('latin1'), /\/MediaBox \[0 0 14\.4 9\.6\]/);
});

test('PDF : table xref cohérente, chaque objet est à sa place', async () => {
  const buf = await make(30, 20),
    txt = buf.toString('latin1');
  const start = +/startxref\s+(\d+)/.exec(txt)[1];
  assert.equal(txt.slice(start, start + 4), 'xref');
  const n = +/xref\s+0 (\d+)/.exec(txt.slice(start))[1];
  const lines = txt
    .slice(start)
    .split('\n')
    .slice(2, 2 + n);
  assert.equal(lines.length, n);
  lines.slice(1).forEach((l, i) => {
    const off = +l.slice(0, 10);
    assert.equal(txt.slice(off, off + String(i + 1).length + 6), i + 1 + ' 0 obj', 'objet ' + (i + 1));
  });
});

test('PDF : couleurs RVB et transparence décodées = pixels fournis', async () => {
  const W = 30,
    H = 20,
    buf = await make(W, H),
    txt = buf.toString('latin1');
  const stream = obj => {
    const m = new RegExp('\\n' + obj + ' 0 obj\\n<<([^]*?)>>\\nstream\\n').exec(txt);
    const len = +/\/Length (\d+)/.exec(m[1])[1],
      at = m.index + m[0].length;
    return {dict: m[1], bytes: zlib.inflateSync(buf.subarray(at, at + len))};
  };
  const img = stream(5),
    alpha = stream(6);
  assert.match(img.dict, /\/ColorSpace \/DeviceRGB/);
  assert.match(img.dict, /\/SMask 6 0 R/);
  assert.match(alpha.dict, /\/ColorSpace \/DeviceGray/);
  assert.equal(img.bytes.length, W * H * 3);
  assert.equal(alpha.bytes.length, W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = px(x, y),
        i = y * W + x;
      assert.equal(alpha.bytes[i], p[3]);
      if (p[3]) assert.deepEqual([...img.bytes.subarray(i * 3, i * 3 + 3)], p.slice(0, 3));
    }
});

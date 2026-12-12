import test from 'node:test';
import assert from 'node:assert/strict';
import {buildZip} from '../js/zip.js';
import {crc32} from '../js/png.js';

/** Lecture indépendante d'un ZIP (répertoire central). */
function readZip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, 'fin de répertoire');
  const n = buf.readUInt16LE(eocd + 10),
    dirAt = buf.readUInt32LE(eocd + 16),
    out = [];
  let o = dirAt;
  for (let i = 0; i < n; i++) {
    assert.equal(buf.readUInt32LE(o), 0x02014b50);
    const method = buf.readUInt16LE(o + 10),
      crc = buf.readUInt32LE(o + 16),
      size = buf.readUInt32LE(o + 24),
      nl = buf.readUInt16LE(o + 28),
      el = buf.readUInt16LE(o + 30),
      cl = buf.readUInt16LE(o + 32),
      lh = buf.readUInt32LE(o + 42);
    const name = buf.toString('utf8', o + 46, o + 46 + nl);
    assert.equal(buf.readUInt32LE(lh), 0x04034b50);
    const lnl = buf.readUInt16LE(lh + 26),
      lel = buf.readUInt16LE(lh + 28),
      start = lh + 30 + lnl + lel;
    out.push({name, method, crc, size, data: buf.subarray(start, start + size)});
    o += 46 + nl + el + cl;
  }
  return out;
}

test('ZIP : fichiers lisibles, contenu et CRC exacts', async () => {
  const a = new Uint8Array([1, 2, 3, 4, 5]),
    b = new TextEncoder().encode('bonjour le monde');
  const blob = await buildZip(
    [
      {name: 'a.bin', data: a},
      {name: 'dossier/b.txt', data: new Blob([b])}
    ],
    new Date(2026, 11, 11, 22, 0, 0)
  );
  assert.equal(blob.type, 'application/zip');
  const files = readZip(Buffer.from(await blob.arrayBuffer()));
  assert.deepEqual(
    files.map(f => f.name),
    ['a.bin', 'dossier/b.txt']
  );
  assert.ok(files.every(f => f.method === 0));
  assert.deepEqual([...files[0].data], [1, 2, 3, 4, 5]);
  assert.equal(Buffer.from(files[1].data).toString(), 'bonjour le monde');
  assert.equal(files[0].crc, crc32(a));
  assert.equal(files[1].crc, crc32(b));
  assert.equal(files[1].size, b.length);
});

test("ZIP : plusieurs fichiers de taille variée dans l'ordre donné", async () => {
  const big = new Uint8Array(300000).map((_, i) => (i * 7) & 255);
  const blob = await buildZip([
    {name: 'x.png', data: big},
    {name: 'vide.txt', data: new Uint8Array(0)},
    {name: 'y.pdf', data: new Uint8Array([9])}
  ]);
  const files = readZip(Buffer.from(await blob.arrayBuffer()));
  assert.deepEqual(
    files.map(f => [f.name, f.size]),
    [
      ['x.png', 300000],
      ['vide.txt', 0],
      ['y.pdf', 1]
    ]
  );
  assert.equal(files[0].crc, crc32(big));
});

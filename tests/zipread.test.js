import {test} from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {readZip, isZipImage} from '../js/zipread.js';
import {buildZip} from '../js/zip.js';
import {crc32} from '../js/png.js';

const enc = new TextEncoder();
const inflateNode = async b => new Uint8Array(zlib.inflateRawSync(b));

/** ZIP minimal avec compression deflate (méthode 8), fabriqué à la main pour le test. */
function zipDeflate(files) {
  const parts = [],
    centralDirectory = [];
  let off = 0;
  for (const f of files) {
    const raw = f.data,
      labels = zlib.deflateRawSync(raw),
      name = enc.encode(f.name),
      crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(labels.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, labels);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(labels.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(off, 42);
    centralDirectory.push(ch, name);
    off += 30 + name.length + labels.length;
  }
  const size = centralDirectory.reduce((t, p) => t + p.length, 0),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, ...centralDirectory, end]));
}

test('lit un ZIP sans compression produit par notre propre export', async () => {
  const blob = await buildZip([
    {name: 'a.png', data: new Uint8Array([1, 2, 3])},
    {name: 'dossier/b.txt', data: enc.encode('bonjour')}
  ]);
  const out = await readZip(new Uint8Array(await blob.arrayBuffer()), inflateNode);
  assert.deepEqual(
    out.map(f => f.name),
    ['a.png', 'dossier/b.txt']
  );
  assert.deepEqual([...out[0].data], [1, 2, 3]);
  assert.equal(new TextDecoder().decode(out[1].data), 'bonjour');
});

test('lit un ZIP compressé (deflate), le cas des ZIP faits par Windows, macOS ou Android', async () => {
  const text = enc.encode('abcabcabc'.repeat(500));
  const out = await readZip(zipDeflate([{name: 'x.png', data: text}]), inflateNode);
  assert.equal(out.length, 1);
  assert.deepEqual([...out[0].data], [...text]);
});

test("ignore les dossiers et refuse un fichier qui n'est pas un ZIP", async () => {
  const blob = await buildZip([
    {name: 'dossier/', data: new Uint8Array(0)},
    {name: 'dossier/a.png', data: new Uint8Array([9])}
  ]);
  const out = await readZip(new Uint8Array(await blob.arrayBuffer()), inflateNode);
  assert.deepEqual(
    out.map(f => f.name),
    ['dossier/a.png']
  );
  await assert.rejects(readZip(new Uint8Array([1, 2, 3, 4, 5]), inflateNode), /ZIP/);
});

test('détecte un CRC corrompu au lieu de livrer une image abîmée', async () => {
  const blob = await buildZip([{name: 'a.png', data: new Uint8Array([1, 2, 3, 4])}]);
  const b = new Uint8Array(await blob.arrayBuffer());
  b[b.length - 22 - 46 - 5 - 1] ^= 0xff; // un octet de données
  await assert.rejects(readZip(b, inflateNode), /corrompu|CRC/);
});

test('estImageZip garde les images, ignore __MACOSX, fichiers cachés et autres formats', () => {
  assert.equal(isZipImage('mes designs/chat.PNG'), true);
  assert.equal(isZipImage('a.jpeg'), true);
  assert.equal(isZipImage('a.webp'), true);
  assert.equal(isZipImage('logo.svg'), true);
  assert.equal(isZipImage('__MACOSX/._chat.png'), false);
  assert.equal(isZipImage('dossier/.cache.png'), false);
  assert.equal(isZipImage('Thumbs.db'), false);
  assert.equal(isZipImage('notes.txt'), false);
});

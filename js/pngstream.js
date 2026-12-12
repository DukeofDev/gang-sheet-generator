// Encodeur PNG RGBA en flux : une ligne à la fois, pas de canvas, 300 DPI écrits dans le fichier.
import {crc32} from './png.js';
import {deflater} from './deflate.js';

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length),
    dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/**
 * @param getRow y -> Uint8Array/Uint8ClampedArray RGBA de `width` pixels
 * @returns {Promise<Blob>} image/png
 */
export async function encodePngRows(width, height, getRow, dpi = 300, yieldNow = async () => false) {
  const BATCH = 32,
    stride = 1 + width * 4,
    z = deflater();
  let buf = new Uint8Array(Math.min(BATCH, height) * stride),
    n = 0;
  for (let y = 0; y < height; y++) {
    buf[n * stride] = 0; // filtre « aucun »
    buf.set(getRow(y), n * stride + 1);
    if (++n === BATCH || y === height - 1) {
      await z.write(buf.subarray(0, n * stride));
      await yieldNow();
      n = 0;
      buf = new Uint8Array(Math.min(BATCH, height - y - 1) * stride);
    }
  }
  const parts = await z.finish();
  const ihdr = new Uint8Array(13),
    dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const ppm = Math.round(dpi / 0.0254),
    phys = new Uint8Array(9),
    pv = new DataView(phys.buffer);
  pv.setUint32(0, ppm);
  pv.setUint32(4, ppm);
  phys[8] = 1;
  return new Blob(
    [
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('pHYs', phys),
      ...parts.map(p => chunk('IDAT', p)),
      chunk('IEND', new Uint8Array(0))
    ],
    {type: 'image/png'}
  );
}

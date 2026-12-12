// ZIP sans compression (les PNG, PSD et PDF sont déjà compressés). Lisible par tous les systèmes.
import {crc32} from './png.js';

const enc = new TextEncoder();

function dosDateTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  };
}

/**
 * @param files [{name, data: Uint8Array | Blob}]
 * @returns {Promise<Blob>} application/zip
 */
export async function buildZip(files, date = new Date()) {
  const {time, date: day} = dosDateTime(date),
    parts = [],
    centralDirectory = [];
  let offset = 0;
  for (const f of files) {
    const bytes = f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data;
    if (bytes.length > 0xffffffff || offset > 0xffffffff)
      throw new Error('Pack trop volumineux pour un ZIP simple (4 Go).');
    const name = enc.encode(f.name),
      crc = crc32(bytes);
    const lh = new Uint8Array(30),
      l = new DataView(lh.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x0800, true);
    l.setUint16(8, 0, true);
    l.setUint16(10, time, true);
    l.setUint16(12, day, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, bytes.length, true);
    l.setUint32(22, bytes.length, true);
    l.setUint16(26, name.length, true);
    parts.push(lh, name, f.data instanceof Blob ? f.data : bytes);
    const ch = new Uint8Array(46),
      c = new DataView(ch.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, time, true);
    c.setUint16(14, day, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, bytes.length, true);
    c.setUint32(24, bytes.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    centralDirectory.push(ch, name);
    offset += 30 + name.length + bytes.length;
  }
  const dirSize = centralDirectory.reduce((t, p) => t + p.length, 0),
    end = new Uint8Array(22),
    e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, dirSize, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...centralDirectory, end], {type: 'application/zip'});
}

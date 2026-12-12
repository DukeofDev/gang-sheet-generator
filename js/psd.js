// PSD writer (8-bit RGB, transparency, one layer per design) and PackBits RLE.
import {DPI} from './units.js';

class Bytes {
  constructor() {
    this.a = [];
  }
  u8(v) {
    this.a.push(v & 255);
    return this;
  }
  u16(v) {
    return this.u8(v >> 8).u8(v);
  }
  u32(v) {
    return this.u16(v >>> 16).u16(v & 65535);
  }
  str(s) {
    for (const ch of s) this.u8(ch.charCodeAt(0));
    return this;
  }
  done() {
    return new Uint8Array(this.a);
  }
}

function packRow(src, start, n, out, o) {
  let i = 0;
  while (i < n) {
    let run = 1;
    while (i + run < n && run < 128 && src[start + i + run] === src[start + i]) run++;
    if (run > 2) {
      out[o++] = 257 - run;
      out[o++] = src[start + i];
      i += run;
      continue;
    }
    let j = i;
    while (
      j < n &&
      j - i < 128 &&
      !(j + 2 < n && src[start + j] === src[start + j + 1] && src[start + j] === src[start + j + 2])
    )
      j++;
    out[o++] = j - i - 1;
    while (i < j) out[o++] = src[start + i++];
  }
  return o;
}

/** PackBits RLE of a w x h plane: byte count per row (2 bytes per row) + data. */
export function rle(plane, w, h) {
  const counts = new Uint8Array(h * 2),
    data = new Uint8Array(h * (w + Math.ceil(w / 128) + 1));
  let o = 0;
  for (let y = 0; y < h; y++) {
    const before = o;
    o = packRow(plane, y * w, w, data, o);
    counts[y * 2] = (o - before) >> 8;
    counts[y * 2 + 1] = (o - before) & 255;
  }
  return {counts, data: data.slice(0, o)};
}

/** Interleaved RGBA -> 4 planes {w, h, p:[R,G,B,A]}. */
export function toPlanes(rgba, w, h) {
  const n = w * h,
    p = [0, 1, 2, 3].map(() => new Uint8Array(n));
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) p[k][i] = rgba[i * 4 + k];
  return {w, h, p};
}

/** RLE-encoded channels of a sprite (alpha first, then R, G, B) and the byte length of each. */
function encodeSprite(sprite) {
  const channelParts = [3, 0, 1, 2].map(k => {
    const e = rle(sprite.p[k], sprite.w, sprite.h);
    return [new Uint8Array([0, 1]), e.counts, e.data];
  });
  return {
    channelParts,
    lengths: channelParts.map(parts => parts.reduce((total, part) => total + part.length, 0))
  };
}

/** Layer record of one design: bounds, channel table, blend mode and the padded Pascal-style layer name. */
function layerRecord(item, index, encoded) {
  const sprite = item.sprite,
    b = new Bytes();
  b.u32(item.y)
    .u32(item.x)
    .u32(item.y + sprite.h)
    .u32(item.x + sprite.w)
    .u16(4);
  [65535, 0, 1, 2].forEach((id, k) => b.u16(id).u32(encoded.lengths[k]));
  b.str('8BIMnorm').u8(255).u8(0).u8(0).u8(0);
  const name = (item.name || 'Design ' + String(index + 1).padStart(3, '0')).slice(0, 60),
    nameLen = Math.ceil((name.length + 1) / 4) * 4;
  b.u32(8 + nameLen)
    .u32(0)
    .u32(0)
    .u8(name.length)
    .str(name);
  for (let k = name.length + 1; k < nameLen; k++) b.u8(0);
  return b.done();
}

/** File header, image resources (300 DPI) and the sizes opening the layer section. */
function psdHeader(pageW, pageH, layerLen, layerCount) {
  return new Bytes()
    .str('8BPS')
    .u16(1)
    .u32(0)
    .u16(0)
    .u16(4)
    .u32(pageH)
    .u32(pageW)
    .u16(8)
    .u16(3)
    .u32(0)
    .u32(28)
    .str('8BIM')
    .u16(1005)
    .u16(0)
    .u32(16)
    .u32(DPI * 65536)
    .u16(1)
    .u16(1)
    .u32(DPI * 65536)
    .u16(1)
    .u16(1)
    .u32(4 + layerLen + 4)
    .u32(layerLen)
    .u16(65536 - layerCount)
    .done();
}

/** Composites row y of the page into rows[0..3]: colours merged on white, then the alpha channel. */
function compositeRow(rows, sortedItems, y) {
  rows[0].fill(255);
  rows[1].fill(255);
  rows[2].fill(255);
  rows[3].fill(0);
  for (const item of sortedItems) {
    const sprite = item.sprite;
    if (item.y > y) break;
    if (y >= item.y + sprite.h) continue;
    const rowStart = (y - item.y) * sprite.w;
    for (let x = 0; x < sprite.w; x++) {
      const q = rowStart + x,
        d = item.x + x,
        alpha = sprite.p[3][q];
      for (let k = 0; k < 3; k++) rows[k][d] = Math.round((sprite.p[k][q] * alpha) / 255 + 255 - alpha);
      rows[3][d] = alpha;
    }
  }
}

/** Collects the RLE rows of the composite image, flushing every 4 MB into a Blob to keep memory low. */
class CompositeWriter {
  constructor(pageW, pageH) {
    this.pageW = pageW;
    this.counts = [0, 1, 2, 3].map(() => new Uint8Array(pageH * 2));
    this.blobs = [[], [], [], []];
    this.pending = [[], [], [], []];
    this.pendingBytes = [0, 0, 0, 0];
    this.rowBuf = new Uint8Array(pageW + Math.ceil(pageW / 128) + 2);
  }
  addRow(y, rows) {
    for (let k = 0; k < 4; k++) {
      const len = packRow(rows[k], 0, this.pageW, this.rowBuf, 0);
      this.counts[k][y * 2] = len >> 8;
      this.counts[k][y * 2 + 1] = len & 255;
      this.pending[k].push(this.rowBuf.slice(0, len));
      this.pendingBytes[k] += len;
      if (this.pendingBytes[k] > 4194304) this.flush(k);
    }
  }
  flush(k) {
    if (!this.pending[k].length) return;
    this.blobs[k].push(new Blob(this.pending[k]));
    this.pending[k] = [];
    this.pendingBytes[k] = 0;
  }
  finish() {
    for (let k = 0; k < 4; k++) this.flush(k);
    return {counts: this.counts, blobs: this.blobs.flat()};
  }
}

/**
 * @param items [{x, y, sprite:{w,h,p:[R,G,B,A]}, name?}]; copies may share the same sprite (encoded only once)
 * @returns Blob image/vnd.adobe.photoshop (300 DPI)
 */
function* buildPsdChunks(pageW, pageH, items) {
  const cache = new Map(),
    records = [],
    channels = [];
  let channelBytes = 0;
  for (let i = 0; i < items.length; i++) {
    const sprite = items[i].sprite;
    if (!cache.has(sprite)) cache.set(sprite, encodeSprite(sprite));
    const encoded = cache.get(sprite);
    records.push(layerRecord(items[i], i, encoded));
    channelBytes += encoded.lengths.reduce((total, len) => total + len, 0);
    for (const parts of encoded.channelParts) channels.push(...parts);
    yield;
  }
  let layerLen = 2 + records.reduce((total, r) => total + r.length, 0) + channelBytes;
  const pad = (4 - (layerLen % 4)) % 4;
  layerLen += pad;

  // Composite image: colours merged on white + alpha channel, computed row by row
  // (no giant plane in memory, so very large sheets stay possible).
  const writer = new CompositeWriter(pageW, pageH),
    rows = [0, 1, 2, 3].map(() => new Uint8Array(pageW)),
    sortedItems = items.slice().sort((p, q) => p.y - q.y);
  for (let y = 0; y < pageH; y++) {
    compositeRow(rows, sortedItems, y);
    if ((y & 63) === 63) yield;
    writer.addRow(y, rows);
  }
  const composite = writer.finish();
  return new Blob(
    [
      psdHeader(pageW, pageH, layerLen, items.length),
      ...records,
      ...channels,
      new Uint8Array(pad),
      new Uint8Array(4),
      new Uint8Array([0, 1]),
      ...composite.counts,
      ...composite.blobs
    ],
    {type: 'image/vnd.adobe.photoshop'}
  );
}

/** Direct version: everything at once. */
export function buildPSD(pageW, pageH, items) {
  const g = buildPsdChunks(pageW, pageH, items);
  for (let r = g.next(); ; r = g.next()) if (r.done) return r.value;
}
/** Same file, handing control back to the browser from time to time (`yieldNow`: async () => bool). */
export async function buildPSDAsync(pageW, pageH, items, yieldNow) {
  const g = buildPsdChunks(pageW, pageH, items);
  for (let r = g.next(); ; r = g.next()) {
    if (r.done) return r.value;
    await yieldNow();
  }
}

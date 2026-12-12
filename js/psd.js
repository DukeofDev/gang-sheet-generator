// Écriture PSD (RVB 8 bits, transparence, un calque par design) et RLE PackBits.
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

/** RLE PackBits d'un plan w × h : octets par ligne (2 octets/ligne) + données. */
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

/** RGBA entrelacé -> 4 plans {w, h, p:[R,G,B,A]}. */
export function toPlanes(rgba, w, h) {
  const n = w * h,
    p = [0, 1, 2, 3].map(() => new Uint8Array(n));
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) p[k][i] = rgba[i * 4 + k];
  return {w, h, p};
}

/**
 * @param items [{x, y, sprite:{w,h,p:[R,G,B,A]}, name?}] ; des copies peuvent partager le même sprite (calculé une seule fois)
 * @returns Blob image/vnd.adobe.photoshop (300 DPI)
 */
function* buildPsdChunks(pageW, pageH, items) {
  const cache = new Map();
  const encoded = s => {
    if (!cache.has(s)) {
      const layer = [3, 0, 1, 2].map(k => {
        const e = rle(s.p[k], s.w, s.h);
        return [new Uint8Array([0, 1]), e.counts, e.data];
      });
      cache.set(s, {layer, len: layer.map(parts => parts.reduce((t, x) => t + x.length, 0))});
    }
    return cache.get(s);
  };
  const records = [],
    channels = [];
  let channelBytes = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i],
      s = it.sprite,
      v = encoded(s),
      b = new Bytes();
    b.u32(it.y)
      .u32(it.x)
      .u32(it.y + s.h)
      .u32(it.x + s.w)
      .u16(4);
    [65535, 0, 1, 2].forEach((id, k) => {
      b.u16(id).u32(v.len[k]);
      channelBytes += v.len[k];
    });
    b.str('8BIMnorm').u8(255).u8(0).u8(0).u8(0);
    const name = (it.name || 'Design ' + String(i + 1).padStart(3, '0')).slice(0, 60);
    const nameLen = Math.ceil((name.length + 1) / 4) * 4;
    b.u32(8 + nameLen)
      .u32(0)
      .u32(0)
      .u8(name.length)
      .str(name);
    for (let k = name.length + 1; k < nameLen; k++) b.u8(0);
    records.push(b.done());
    for (const parts of v.layer) channels.push(...parts);
    yield;
  }
  let layerLen = 2 + records.reduce((t, r) => t + r.length, 0) + channelBytes;
  const pad = (4 - (layerLen % 4)) % 4;
  layerLen += pad;

  const head = new Bytes()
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
    .u16(65536 - items.length)
    .done();

  /* Image composite : couleurs fusionnées sur blanc + canal alpha, calculé ligne par ligne
     (pas de plan géant en mémoire : les grandes feuilles restent possibles). */
  const counts = [0, 1, 2, 3].map(() => new Uint8Array(pageH * 2)),
    blobs = [[], [], [], []],
    acc = [[], [], [], []],
    accLen = [0, 0, 0, 0];
  const rowBuf = new Uint8Array(pageW + Math.ceil(pageW / 128) + 2),
    rows = [0, 1, 2, 3].map(() => new Uint8Array(pageW));
  const byY = items.slice().sort((p, q) => p.y - q.y);
  for (let y = 0; y < pageH; y++) {
    rows[0].fill(255);
    rows[1].fill(255);
    rows[2].fill(255);
    rows[3].fill(0);
    for (const it of byY) {
      const sp = it.sprite;
      if (it.y > y) break;
      if (y >= it.y + sp.h) continue;
      const q0 = (y - it.y) * sp.w;
      for (let x = 0; x < sp.w; x++) {
        const q = q0 + x,
          d = it.x + x,
          al = sp.p[3][q];
        for (let k = 0; k < 3; k++) rows[k][d] = Math.round((sp.p[k][q] * al) / 255 + 255 - al);
        rows[3][d] = al;
      }
    }
    if ((y & 63) === 63) yield;
    for (let k = 0; k < 4; k++) {
      const len = packRow(rows[k], 0, pageW, rowBuf, 0);
      counts[k][y * 2] = len >> 8;
      counts[k][y * 2 + 1] = len & 255;
      acc[k].push(rowBuf.slice(0, len));
      accLen[k] += len;
      if (accLen[k] > 4194304) {
        blobs[k].push(new Blob(acc[k]));
        acc[k] = [];
        accLen[k] = 0;
      }
    }
  }
  for (let k = 0; k < 4; k++) if (acc[k].length) blobs[k].push(new Blob(acc[k]));
  return new Blob(
    [
      head,
      ...records,
      ...channels,
      new Uint8Array(pad),
      new Uint8Array(4),
      new Uint8Array([0, 1]),
      ...counts,
      ...blobs.flat()
    ],
    {type: 'image/vnd.adobe.photoshop'}
  );
}

/** Version directe : tout d'un coup. */
export function buildPSD(pageW, pageH, items) {
  const g = buildPsdChunks(pageW, pageH, items);
  for (let r = g.next(); ; r = g.next()) if (r.done) return r.value;
}
/** Même fichier, en rendant la main au navigateur de temps en temps (`cede` : async () => bool). */
export async function buildPSDAsync(pageW, pageH, items, yieldNow) {
  const g = buildPsdChunks(pageW, pageH, items);
  for (let r = g.next(); ; r = g.next()) {
    if (r.done) return r.value;
    await yieldNow();
  }
}

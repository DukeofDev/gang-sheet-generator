// Outils PNG : CRC32 et écriture de la densité (300 DPI) dans un PNG existant.

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/** Insère le bloc pHYs (pixels par mètre) juste après IHDR. Renvoie un Blob PNG. */
export function withDpi(pngBytes, dpi) {
  const ppm = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4);           // 'pHYs'
  dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;           // unité : mètre
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const at = 8 + 25;                                                     // signature + IHDR
  return new Blob([pngBytes.subarray(0, at), chunk, pngBytes.subarray(at)], {type: 'image/png'});
}

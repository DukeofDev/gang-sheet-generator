// Compression zlib en flux (CompressionStream : navigateurs récents et Node 18+).

/** Renvoie {write(u8), finish() -> Promise<Uint8Array[]>} : les morceaux compressés, au format zlib. */
export function deflater() {
  const cs = new CompressionStream('deflate'),
    w = cs.writable.getWriter(),
    r = cs.readable.getReader(),
    parts = [];
  const pump = (async () => {
    for (;;) {
      const {value, done} = await r.read();
      if (done) return;
      parts.push(value);
    }
  })();
  return {
    write: u8 => w.write(u8),
    async finish() {
      await w.close();
      await pump;
      return parts;
    }
  };
}

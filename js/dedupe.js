// Doublons : empreinte exacte (octets) et empreinte visuelle (dHash 64 bits) pour les quasi-doublons.

/** FNV-1a 64 bits, en hexadécimal (16 caractères). */
export function fnv1a(bytes) {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < bytes.length; i++) {
    h ^= BigInt(bytes[i]);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}

/** RGBA -> niveaux de gris, les pixels transparents sur gris moyen (128). */
export function grayOf(rgba, w, h) {
  const g = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) {
    const a = rgba[i * 4 + 3] / 255,
      l = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    g[i] = Math.round(l * a + 128 * (1 - a));
  }
  return g;
}

/** Empreinte visuelle de 64 bits (hex) : image réduite à 9×8, chaque case comparée à sa voisine de droite. */
export function dhash(gray, w, h) {
  // On ignore 6 % de bord : l'anticrénelage des contours change d'une version à l'autre d'un même design.
  const C = 9,
    R = 8,
    cell = new Float64Array(C * R),
    ix = Math.floor(w * 0.06),
    iy = Math.floor(h * 0.06),
    iw = w - 2 * ix,
    ih = h - 2 * iy;
  for (let ty = 0; ty < R; ty++)
    for (let tx = 0; tx < C; tx++) {
      const x0 = ix + Math.floor((tx * iw) / C),
        x1 = Math.max(x0 + 1, ix + Math.floor(((tx + 1) * iw) / C));
      const y0 = iy + Math.floor((ty * ih) / R),
        y1 = Math.max(y0 + 1, iy + Math.floor(((ty + 1) * ih) / R));
      let s = 0,
        n = 0;
      for (let y = y0; y < y1 && y < h; y++)
        for (let x = x0; x < x1 && x < w; x++) {
          s += gray[y * w + x];
          n++;
        }
      cell[ty * C + tx] = n ? s / n : 0;
    }
  let bits = '';
  for (let ty = 0; ty < R; ty++)
    for (let tx = 0; tx < R; tx++) bits += cell[ty * C + tx] > cell[ty * C + tx + 1] + 3 ? '1' : '0';
  let hex = '';
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

const POP = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
export function hamming(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += POP[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
  return d;
}

const NEAR_DUPLICATE_THRESHOLD = 6;

/**
 * @param items [{id, exact, dh|null}] dans l'ordre d'import
 * @returns {{exacts: number[][], quasi: number[][]}} groupes d'au moins 2 ; le premier de chaque groupe est l'original.
 */
export function groupDuplicates(items) {
  const byExactKey = new Map();
  for (const it of items) {
    if (!byExactKey.has(it.exact)) byExactKey.set(it.exact, []);
    byExactKey.get(it.exact).push(it);
  }
  const exactGroups = [],
    representatives = [];
  for (const g of byExactKey.values()) {
    if (g.length > 1) exactGroups.push(g.map(x => x.id));
    representatives.push(g[0]);
  }
  const cand = representatives.filter(r => r.dh),
    parent = cand.map((_, i) => i);
  const findRoot = i => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let i = 0; i < cand.length; i++)
    for (let j = i + 1; j < cand.length; j++)
      if (hamming(cand[i].dh, cand[j].dh) <= NEAR_DUPLICATE_THRESHOLD) parent[findRoot(j)] = findRoot(i);
  const clusters = new Map();
  cand.forEach((c, i) => {
    const r = findRoot(i);
    if (!clusters.has(r)) clusters.set(r, []);
    clusters.get(r).push(c.id);
  });
  return {exactGroups, near: [...clusters.values()].filter(g => g.length > 1)};
}

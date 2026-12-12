// Remplissage d'une feuille avec des rectangles identiques (maximum de copies).
// Tout est en pixels. Aucune dépendance au navigateur.

function normals(L, a, b) {
  const seen = new Uint8Array(L + 1);
  for (let i = 0; i <= L; i += a) for (let j = i; j <= L; j += b) seen[j] = 1;
  const list = [],
    floor = new Int32Array(L + 1);
  for (let v = 0; v <= L; v++) {
    if (seen[v]) list.push(v);
    floor[v] = list.length - 1;
  }
  return {list, floor};
}

/**
 * Place le plus de rectangles w × h possible dans areaW × areaH, avec `gap` px entre eux.
 * @returns {{x:number,y:number,rot:boolean,w:number,h:number}[]} positions relatives à la zone.
 */
export function pack(areaW, areaH, w, h, gap, rotate) {
  const a = w + gap,
    b = h + gap,
    W = areaW + gap,
    H = areaH + gap;
  if (w > areaW && (!rotate || h > areaW)) return [];
  const turn = rotate && w !== h;
  const X = normals(W, a, turn ? b : a),
    Y = normals(H, b, turn ? a : b);
  const nx = X.list.length,
    ny = Y.list.length;
  const best = new Int32Array(nx * ny),
    kind = new Uint8Array(nx * ny),
    cut = new Int32Array(nx * ny);
  const deep = turn && nx * ny * (nx + ny) < 8e8;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const x = X.list[i],
        y = Y.list[j],
        k = i * ny + j;
      let v = Math.floor(x / a) * Math.floor(y / b),
        t = 0,
        c = 0;
      if (turn) {
        const r = Math.floor(x / b) * Math.floor(y / a);
        if (r > v) {
          v = r;
          t = 1;
        }
      }
      if (deep) {
        for (let p = 1; p < i && X.list[p] * 2 <= x; p++) {
          const s = best[p * ny + j] + best[X.floor[x - X.list[p]] * ny + j];
          if (s > v) {
            v = s;
            t = 2;
            c = p;
          }
        }
        for (let q = 1; q < j && Y.list[q] * 2 <= y; q++) {
          const s = best[i * ny + q] + best[i * ny + Y.floor[y - Y.list[q]]];
          if (s > v) {
            v = s;
            t = 3;
            c = q;
          }
        }
      }
      best[k] = v;
      kind[k] = t;
      cut[k] = c;
    }
  const out = [];
  function build(i, j, ox, oy) {
    const x = X.list[i],
      y = Y.list[j],
      k = i * ny + j;
    if (!best[k]) return;
    if (kind[k] < 2) {
      const r = kind[k] === 1,
        cw = r ? b : a,
        ch = r ? a : b;
      for (let row = 0; row < Math.floor(y / ch); row++)
        for (let col = 0; col < Math.floor(x / cw); col++)
          out.push({x: ox + col * cw, y: oy + row * ch, rot: r, w: cw - gap, h: ch - gap});
    } else if (kind[k] === 2) {
      const p = cut[k];
      build(p, j, ox, oy);
      build(X.floor[x - X.list[p]], j, ox + X.list[p], oy);
    } else {
      const q = cut[k];
      build(i, q, ox, oy);
      build(i, Y.floor[y - Y.list[q]], ox, oy + Y.list[q]);
    }
  }
  /* Disposition « moulinet » en 5 blocs : gagne parfois quelques designs de plus */
  let top = best[nx * ny - 1],
    wheel = null;
  if (turn && (nx * nx * ny * ny) / 4 < 4e7) {
    const g = (x, y) => best[X.floor[x] * ny + Y.floor[y]];
    for (let i = 1; i < nx; i++)
      for (let m = i + 1; m < nx; m++) {
        const x1 = X.list[i],
          x2 = X.list[m];
        for (let j = 1; j < ny; j++)
          for (let n = j + 1; n < ny; n++) {
            const y1 = Y.list[j],
              y2 = Y.list[n];
            const s = g(x2, y1) + g(W - x2, y2) + g(W - x1, H - y2) + g(x1, H - y1) + g(x2 - x1, y2 - y1);
            if (s > top) {
              top = s;
              wheel = [x1, x2, y1, y2];
            }
          }
      }
  }
  if (wheel) {
    const [x1, x2, y1, y2] = wheel;
    const blk = (ox, oy, x, y) => build(X.floor[x], Y.floor[y], ox, oy);
    blk(0, 0, x2, y1);
    blk(x2, 0, W - x2, y2);
    blk(x1, y2, W - x1, H - y2);
    blk(0, y1, x1, H - y1);
    blk(x1, y1, x2 - x1, y2 - y1);
  } else build(nx - 1, ny - 1, 0, 0);
  return out.sort((p, q) => p.y - q.y || p.x - q.x);
}

/**
 * Remplit une page pageW × pageH (px) en respectant la marge et l'espace entre designs, puis centre le bloc.
 * @returns {{H:number, items:{x:number,y:number,rot:boolean,w:number,h:number}[]}}
 */
export function layout(pageW, pageH, w, h, margin, gap, rotate) {
  const areaW = pageW - 2 * margin,
    areaH = pageH - 2 * margin;
  if (areaW <= 0 || areaH <= 0) return {H: pageH, items: []};
  const items = pack(areaW, areaH, w, h, gap, rotate);
  if (items.length) {
    const ox = margin + Math.floor((areaW - Math.max(...items.map(p => p.x + p.w))) / 2);
    const oy = margin + Math.floor((areaH - Math.max(...items.map(p => p.y + p.h))) / 2);
    for (const p of items) {
      p.x += ox;
      p.y += oy;
    }
  }
  return {H: pageH, items};
}

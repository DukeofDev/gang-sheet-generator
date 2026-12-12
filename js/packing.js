// Fills a sheet with identical rectangles (as many copies as possible).
// Everything is in pixels. No browser dependency.

/** Offsets reachable by chaining pieces of length `a` and `b` inside `L`, plus a "largest offset <= v" lookup. */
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

// Table kinds stored per cell: 0 = plain grid, 1 = plain grid of rotated pieces, 2 = vertical cut, 3 = horizontal cut.
const GRID = 0,
  ROTATED_GRID = 1,
  VERTICAL_CUT = 2,
  HORIZONTAL_CUT = 3;

/** Best split of cell (i, j) along x: {value, cut} (piece count, cut index), or null when `value` is not beaten. */
function bestVerticalCut(g, i, j, value) {
  const {X, ny, best} = g,
    x = X.list[i];
  let found = null;
  for (let p = 1; p < i && X.list[p] * 2 <= x; p++) {
    const total = best[p * ny + j] + best[X.floor[x - X.list[p]] * ny + j];
    if (total > value) {
      value = total;
      found = {value, cut: p};
    }
  }
  return found;
}

/** Same as bestVerticalCut, splitting along y. */
function bestHorizontalCut(g, i, j, value) {
  const {Y, ny, best} = g,
    y = Y.list[j];
  let found = null;
  for (let q = 1; q < j && Y.list[q] * 2 <= y; q++) {
    const total = best[i * ny + q] + best[i * ny + Y.floor[y - Y.list[q]]];
    if (total > value) {
      value = total;
      found = {value, cut: q};
    }
  }
  return found;
}

/** Fills best / kind / cut for the cell (i, j): the most pieces that fit in x_i by y_j. */
function fillCell(g, i, j, deep) {
  const {X, Y, ny, a, b, turn} = g,
    x = X.list[i],
    y = Y.list[j],
    k = i * ny + j;
  let value = Math.floor(x / a) * Math.floor(y / b),
    kind = GRID,
    cut = 0;
  if (turn) {
    const rotatedCount = Math.floor(x / b) * Math.floor(y / a);
    if (rotatedCount > value) {
      value = rotatedCount;
      kind = ROTATED_GRID;
    }
  }
  if (deep) {
    const vertical = bestVerticalCut(g, i, j, value);
    if (vertical) {
      ({value, cut} = vertical);
      kind = VERTICAL_CUT;
    }
    const horizontal = bestHorizontalCut(g, i, j, value);
    if (horizontal) {
      ({value, cut} = horizontal);
      kind = HORIZONTAL_CUT;
    }
  }
  g.best[k] = value;
  g.kind[k] = kind;
  g.cut[k] = cut;
}

/** Dynamic-programming tables over the "normal" offsets (guillotine cuts). */
function buildTables(a, b, W, H, turn, gap) {
  const X = normals(W, a, turn ? b : a),
    Y = normals(H, b, turn ? a : b),
    nx = X.list.length,
    ny = Y.list.length,
    g = {
      a,
      b,
      W,
      H,
      turn,
      gap,
      out: [],
      X,
      Y,
      nx,
      ny,
      best: new Int32Array(nx * ny),
      kind: new Uint8Array(nx * ny),
      cut: new Int32Array(nx * ny)
    };
  const deep = turn && nx * ny * (nx + ny) < 8e8;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) fillCell(g, i, j, deep);
  return g;
}

/** Appends the pieces of cell (i, j) to `out`, offset by (ox, oy), following the recorded cuts. */
function placeCell(g, i, j, ox, oy) {
  const {X, Y, ny, a, b, gap, out, best, kind, cut} = g,
    x = X.list[i],
    y = Y.list[j],
    k = i * ny + j;
  if (!best[k]) return;
  if (kind[k] === VERTICAL_CUT) {
    const p = cut[k];
    placeCell(g, p, j, ox, oy);
    placeCell(g, X.floor[x - X.list[p]], j, ox + X.list[p], oy);
  } else if (kind[k] === HORIZONTAL_CUT) {
    const q = cut[k];
    placeCell(g, i, q, ox, oy);
    placeCell(g, i, Y.floor[y - Y.list[q]], ox, oy + Y.list[q]);
  } else {
    const rotated = kind[k] === ROTATED_GRID,
      cw = rotated ? b : a,
      ch = rotated ? a : b;
    for (let row = 0; row < Math.floor(y / ch); row++)
      for (let col = 0; col < Math.floor(x / cw); col++)
        out.push({x: ox + col * cw, y: oy + row * ch, rot: rotated, w: cw - gap, h: ch - gap});
  }
}

/** Pinwheel: best y-cuts for the given x-cuts. Returns {top, wheel} when it beats `top`, else null. */
function bestPinwheelForColumns(g, x1, x2, top) {
  const {Y, ny, W, H} = g,
    count = (x, y) => g.best[g.X.floor[x] * ny + Y.floor[y]];
  let found = null;
  for (let j = 1; j < ny; j++) {
    for (let n = j + 1; n < ny; n++) {
      const y1 = Y.list[j],
        y2 = Y.list[n],
        total =
          count(x2, y1) +
          count(W - x2, y2) +
          count(W - x1, H - y2) +
          count(x1, H - y1) +
          count(x2 - x1, y2 - y1);
      if (total <= top) continue;
      top = total;
      found = {top, wheel: [x1, x2, y1, y2]};
    }
  }
  return found;
}

/** Looks for a five-block "pinwheel" layout that beats the plain guillotine result `top`. */
function findPinwheel(g, top) {
  let wheel = null;
  for (let i = 1; i < g.nx; i++) {
    for (let m = i + 1; m < g.nx; m++) {
      const found = bestPinwheelForColumns(g, g.X.list[i], g.X.list[m], top);
      if (!found) continue;
      ({top, wheel} = found);
    }
  }
  return wheel;
}

/**
 * Fits as many w x h rectangles as possible in areaW x areaH, with `gap` px between them.
 * @returns {{x:number,y:number,rot:boolean,w:number,h:number}[]} positions relative to the area.
 */
export function pack(areaW, areaH, w, h, gap, rotate) {
  if (w > areaW && (!rotate || h > areaW)) return [];
  const a = w + gap,
    b = h + gap,
    W = areaW + gap,
    H = areaH + gap,
    turn = rotate && w !== h,
    g = buildTables(a, b, W, H, turn, gap),
    block = (ox, oy, x, y) => placeCell(g, g.X.floor[x], g.Y.floor[y], ox, oy);
  // The pinwheel search is quartic in the offset counts: only worth it (and only affordable) on small tables.
  const wheel =
    turn && (g.nx * g.nx * g.ny * g.ny) / 4 < 4e7 ? findPinwheel(g, g.best[g.nx * g.ny - 1]) : null;
  if (wheel) {
    const [x1, x2, y1, y2] = wheel;
    block(0, 0, x2, y1);
    block(x2, 0, W - x2, y2);
    block(x1, y2, W - x1, H - y2);
    block(0, y1, x1, H - y1);
    block(x1, y1, x2 - x1, y2 - y1);
  } else placeCell(g, g.nx - 1, g.ny - 1, 0, 0);
  return g.out.sort((p, q) => p.y - q.y || p.x - q.x);
}

/**
 * Remplit une page pageW × pageH (px) en respectant la marge et l'espace entre designs, puis centre le bloc.
 * @returns {{H:number, items:{x:number,y:number,rot:boolean,w:number,h:number}[]}}
 */
export function layout({pageW, pageH, w, h, margin, gap, rotate}) {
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

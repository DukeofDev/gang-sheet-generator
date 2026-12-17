// Contour placement: designs are placed by their visible shape (not their rectangle), so a small design can slip
// into the hollow of another. Grid of cells + bits (32 cells per word): everything is in pixels/cells, no browser.
import {planSheet} from './multipack.js';

/** Same rotation (90° clockwise) as rotate90Rgba, hence as the exported sprites. @returns an h x w mask. */
export function rotate90Mask(d, w, h) {
  const out = new Uint8Array(d.length);
  for (let y = 0; y < w; y++) for (let x = 0; x < h; x++) out[y * h + x] = d[(h - 1 - x) * w + y];
  return out;
}

/** Grows a mask by r cells in every direction (disk): the requested gap between two designs, split on each side. */
function dilate(m, r) {
  const {gw, gh, data} = m;
  if (r <= 0) return {gw, gh, data};
  const W = gw + 2 * r,
    H = gh + 2 * r,
    out = new Uint8Array(W * H),
    disk = [];
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) disk.push([dx, dy]);
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++)
      if (data[y * gw + x]) for (const [dx, dy] of disk) out[(y + r + dy) * W + x + r + dx] = 1;
  return {gw: W, gh: H, data: out};
}

/** Mask ready for overlap tests: rows as bits, with the 32 possible shifts computed on demand. */
function shapeBits(m) {
  const mw = Math.ceil(m.gw / 32) + 1,
    cache = new Array(32);
  return {
    gw: m.gw,
    gh: m.gh,
    mw,
    shifted(s) {
      if (cache[s]) return cache[s];
      const b = new Uint32Array(m.gh * mw);
      for (let y = 0; y < m.gh; y++)
        for (let x = 0; x < m.gw; x++)
          if (m.data[y * m.gw + x]) {
            const c = x + s;
            b[y * mw + (c >> 5)] |= 1 << (c & 31);
          }
      return (cache[s] = b);
    }
  };
}

function maskArea(m) {
  let n = 0;
  for (let i = 0; i < m.data.length; i++) n += m.data[i];
  return n;
}

/** Splits the designs into those that can go on a page and those too large for it (reported as unplaced). */
function splitPlaceable(designs, A, B) {
  const live = [],
    unplaced = [];
  for (const d of designs) {
    const qty = Math.floor(d.qty);
    if (!(qty > 0) || !(d.w > 0) || !(d.h > 0)) continue;
    const fits = A > 0 && B > 0 && ((d.w <= A && d.h <= B) || (d.rotate && d.h <= A && d.w <= B));
    if (fits) live.push({...d, qty});
    else unplaced.push({id: d.id, count: qty, reason: 'too-large'});
  }
  return {live, unplaced};
}

/** For each design: its visible area (missing mask = full rectangle) and its orientations (dilated shape + bits). */
function buildShapes(live, cell, radius) {
  const shapes = new Map();
  for (const d of live) {
    const gw = d.mask ? d.mask.gw : Math.max(1, Math.ceil(d.w / cell)),
      gh = d.mask ? d.mask.gh : Math.max(1, Math.ceil(d.h / cell)),
      mask = d.mask || {gw, gh, data: new Uint8Array(gw * gh).fill(1)},
      orientations = [{rot: false, w: d.w, h: d.h, bits: shapeBits(dilate(mask, radius))}];
    if (d.rotate && (d.w !== d.h || d.mask)) {
      const rotated = {gw: gh, gh: gw, data: rotate90Mask(mask.data, gw, gh)};
      orientations.push({rot: true, w: d.h, h: d.w, bits: shapeBits(dilate(rotated, radius))});
    }
    shapes.set(d.id, {area: maskArea(mask), o: orientations});
  }
  return shapes;
}

/** Every copy to place, biggest visible area first (stable on ties). */
function sortedCopies(live, shapes) {
  const copies = [];
  for (const d of live) for (let c = 0; c < d.qty; c++) copies.push({id: d.id, copy: c, k: copies.length});
  return copies.sort((a, b) => shapes.get(b.id).area - shapes.get(a.id).area || a.k - b.k);
}

/** True when the shifted shape bits do not overlap any occupied bit of the page at row/word offset (y, wx). */
function fitsAt(page, bits, sh, y, wx, words) {
  for (let row = 0; row < bits.gh; row++) {
    const a = (y + row) * words + wx,
      b = row * bits.mw;
    for (let k = 0; k < bits.mw; k++) if (page.occ[a + k] & sh[b + k]) return false;
  }
  return true;
}

/** First spot (top, then left) where the orientation fits on the page, or null. */
function firstFreeSpot(page, orientation, grid) {
  const {bits} = orientation,
    maxX = Math.floor((grid.A - orientation.w) / grid.cell),
    maxY = Math.floor((grid.B - orientation.h) / grid.cell);
  for (let y = 0; y <= maxY; y++)
    for (let x = 0; x <= maxX; x++)
      if (fitsAt(page, bits, bits.shifted(x & 31), y, x >> 5, grid.words)) return {x, y};
  return null;
}

/** True when `candidate` ends higher (smaller bottom edge), or equally high but further left, than `best`. */
function isLowerSpot(candidate, best) {
  const bottomOf = c => c.pos.y + c.o.bits.gh;
  return (
    bottomOf(candidate) < bottomOf(best) ||
    (bottomOf(candidate) === bottomOf(best) && candidate.pos.x < best.pos.x)
  );
}

/** Best spot for a copy on the first existing page where it fits, as {page, pos, o}; null when no page has room. */
function placeOnExistingPage(pages, shape, grid) {
  for (const page of pages) {
    let best = null;
    for (const o of shape.o) {
      const pos = firstFreeSpot(page, o, grid);
      if (pos && (!best || isLowerSpot({pos, o}, best))) best = {pos, o};
    }
    if (best) return {page, ...best};
  }
  return null;
}

/** Best spot on a new empty page, as {page, pos, o}; null when the shape does not fit even on an empty page. */
function placeOnNewPage(shape, grid) {
  const page = {occ: new Uint32Array(grid.rows * grid.words), items: [], vu: 0};
  let best = null;
  for (const o of shape.o) {
    const pos = firstFreeSpot(page, o, grid);
    if (pos && (!best || pos.y < best.pos.y)) best = {pos, o};
  }
  return best && {page, ...best};
}

/** Marks the shape as occupied on the page and records the placed item. */
function stamp(spot, copy, shape, grid) {
  const {page, pos, o} = spot,
    sh = o.bits.shifted(pos.x & 31),
    wx = pos.x >> 5;
  for (let row = 0; row < o.bits.gh; row++)
    for (let k = 0; k < o.bits.mw; k++)
      page.occ[(pos.y + row) * grid.words + wx + k] |= sh[row * o.bits.mw + k];
  page.items.push({
    id: copy.id,
    copy: copy.copy,
    x: pos.x * grid.cell + grid.margin,
    y: pos.y * grid.cell + grid.margin,
    w: o.w,
    h: o.h,
    rot: o.rot
  });
  page.vu += Math.min(shape.area * grid.cell * grid.cell, o.w * o.h);
}

/**
 * @param o {pageW, pageH, margin, gap (px), cell (px per cell),
 *   designs: [{id, w, h (px), qty, rotate, mask: {gw, gh, data}|null}]}
 * @returns same shape as planSheet ({pages:[{items, fill}], unplaced}); `fill` = share of the page really covered by
 *   the shapes. Returns null when a copy cannot be placed at all.
 */
export function nestShapes({pageW, pageH, margin, gap, cell, designs}) {
  const A = pageW - 2 * margin,
    B = pageH - 2 * margin,
    {live, unplaced} = splitPlaceable(designs, A, B);
  if (!live.length) return {pages: [], unplaced};
  const radius = gap > 0 ? Math.ceil(gap / cell / 2) : 0,
    gridWidth = Math.ceil(A / cell) + 2 * radius + 3,
    grid = {
      A,
      B,
      cell,
      margin,
      words: Math.ceil(gridWidth / 32) + 2,
      rows: Math.ceil(B / cell) + 2 * radius + 3
    },
    shapes = buildShapes(live, cell, radius),
    pages = [];
  for (const copy of sortedCopies(live, shapes)) {
    const shape = shapes.get(copy.id),
      spot = placeOnExistingPage(pages, shape, grid) || placeOnNewPage(shape, grid);
    if (!spot) return null;
    if (!pages.includes(spot.page)) pages.push(spot.page);
    stamp(spot, copy, shape, grid);
  }
  return {
    pages: pages.map(p => ({
      items: p.items.sort((a, b) => a.y - b.y || a.x - b.x),
      fill: (p.vu / (pageW * pageH)) * 100
    })),
    unplaced
  };
}

const bottom = pages =>
  pages.length ? Math.max(0, ...pages[pages.length - 1].items.map(p => p.y + p.h)) : 0;

/**
 * Computes the classic (rectangle) plan AND the contour plan and keeps the better one: fewer pages first, then a
 * clearly shorter last page (at least 2 % of the page height). On a tie the classic plan wins: never worse than before.
 */
export function chooseBestPlan(opts) {
  const rect = planSheet(opts),
    r = {...rect, mode: 'rect'};
  if (!opts.designs.some(d => d.mask) || !rect.pages.length) return r;
  let nestedPlan = null;
  try {
    nestedPlan = nestShapes(opts);
  } catch {
    nestedPlan = null;
  }
  if (!nestedPlan || !nestedPlan.pages.length) return r;
  const bestPlan =
    nestedPlan.pages.length < rect.pages.length ||
    (nestedPlan.pages.length === rect.pages.length &&
      bottom(nestedPlan.pages) < bottom(rect.pages) - 0.02 * opts.pageH);
  return bestPlan ? {pages: nestedPlan.pages, unplaced: rect.unplaced, mode: 'contour'} : r;
}

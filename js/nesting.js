// Placement par contour : les designs sont posés selon leur forme visible (et non leur rectangle), pour glisser un petit design
// dans le creux d'un autre. Grille de cellules + bits (32 cellules par mot) : tout est en pixels/cellules, sans navigateur.
import {planSheet} from './multipack.js';

/** Même rotation (90° horaire) que rotate90Rgba, donc que les sprites exportés. @returns masque h × w. */
export function rotate90Mask(d, w, h) {
  const out = new Uint8Array(d.length);
  for (let y = 0; y < w; y++) for (let x = 0; x < h; x++) out[y * h + x] = d[(h - 1 - x) * w + y];
  return out;
}

/** Agrandit un masque de r cellules dans toutes les directions (disque) : c'est l'écart demandé entre deux designs, réparti de chaque côté. */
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

/** Masque prêt à tester : lignes en bits, avec les 32 décalages possibles calculés à la demande. */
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

/**
 * @param o {pageW, pageH, margin, gap (px), cell (px par cellule), designs: [{id, w, h (px), qty, rotate, mask: {gw, gh, data}|null}]}
 * @returns même forme que planSheet ({pages:[{items, fill}], unplaced}). `fill` = part de la page réellement couverte par les formes.
 */
export function nestShapes({pageW, pageH, margin, gap, cell, designs}) {
  const A = pageW - 2 * margin,
    B = pageH - 2 * margin,
    unplaced = [],
    live = [];
  for (const d of designs) {
    const qty = Math.floor(d.qty);
    if (!(qty > 0) || !(d.w > 0) || !(d.h > 0)) continue;
    const fits = A > 0 && B > 0 && ((d.w <= A && d.h <= B) || (d.rotate && d.h <= A && d.w <= B));
    if (fits) live.push({...d, qty});
    else unplaced.push({id: d.id, count: qty, reason: 'too-large'});
  }
  if (!live.length) return {pages: [], unplaced};
  const r = gap > 0 ? Math.ceil(gap / cell / 2) : 0,
    GW = Math.ceil(A / cell) + 2 * r + 3,
    GH = Math.ceil(B / cell) + 2 * r + 3,
    words = Math.ceil(GW / 32) + 2;

  // pour chaque design : masque plein si absent, aire visible, et ses deux orientations (formes dilatées + bits)
  const shapes = new Map();
  for (const d of live) {
    const gw = d.mask ? d.mask.gw : Math.max(1, Math.ceil(d.w / cell)),
      gh = d.mask ? d.mask.gh : Math.max(1, Math.ceil(d.h / cell));
    const m = d.mask || {gw, gh, data: new Uint8Array(gw * gh).fill(1)};
    const rot =
      d.rotate && (d.w !== d.h || d.mask) ? {gw: gh, gh: gw, data: rotate90Mask(m.data, gw, gh)} : null;
    shapes.set(d.id, {
      area: maskArea(m),
      o: [
        {rot: false, w: d.w, h: d.h, bits: shapeBits(dilate(m, r))},
        ...(rot ? [{rot: true, w: d.h, h: d.w, bits: shapeBits(dilate(rot, r))}] : [])
      ]
    });
  }
  const copies = [];
  for (const d of live) for (let c = 0; c < d.qty; c++) copies.push({id: d.id, copy: c, k: copies.length});
  copies.sort((a, b) => shapes.get(b.id).area - shapes.get(a.id).area || a.k - b.k);

  const pages = [],
    isFree = (page, o) => {
      // premier emplacement (haut puis gauche) où la forme tient, ou null
      const {bits} = o,
        maxX = Math.floor((A - o.w) / cell),
        maxY = Math.floor((B - o.h) / cell),
        occ = page.occ,
        mw = bits.mw;
      for (let y = 0; y <= maxY; y++)
        for (let x = 0; x <= maxX; x++) {
          const sh = bits.shifted(x & 31),
            wx = x >> 5;
          let ok = true;
          for (let row = 0; row < bits.gh && ok; row++) {
            const a = (y + row) * words + wx,
              b = row * mw;
            for (let k = 0; k < mw; k++)
              if (occ[a + k] & sh[b + k]) {
                ok = false;
                break;
              }
          }
          if (ok) return {x, y};
        }
      return null;
    };
  for (const c of copies) {
    const f = shapes.get(c.id);
    let best = null,
      page = null;
    for (const p of pages) {
      for (const o of f.o) {
        const pos = isFree(p, o);
        if (
          pos &&
          (!best ||
            pos.y + o.bits.gh < best.pos.y + best.o.bits.gh ||
            (pos.y + o.bits.gh === best.pos.y + best.o.bits.gh && pos.x < best.pos.x))
        )
          best = {pos, o};
      }
      if (best) {
        page = p;
        break;
      }
    }
    if (!best) {
      page = {occ: new Uint32Array(GH * words), items: [], vu: 0};
      pages.push(page);
      for (const o of f.o) {
        const pos = isFree(page, o);
        if (pos && (!best || pos.y < best.pos.y)) best = {pos, o};
      }
      if (!best) return null;
    }
    const {pos, o} = best,
      sh = o.bits.shifted(pos.x & 31),
      wx = pos.x >> 5;
    for (let row = 0; row < o.bits.gh; row++)
      for (let k = 0; k < o.bits.mw; k++) page.occ[(pos.y + row) * words + wx + k] |= sh[row * o.bits.mw + k];
    page.items.push({
      id: c.id,
      copy: c.copy,
      x: pos.x * cell + margin,
      y: pos.y * cell + margin,
      w: o.w,
      h: o.h,
      rot: o.rot
    });
    page.vu += Math.min(f.area * cell * cell, o.w * o.h);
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
 * Calcule le plan classique (rectangles) ET le plan par contour, garde le meilleur : moins de pages d'abord, puis une dernière page
 * nettement moins remplie (au moins 2 % de la hauteur). À égalité on garde le classique : jamais pire qu'avant.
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

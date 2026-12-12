// Plan de feuilles : plusieurs designs différents, rotation automatique, pages supplémentaires.
// Tout est en pixels, déterministe, sans dépendance au navigateur.
import {pack} from './packing.js';

/** Part de la surface de la feuille couverte par les designs, en %. */
export function fillPercent(items, pageW, pageH) {
  return (items.reduce((t, p) => t + p.w * p.h, 0) / (pageW * pageH)) * 100;
}

/* ---------- MaxRects (plusieurs designs différents) ---------- */
export function split(free, r) {
  const out = [];
  for (const f of free) {
    if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) {
      out.push(f);
      continue;
    }
    if (r.x > f.x) out.push({x: f.x, y: f.y, w: r.x - f.x, h: f.h});
    if (r.x + r.w < f.x + f.w) out.push({x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, h: f.h});
    if (r.y > f.y) out.push({x: f.x, y: f.y, w: f.w, h: r.y - f.y});
    if (r.y + r.h < f.y + f.h) out.push({x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - r.y - r.h});
  }
  return out.filter(
    (a, i) =>
      !out.some(
        (b, j) =>
          j !== i &&
          b.x <= a.x &&
          b.y <= a.y &&
          b.x + b.w >= a.x + a.w &&
          b.y + b.h >= a.y + a.h &&
          (j < i || b.w * b.h > a.w * a.h || b.x !== a.x || b.y !== a.y || b.w !== a.w || b.h !== a.h)
      )
  );
}

const RULES = {
  bssf: (f, w, h) => [Math.min(f.w - w, f.h - h), Math.max(f.w - w, f.h - h)],
  baf: (f, w, h) => [f.w * f.h - w * h, Math.min(f.w - w, f.h - h)],
  bl: (f, w, h) => [f.y + h, f.x]
};

/** Lexicographic comparison of two equally long number arrays: negative when `a` sorts first. */
function compareKeys(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

/** Best free spot for rectangle `r` under a MaxRects rule (or null): lowest score, then upright, then top-left. */
function find(page, r, gap, rule) {
  let best = null;
  const tries = [[r.w + gap, r.h + gap, false]];
  if (r.rotate && r.w !== r.h) tries.push([r.h + gap, r.w + gap, true]);
  for (const [iw, ih, rot] of tries)
    for (const f of page.free) {
      if (iw > f.w || ih > f.h) continue;
      const key = [...RULES[rule](f, iw, ih), rot ? 1 : 0, f.y, f.x];
      if (!best || compareKeys(key, best.key) < 0) best = {key, x: f.x, y: f.y, iw, ih, rot};
    }
  return best;
}

function runMaxRects(rects, A, B, gap, rule) {
  const pages = [];
  for (const r of rects) {
    let pos = null,
      page = null;
    for (const p of pages) {
      pos = find(p, r, gap, rule);
      if (pos) {
        page = p;
        break;
      }
    }
    if (!pos) {
      page = {free: [{x: 0, y: 0, w: A + gap, h: B + gap}], items: []};
      pages.push(page);
      pos = find(page, r, gap, rule);
    }
    if (!pos) return null;
    page.free = split(page.free, {x: pos.x, y: pos.y, w: pos.iw, h: pos.ih});
    page.items.push({
      id: r.id,
      copy: r.copy,
      x: pos.x,
      y: pos.y,
      w: pos.iw - gap,
      h: pos.ih - gap,
      rot: pos.rot
    });
  }
  return pages;
}

const bottom = pages =>
  pages.length ? Math.max(0, ...pages[pages.length - 1].items.map(p => p.y + p.h)) : 0;
const ORDERS = [
  (a, b) => b.w * b.h - a.w * a.h,
  (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h),
  (a, b) => b.h - a.h,
  (a, b) => b.w - a.w
];

/** Plusieurs designs différents : essaie plusieurs ordres et règles, garde le moins de pages. */
function packMany(live, A, B, gap) {
  const rects = [];
  for (const d of live)
    for (let c = 0; c < d.qty; c++)
      rects.push({id: d.id, copy: c, w: d.w, h: d.h, rotate: d.rotate, k: rects.length});
  const orders = rects.length > 150 ? ORDERS.slice(0, 2) : ORDERS;
  let best = null;
  for (const ord of orders) {
    const sorted = rects.slice().sort((a, b) => ord(a, b) || a.k - b.k);
    for (const rule of ['bssf', 'baf', 'bl']) {
      const pages = runMaxRects(sorted, A, B, gap, rule);
      if (!pages) continue;
      const sc = [pages.length, bottom(pages)];
      if (!best || sc[0] < best.sc[0] || (sc[0] === best.sc[0] && sc[1] < best.sc[1])) best = {pages, sc};
    }
  }
  return best ? best.pages.map(p => p.items) : [];
}

/** Un seul design : remplissage exact (le même qu'avant), page après page, bloc centré. */
/** Packs the visible designs: nothing, one design (fast path) or several. */
function packLive(live, A, B, gap) {
  if (!live.length) return [];
  return live.length === 1 ? packOne(live[0], A, B, gap) : packMany(live, A, B, gap);
}
function packOne(d, A, B, gap) {
  const cap = pack(A, B, d.w, d.h, gap, d.rotate);
  if (!cap.length) return [];
  const pages = [];
  for (let n = 0; n < d.qty; n += cap.length) {
    const part = cap
      .slice(0, Math.min(cap.length, d.qty - n))
      .map((p, i) => ({id: d.id, copy: n + i, x: p.x, y: p.y, w: p.w, h: p.h, rot: p.rot}));
    const ox = Math.floor((A - Math.max(...part.map(p => p.x + p.w))) / 2),
      oy = Math.floor((B - Math.max(...part.map(p => p.y + p.h))) / 2);
    for (const p of part) {
      p.x += ox;
      p.y += oy;
    }
    pages.push(part);
  }
  return pages;
}

/**
 * @param o {pageW, pageH, margin, gap (px), designs: [{id, w, h (px, sens normal), qty, rotate}]}
 * @returns {{pages:{items:{id,copy,x,y,w,h,rot}[], fill:number}[], unplaced:{id,count,reason}[]}}
 *   w et h de chaque item sont les dimensions posées (échangées si rot).
 */
export function planSheet({pageW, pageH, margin, gap, designs}) {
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
  const raw = packLive(live, A, B, gap);
  const pages = raw.map(items => {
    items = items.map(p => ({...p, x: p.x + margin, y: p.y + margin})).sort((p, q) => p.y - q.y || p.x - q.x);
    return {items, fill: fillPercent(items, pageW, pageH)};
  });
  return {pages, unplaced};
}

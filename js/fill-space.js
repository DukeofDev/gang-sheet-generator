// "Fill the free space": proposes extra copies of designs already in the pack, to fill the holes of the last page.
// Nothing is applied here: we compute a proposal and the person accepts or not. No browser dependency.
import {planSheet, split} from './multipack.js';

const MAX_COPIES = 200;

/** Free rectangles of a page (same convention as the placement: a placed design keeps `gap` around it). */
export function freeRects(items, pageW, pageH, margin, gap) {
  const A = pageW - 2 * margin,
    B = pageH - 2 * margin;
  let free = [{x: margin, y: margin, w: A + gap, h: B + gap}];
  for (const p of items) free = split(free, {x: p.x, y: p.y, w: p.w + gap, h: p.h + gap});
  return free.map(f => ({x: f.x, y: f.y, w: f.w - gap, h: f.h - gap})).filter(f => f.w > 0 && f.h > 0);
}

/** Free rectangles once `items` are placed, in "gap-inflated" coordinates (each design owns `gap` more). */
function freeAfter(items, {pageW, pageH, margin, gap}) {
  let free = [{x: margin, y: margin, w: pageW - 2 * margin + gap, h: pageH - 2 * margin + gap}];
  for (const p of items) free = split(free, {x: p.x, y: p.y, w: p.w + gap, h: p.h + gap});
  return free;
}

/** True when `candidate` should replace `best`: fewest copies added so far, then biggest area, then top-left first. */
function isBetterCandidate(candidate, best) {
  if (!best || candidate.copies < best.copies) return true;
  if (candidate.copies !== best.copies) return false;
  if (candidate.area !== best.area) return candidate.area > best.area;
  return candidate.y < best.y || (candidate.y === best.y && candidate.x < best.x);
}

/** Best place for one more copy among all designs, orientations and free rectangles (or null when nothing fits). */
function bestNextPlacement(free, designs, addedCopies, gap) {
  let best = null;
  for (const design of designs) {
    const copies = addedCopies.get(design.id) || 0;
    for (const rotated of design.rotate && design.w !== design.h ? [false, true] : [false]) {
      const w = rotated ? design.h : design.w,
        h = rotated ? design.w : design.h;
      for (const f of free) {
        if (w + gap > f.w || h + gap > f.h) continue;
        const candidate = {design, rotated, w, h, area: w * h, copies, x: f.x, y: f.y};
        if (isBetterCandidate(candidate, best)) best = candidate;
      }
    }
  }
  return best;
}

/**
 * Greedy placement in the free space of the last page: each round adds the design copied the fewest times so far
 * that fits somewhere (the biggest one on a tie), so copies are spread out instead of repeating one design 15 times.
 * @returns {string[]} the design id of each added copy, in placement order
 */
function greedyPlacementOrder(free, designs, gap) {
  const order = [],
    addedCopies = new Map();
  while (order.length < MAX_COPIES) {
    const best = bestNextPlacement(free, designs, addedCopies, gap);
    if (!best) break;
    free = split(free, {x: best.x, y: best.y, w: best.w + gap, h: best.h + gap});
    order.push(best.design.id);
    addedCopies.set(best.design.id, (addedCopies.get(best.design.id) || 0) + 1);
  }
  return order;
}

/**
 * Re-plans the sheet with the first `k` greedy copies added. Valid only when the page count is unchanged, everything
 * is placed and the last page is fuller than before.
 */
function tryAdding(k, {settings, designs, order, pageCount, before}) {
  const plus = new Map();
  for (let i = 0; i < k; i++) plus.set(order[i], (plus.get(order[i]) || 0) + 1);
  const plan = planSheet({
    ...settings,
    designs: designs.map(d => ({...d, qty: Math.floor(d.qty) + (plus.get(d.id) || 0)}))
  });
  const after = plan.pages[plan.pages.length - 1].fill;
  const valid = plan.pages.length === pageCount && !plan.unplaced.length && after > before;
  return valid ? {plus, after} : null;
}

/**
 * @param settings same as planSheet: {pageW, pageH, margin, gap, designs:[{id, w, h, qty, rotate}]}
 * @returns null (nothing to propose) or {additions:[{id, count}], before, after, gain}: fill rate of the last
 *   page in %, before and after. The proposal is checked by re-planning the sheet: same page count, fuller page.
 */
export function proposeFill(settings) {
  const designs = settings.designs.filter(d => Math.floor(d.qty) > 0 && d.w > 0 && d.h > 0);
  if (!designs.length) return null;
  const plan = planSheet({...settings, designs});
  if (!plan.pages.length) return null;
  const lastPage = plan.pages[plan.pages.length - 1],
    before = lastPage.fill,
    order = greedyPlacementOrder(freeAfter(lastPage.items, settings), designs, settings.gap);
  if (!order.length) return null;

  // Binary search for the largest number of added copies that still gives a valid sheet.
  const context = {settings, designs, order, pageCount: plan.pages.length, before};
  let low = 0,
    high = order.length,
    bestCandidate = null;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2),
      candidate = tryAdding(mid, context);
    if (candidate) {
      low = mid;
      bestCandidate = candidate;
    } else high = mid - 1;
  }
  if (!bestCandidate) return null;
  const additions = [...bestCandidate.plus].map(([id, count]) => ({id, count}));
  return {additions, before, after: bestCandidate.after, gain: bestCandidate.after - before};
}

// « Remplir l'espace libre » : propose des copies de designs déjà présents dans les trous de la dernière page.
// Rien n'est appliqué ici : on calcule une proposition, la personne l'accepte ou non. Aucune dépendance au navigateur.
import {planSheet, split} from './multipack.js';

const MAX_COPIES = 200;

/** Zones libres d'une page (même convention que le placement : un design posé garde `gap` autour de lui). */
export function freeRects(items, pageW, pageH, margin, gap) {
  const A = pageW - 2 * margin,
    B = pageH - 2 * margin;
  let free = [{x: margin, y: margin, w: A + gap, h: B + gap}];
  for (const p of items) free = split(free, {x: p.x, y: p.y, w: p.w + gap, h: p.h + gap});
  return free.map(f => ({x: f.x, y: f.y, w: f.w - gap, h: f.h - gap})).filter(f => f.w > 0 && f.h > 0);
}

/**
 * @param o même chose que planSheet : {pageW, pageH, margin, gap, designs:[{id, w, h, qty, rotate}]}
 * @returns null (rien à proposer) ou {ajouts:[{id, count}], avant, apres, gain} : taux de remplissage de la dernière page en %, avant et après.
 *   La proposition est vérifiée en recalculant la feuille : même nombre de pages, dernière page plus remplie.
 */
export function proposeFill(o) {
  const {pageW, pageH, margin, gap} = o,
    designs = o.designs.filter(d => Math.floor(d.qty) > 0 && d.w > 0 && d.h > 0);
  if (!designs.length) return null;
  const plan = planSheet({...o, designs});
  if (!plan.pages.length) return null;
  const lastPage = plan.pages[plan.pages.length - 1],
    before = lastPage.fill;

  // Placement glouton : à chaque tour, le design le moins ajouté jusque-là qui entre quelque part (à égalité, le plus grand) : les copies sont réparties, pas 15 fois la même.
  let free = [{x: margin, y: margin, w: pageW - 2 * margin + gap, h: pageH - 2 * margin + gap}];
  for (const p of lastPage.items) free = split(free, {x: p.x, y: p.y, w: p.w + gap, h: p.h + gap});
  const placementOrder = [],
    addedCopies = new Map();
  while (placementOrder.length < MAX_COPIES) {
    let best = null;
    for (const d of designs)
      for (const rot of d.rotate && d.w !== d.h ? [false, true] : [false]) {
        const w = rot ? d.h : d.w,
          h = rot ? d.w : d.h,
          n = addedCopies.get(d.id) || 0;
        for (const f of free) {
          if (w + gap > f.w || h + gap > f.h) continue;
          const area = w * h,
            bestPlan =
              !best ||
              n < best.n ||
              (n === best.n &&
                (area > best.area ||
                  (area === best.area && (f.y < best.y || (f.y === best.y && f.x < best.x)))));
          if (bestPlan) best = {d, rot, w, h, area, n, x: f.x, y: f.y};
        }
      }
    if (!best) break;
    free = split(free, {x: best.x, y: best.y, w: best.w + gap, h: best.h + gap});
    placementOrder.push(best.d.id);
    addedCopies.set(best.d.id, (addedCopies.get(best.d.id) || 0) + 1);
  }
  if (!placementOrder.length) return null;

  // Vérification en recalculant la feuille avec k copies de plus ; on garde le plus grand k qui reste valide.
  const attempt = k => {
    const plus = new Map();
    for (let i = 0; i < k; i++) plus.set(placementOrder[i], (plus.get(placementOrder[i]) || 0) + 1);
    const p = planSheet({
      ...o,
      designs: designs.map(d => ({...d, qty: Math.floor(d.qty) + (plus.get(d.id) || 0)}))
    });
    const ok =
      p.pages.length === plan.pages.length && !p.unplaced.length && p.pages[p.pages.length - 1].fill > before;
    return ok ? {plus, after: p.pages[p.pages.length - 1].fill} : null;
  };
  let lo = 0,
    hi = placementOrder.length,
    bestCandidate = null;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2),
      r = attempt(mid);
    if (r) {
      lo = mid;
      bestCandidate = r;
    } else hi = mid - 1;
  }
  if (!bestCandidate) return null;
  const additions = [...bestCandidate.plus].map(([id, count]) => ({id, count}));
  return {additions, before, after: bestCandidate.after, gain: bestCandidate.after - before};
}

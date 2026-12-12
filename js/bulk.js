// Actions en lot sur plusieurs designs sélectionnés. Aucune image modifiée : on ne change que largeur, quantité et rotation.
export const MIN_WIDTH = 0.25,
  MAX_WIDTH = 40,
  MAX_QTY = 9999;

export const snapshot = entries =>
  entries.map(e => ({id: e.id, widthIn: e.widthIn, qty: e.qty, rotate: e.rotate}));
export function restore(entries, snap) {
  const byId = new Map(snap.map(s => [s.id, s]));
  for (const e of entries) {
    const s = byId.get(e.id);
    if (s) {
      e.widthIn = s.widthIn;
      e.qty = s.qty;
      e.rotate = s.rotate;
    }
  }
}
const selectedEntries = (entries, ids) => entries.filter(e => ids.has(e.id));

export function applyWidth(entries, ids, po) {
  if (!Number.isFinite(po)) return 0;
  const v = Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, po)) * 100) / 100,
    l = selectedEntries(entries, ids);
  for (const e of l) e.widthIn = v;
  return l.length;
}
export function applyQuantity(entries, ids, n) {
  if (!Number.isFinite(n)) return 0;
  const v = Math.min(MAX_QTY, Math.max(0, Math.round(n))),
    l = selectedEntries(entries, ids);
  for (const e of l) e.qty = v;
  return l.length;
}
/** Active la rotation 90° pour tous ; si tous l'ont déjà, la coupe pour tous. Renvoie la nouvelle valeur. */
export function applyRotation(entries, ids) {
  const l = selectedEntries(entries, ids),
    v = !l.every(e => e.rotate);
  for (const e of l) e.rotate = v;
  return v;
}
export function selectProblemEntries(entries, problemsOf) {
  return new Set(
    entries
      .filter(e => (problemsOf(e) || []).some(p => p.severity === 'bad' || p.severity === 'warn'))
      .map(e => e.id)
  );
}
/** Images à fond plein encore à détourer, une seule fois chacune. */
export function sourcesNeedingCutout(entries, ids) {
  const vu = new Set(),
    r = [];
  for (const e of selectedEntries(entries, ids))
    if (e.source.backgroundState() === 'opaque' && !vu.has(e.source.id)) {
      vu.add(e.source.id);
      r.push(e.source);
    }
  return r;
}
/** Annuler global : chaque action en lot empile sa propre façon de revenir en arrière. */
export class UndoStack {
  #l = [];
  get size() {
    return this.#l.length;
  }
  push(name, undoRemoval) {
    this.#l.push({name, undoRemoval});
    if (this.#l.length > 20) this.#l.shift();
  }
  last() {
    return this.#l.length ? this.#l.at(-1).name : null;
  }
  async undo() {
    const a = this.#l.pop();
    if (!a) return null;
    await a.undoRemoval();
    return a.name;
  }
}

// Actions en lot sur plusieurs designs sélectionnés. Aucune image modifiée : on ne change que largeur, quantité et rotation.
export const LARGEUR_MIN = 0.25,
  LARGEUR_MAX = 40,
  QTE_MAX = 9999;

export const instantane = entries =>
  entries.map(e => ({id: e.id, widthIn: e.widthIn, qty: e.qty, rotate: e.rotate}));
export function restaurer(entries, snap) {
  const par = new Map(snap.map(s => [s.id, s]));
  for (const e of entries) {
    const s = par.get(e.id);
    if (s) {
      e.widthIn = s.widthIn;
      e.qty = s.qty;
      e.rotate = s.rotate;
    }
  }
}
const choisis = (entries, ids) => entries.filter(e => ids.has(e.id));

export function appliquerLargeur(entries, ids, po) {
  if (!Number.isFinite(po)) return 0;
  const v = Math.round(Math.min(LARGEUR_MAX, Math.max(LARGEUR_MIN, po)) * 100) / 100,
    l = choisis(entries, ids);
  for (const e of l) e.widthIn = v;
  return l.length;
}
export function appliquerQuantite(entries, ids, n) {
  if (!Number.isFinite(n)) return 0;
  const v = Math.min(QTE_MAX, Math.max(0, Math.round(n))),
    l = choisis(entries, ids);
  for (const e of l) e.qty = v;
  return l.length;
}
/** Active la rotation 90° pour tous ; si tous l'ont déjà, la coupe pour tous. Renvoie la nouvelle valeur. */
export function appliquerRotation(entries, ids) {
  const l = choisis(entries, ids),
    v = !l.every(e => e.rotate);
  for (const e of l) e.rotate = v;
  return v;
}
export function selectionnerProblemes(entries, problemesDe) {
  return new Set(
    entries
      .filter(e => (problemesDe(e) || []).some(p => p.gravite === 'bad' || p.gravite === 'warn'))
      .map(e => e.id)
  );
}
/** Images à fond plein encore à détourer, une seule fois chacune. */
export function sourcesADetourer(entries, ids) {
  const vu = new Set(),
    r = [];
  for (const e of choisis(entries, ids))
    if (e.source.fondEtat() === 'opaque' && !vu.has(e.source.id)) {
      vu.add(e.source.id);
      r.push(e.source);
    }
  return r;
}
/** Annuler global : chaque action en lot empile sa propre façon de revenir en arrière. */
export class PileAnnuler {
  #l = [];
  get taille() {
    return this.#l.length;
  }
  empiler(nom, defaire) {
    this.#l.push({nom, defaire});
    if (this.#l.length > 20) this.#l.shift();
  }
  dernier() {
    return this.#l.length ? this.#l.at(-1).nom : null;
  }
  async annuler() {
    const a = this.#l.pop();
    if (!a) return null;
    await a.defaire();
    return a.nom;
  }
}

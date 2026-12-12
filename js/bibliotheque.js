// Versions, copies et modèles de projet, gardés sur l'appareil (IndexedDB). Rien n'est envoyé nulle part.
import {readProject} from './project.js';

export const MAX_VERSIONS = 10;
export const TYPES = {version: 'Version', copie: 'Copie', modele: 'Modèle'};

export const nomVersion = (d = new Date()) =>
  'Version du ' +
  d.toLocaleDateString('fr-CA', {day: 'numeric', month: 'short'}) +
  ' à ' +
  d.toLocaleTimeString('fr-CA', {hour: '2-digit', minute: '2-digit'});
/** « X (copie) », puis « X (copie 2) »… : jamais un nom déjà pris. */
export function nomCopie(nom, existants) {
  const base =
      String(nom || '')
        .trim()
        .replace(/ \(copie( \d+)?\)$/, '') || 'Projet',
    pris = new Set(existants);
  let n = 1,
    c = base + ' (copie)';
  while (pris.has(c)) c = base + ' (copie ' + ++n + ')';
  return c;
}
/** Identifiants des versions à supprimer : seules les MAX_VERSIONS plus récentes restent. Copies et modèles ne sont jamais touchés. */
export const aElaguer = metas =>
  metas
    .filter(m => m.type === 'version')
    .sort((a, b) => b.date - a.date)
    .slice(MAX_VERSIONS)
    .map(m => m.id);

const metaValide = m =>
  m && typeof m.id === 'string' && typeof m.nom === 'string' && m.type in TYPES && typeof m.date === 'number';

/** `store` : {put, get, del, all} sur les magasins « library » (données complètes) et « libmeta » (fiches légères pour la liste). */
export class Bibliotheque {
  constructor(store) {
    this.store = store;
  }
  async enregistrer({type, nom, project, records, now = Date.now()}) {
    const id = type[0] + now.toString(36) + Math.random().toString(36).slice(2, 7);
    const meta = {
      id,
      type,
      nom,
      date: now,
      nbDesigns: project.entries.length,
      octets: records.reduce((t, r) => t + (r.blob ? r.blob.size : 0), 0)
    };
    await this.store.put('library', id, {id, project, records});
    await this.store.put('libmeta', id, meta);
    if (type === 'version') for (const v of aElaguer(await this.lister())) await this.supprimer(v);
    return meta;
  }
  async lister() {
    return (await this.store.all('libmeta')).filter(metaValide).sort((a, b) => b.date - a.date);
  }
  /** {project, records} prêts à être repris, ou null (introuvable ou abîmé). */
  async ouvrir(id) {
    const e = await this.store.get('library', id);
    if (!e) return null;
    const project = readProject(e.project);
    return project && Array.isArray(e.records) ? {project, records: e.records} : null;
  }
  async supprimer(id) {
    await this.store.del('library', id);
    await this.store.del('libmeta', id);
  }
}

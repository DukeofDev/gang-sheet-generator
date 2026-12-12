// Versions, copies et modèles de projet, gardés sur l'appareil (IndexedDB). Rien n'est envoyé nulle part.
import {t, dateLocale} from './i18n.js';
import {readProject} from './project.js';
import {upgradeLibraryMeta} from './legacy.js';

export const MAX_VERSIONS = 10;
export const TYPES = {
  version: t('library.typeVersion'),
  copy: t('library.typeCopy'),
  template: t('library.typeTemplate')
};

export const versionName = (d = new Date()) =>
  t('library.versionOn', {
    date: d.toLocaleDateString(dateLocale(), {day: 'numeric', month: 'short'}),
    time: d.toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'})
  });
/** « X (copie) », puis « X (copie 2) »… : jamais un nom déjà pris. */
export function copyName(name, existingNames) {
  const base =
      String(name || '')
        .trim()
        .replace(/ \((copie|copy)( \d+)?\)$/, '') || t('project.defaultName'),
    taken = new Set(existingNames);
  let n = 1,
    c = t('library.copyOf', {name: base});
  while (taken.has(c)) c = t('library.copyOfN', {name: base, n: ++n});
  return c;
}
/** Identifiants des versions à supprimer : seules les MAX_VERSIONS plus récentes restent. Copies et modèles ne sont jamais touchés. */
export const versionsToPrune = metaList =>
  metaList
    .filter(m => m.type === 'version')
    .sort((a, b) => b.date - a.date)
    .slice(MAX_VERSIONS)
    .map(m => m.id);

const isValidMeta = m =>
  m &&
  typeof m.id === 'string' &&
  typeof m.name === 'string' &&
  m.type in TYPES &&
  typeof m.date === 'number';

/** `store` : {put, get, del, all} sur les magasins « library » (données complètes) et « libmeta » (fiches légères pour la liste). */
export class Library {
  constructor(store) {
    this.store = store;
  }
  async save({type, name, project, records, now = Date.now()}) {
    const id = type[0] + now.toString(36) + Math.random().toString(36).slice(2, 7);
    const meta = {
      id,
      type,
      name,
      date: now,
      designCount: project.entries.length,
      bytes: records.reduce((sum, r) => sum + (r.blob ? r.blob.size : 0), 0)
    };
    await this.store.put('library', id, {id, project, records});
    await this.store.put('libmeta', id, meta);
    if (type === 'version') for (const v of versionsToPrune(await this.list())) await this.remove(v);
    return meta;
  }
  async list() {
    return (await this.store.all('libmeta'))
      .map(upgradeLibraryMeta)
      .filter(isValidMeta)
      .sort((a, b) => b.date - a.date);
  }
  /** {project, records} prêts à être repris, ou null (introuvable ou abîmé). */
  async open(id) {
    const e = await this.store.get('library', id);
    if (!e) return null;
    const project = readProject(e.project);
    return project && Array.isArray(e.records) ? {project, records: e.records} : null;
  }
  async remove(id) {
    await this.store.del('library', id);
    await this.store.del('libmeta', id);
  }
}

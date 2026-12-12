// Sauvegarde automatique du projet : mise en forme des enregistrements et écriture ciblée.
// Rien ne quitte l'appareil : le stockage est l'IndexedDB du navigateur (voir idb.js).
import {rleEncode} from './maskrle.js';
import {upgradeProjectRecord} from './legacy.js';

export const SCHEMA = 1;

/** Réglages d'une image (sans les gros objets calculés). Le fichier d'origine est gardé tel quel. */
export function packSource(s) {
  return {
    id: s.id,
    name: s.name,
    kind: s.kind,
    blob: s.blob,
    rmbg: !!s.rmbg,
    tol: s.tol,
    shrink: s.shrink,
    contig: !!s.contig,
    trim: !!s.trim,
    feather: s.feather,
    fixAlphaThreshold: !!s.fixAlphaThreshold,
    fixDust: !!s.fixDust,
    fixDenoise: s.fixDenoise || 0,
    fixSharpen: s.fixSharpen || 0,
    useSvg: !!s.useSvg,
    vectorOptions: {...s.vectorOptions},
    maskRuns: s.mask ? rleEncode(s.mask) : null,
    manual: s.manual || 0,
    traced: s.traced ? {...s.traced} : null
  };
}

export function packProject({settings, entries}) {
  return {
    schema: SCHEMA,
    savedAt: Date.now(),
    settings: {...settings},
    entries: entries.map(e => ({
      id: e.id,
      sourceId: e.source.id,
      name: e.name,
      widthIn: e.widthIn,
      qty: e.qty,
      rotate: !!e.rotate,
      heightScale: e.heightScale > 0 ? e.heightScale : 1,
      linked: e.linked !== false
    }))
  };
}

const str = v => (typeof v === 'string' ? v : undefined);
/** Relit un enregistrement : null s'il est d'une autre version ou abîmé, sinon valeurs remises dans des limites sûres. */
export function readProject(stored) {
  const rec = upgradeProjectRecord(stored);
  if (!rec || rec.schema !== SCHEMA || !Array.isArray(rec.entries)) return null;
  const s = rec.settings || {};
  const settings = {
    sheet: str(s.sheet),
    cw: str(s.cw),
    ch: str(s.ch),
    margin: str(s.margin),
    gap: str(s.gap),
    pack: str(s.pack),
    bg: str(s.bg),
    outline: str(s.outline),
    outlineColor: str(s.outlineColor),
    cutLines: typeof s.cutLines === 'boolean' ? s.cutLines : undefined,
    placement: s.placement === 'contour' || s.placement === 'rect' ? s.placement : undefined,
    mirror: typeof s.mirror === 'boolean' ? s.mirror : undefined,
    outputs: Array.isArray(s.outputs) ? s.outputs.filter(x => ['psd', 'png', 'pdf'].includes(x)) : undefined
  };
  for (const k of Object.keys(settings)) if (settings[k] === undefined) delete settings[k];
  const entries = rec.entries.map(e => ({
    id: e.id,
    sourceId: e.sourceId,
    name: String(e.name ?? 'design'),
    widthIn: e.widthIn > 0 ? +e.widthIn : 2,
    qty: Math.max(0, Math.floor(+e.qty) || 0),
    rotate: !!e.rotate,
    heightScale: e.heightScale >= 0.2 && e.heightScale <= 5 ? +e.heightScale : 1,
    linked: e.linked !== false
  }));
  return {savedAt: rec.savedAt || 0, settings, entries};
}

/** Écrit au bon moment, et seulement ce qui a changé. `store` : {put, get, del, clear, all}. */
export class Autosaver {
  constructor(store, {getProject, getSource, delay = 0, onStatus = () => {}}) {
    Object.assign(this, {store, getProject, getSource, delay, onStatus});
    this.dirty = new Set();
    this.removed = new Set();
    this.projectDirty = false;
    this.timer = 0;
    this.paused = false; // vrai tant qu'on n'a pas choisi entre reprendre et repartir à zéro
  }
  schedule() {
    if (this.delay > 0 && !this.paused) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flush(), this.delay);
    }
  }
  markSource(id) {
    this.removed.delete(id);
    this.dirty.add(id);
    this.schedule();
  }
  markProject() {
    this.projectDirty = true;
    this.schedule();
  }
  removeSource(id) {
    this.dirty.delete(id);
    this.removed.add(id);
    this.schedule();
  }

  async flush() {
    clearTimeout(this.timer);
    if (this.paused) return {ok: true, paused: true};
    try {
      for (const id of [...this.dirty]) {
        const s = this.getSource(id);
        if (s) await this.store.put('sources', id, packSource(s));
        this.dirty.delete(id);
      }
      for (const id of [...this.removed]) {
        await this.store.del('sources', id);
        this.removed.delete(id);
      }
      if (this.projectDirty) {
        await this.store.put('project', 'current', packProject(this.getProject()));
        this.projectDirty = false;
      }
      this.onStatus({ok: true});
      return {ok: true};
    } catch (e) {
      const r = {ok: false, error: String((e && e.message) || e)};
      this.onStatus(r);
      return r;
    }
  }

  /** Projet enregistré : {project, sources} ou null. */
  async load() {
    const project = readProject(await this.store.get('project', 'current'));
    if (!project) return null;
    const need = new Set(project.entries.map(e => e.sourceId));
    return {project, sources: (await this.store.all('sources')).filter(s => need.has(s.id))};
  }
  async clear() {
    clearTimeout(this.timer);
    this.dirty.clear();
    this.removed.clear();
    this.projectDirty = false;
    await this.store.clear();
  }
}

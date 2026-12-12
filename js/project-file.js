// Projet en un seul fichier (.gangsheet = un ZIP) : projet.json + les images d'origine. Rien ne passe par un serveur.
import {readProject} from './project.js';
import {upgradeSourceRecord, LEGACY_PROJECT_FILE_NAME, LEGACY_PROJECT_FORMAT} from './legacy.js';

export const FORMAT = 'gang-sheet-project',
  PROJECT_FILE_NAME = 'project.json',
  VERSION = 1;
const MIMES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml'
};
const TYPES = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg'};
const ext = name => ((/\.([a-z0-9]+)$/i.exec(name || '') || [])[1] || 'bin').toLowerCase();

/** @param project résultat de packProject ; records : résultats de packSource (avec leur Blob). @returns fichiers prêts pour buildZip. */
export async function packProjectFile({project, records}) {
  const files = [],
    sources = [];
  for (const r of records) {
    const {blob, maskRuns, ...rest} = r,
      file = 'images/' + r.id + '.' + (TYPES[r.blob && r.blob.type] || ext(r.name));
    sources.push({...rest, maskRuns: maskRuns ? Array.from(maskRuns) : null, file});
    files.push({name: file, data: blob});
  }
  const json = JSON.stringify({format: FORMAT, version: VERSION, project, sources});
  return [{name: PROJECT_FILE_NAME, data: new TextEncoder().encode(json)}, ...files];
}

/** @param fichiers [{name, data: Uint8Array}] lus avec readZip. @returns {{project, records}} (même forme que la reprise automatique) ou lance une erreur lisible. */
export function unpackProjectFile(files) {
  const filesByName = new Map(files.map(f => [f.name, f.data])),
    raw = filesByName.get(PROJECT_FILE_NAME) || filesByName.get(LEGACY_PROJECT_FILE_NAME);
  if (!raw) throw new Error("Ce fichier n'est pas un projet Gang Sheet.");
  let doc;
  try {
    doc = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new Error('Fichier de projet abîmé (project.json illisible).');
  }
  if (!doc || (doc.format !== FORMAT && doc.format !== LEGACY_PROJECT_FORMAT))
    throw new Error("Ce fichier n'est pas un projet Gang Sheet.");
  if (!(doc.version <= VERSION))
    throw new Error(
      "Ce projet vient d'une version plus récente de l'outil (version " +
        doc.version +
        ") : mets l'outil à jour."
    );
  const project = readProject(doc.project);
  if (!project || !Array.isArray(doc.sources)) throw new Error('Fichier de projet abîmé.');
  if (!project.entries.length) throw new Error('Ce projet est vide : aucun design à reprendre.');
  const records = doc.sources.map(storedSource => {
    const s = upgradeSourceRecord(storedSource);
    if (!s || typeof s.id !== 'number' || !['raster', 'svg'].includes(s.kind) || typeof s.file !== 'string')
      throw new Error('Fichier de projet abîmé (une image est mal décrite).');
    const data = filesByName.get(s.file);
    if (!data) throw new Error('Image manquante dans le fichier : ' + String(s.name || s.file) + '.');
    const {file, ...rest} = s;
    return {
      ...rest,
      name: String(s.name || 'design'),
      blob: new Blob([data], {type: MIMES[ext(s.file)] || ''}),
      maskRuns: Array.isArray(s.maskRuns) ? Uint32Array.from(s.maskRuns) : null
    };
  });
  for (const e of project.entries)
    if (!records.some(r => r.id === e.sourceId))
      throw new Error('Image manquante dans le fichier : design « ' + e.name + ' ».');
  return {project, records};
}

// Projet en un seul fichier (.gangsheet = un ZIP) : projet.json + les images d'origine. Rien ne passe par un serveur.
import {readProject} from './project.js';

export const FORMAT = 'gang-sheet-projet',
  VERSION = 1;
const MIMES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml'
};
const TYPES = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg'};
const ext = nom => ((/\.([a-z0-9]+)$/i.exec(nom || '') || [])[1] || 'bin').toLowerCase();

/** @param project résultat de packProject ; records : résultats de packSource (avec leur Blob). @returns fichiers prêts pour buildZip. */
export async function empaqueter({project, records}) {
  const fichiers = [],
    sources = [];
  for (const r of records) {
    const {blob, maskRuns, ...reste} = r,
      fichier = 'images/' + r.id + '.' + (TYPES[r.blob && r.blob.type] || ext(r.name));
    sources.push({...reste, maskRuns: maskRuns ? Array.from(maskRuns) : null, fichier});
    fichiers.push({name: fichier, data: blob});
  }
  const json = JSON.stringify({format: FORMAT, version: VERSION, project, sources});
  return [{name: 'projet.json', data: new TextEncoder().encode(json)}, ...fichiers];
}

/** @param fichiers [{name, data: Uint8Array}] lus avec readZip. @returns {{project, records}} (même forme que la reprise automatique) ou lance une erreur lisible. */
export function deballer(fichiers) {
  const par = new Map(fichiers.map(f => [f.name, f.data])),
    brut = par.get('projet.json');
  if (!brut) throw new Error("Ce fichier n'est pas un projet Gang Sheet.");
  let doc;
  try {
    doc = JSON.parse(new TextDecoder().decode(brut));
  } catch {
    throw new Error('Fichier de projet abîmé (projet.json illisible).');
  }
  if (!doc || doc.format !== FORMAT) throw new Error("Ce fichier n'est pas un projet Gang Sheet.");
  if (!(doc.version <= VERSION))
    throw new Error(
      "Ce projet vient d'une version plus récente de l'outil (version " +
        doc.version +
        ") : mets l'outil à jour."
    );
  const project = readProject(doc.project);
  if (!project || !Array.isArray(doc.sources)) throw new Error('Fichier de projet abîmé.');
  if (!project.entries.length) throw new Error('Ce projet est vide : aucun design à reprendre.');
  const records = doc.sources.map(s => {
    if (
      !s ||
      typeof s.id !== 'number' ||
      !['raster', 'svg'].includes(s.kind) ||
      typeof s.fichier !== 'string'
    )
      throw new Error('Fichier de projet abîmé (une image est mal décrite).');
    const data = par.get(s.fichier);
    if (!data) throw new Error('Image manquante dans le fichier : ' + String(s.name || s.fichier) + '.');
    const {fichier, ...reste} = s;
    return {
      ...reste,
      name: String(s.name || 'design'),
      blob: new Blob([data], {type: MIMES[ext(s.fichier)] || ''}),
      maskRuns: Array.isArray(s.maskRuns) ? Uint32Array.from(s.maskRuns) : null
    };
  });
  for (const e of project.entries)
    if (!records.some(r => r.id === e.sourceId))
      throw new Error('Image manquante dans le fichier : design « ' + e.name + ' ».');
  return {project, records};
}

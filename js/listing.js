// Brouillon d'annonce (titre, description, tags) à partir de ce que contient vraiment le pack. À relire et adapter avant de publier.
import {fmt} from './units.js';

const pl = (n, s, p) => n + ' ' + (n > 1 ? p : s);
const MAX_LIGNES = 15;

/**
 * @param {{pack:string, mode:'sublimation'|'dtf', mirror:boolean, feuille:string, pages:number,
 *   designs:{nom:string, widthIn:number, vectoriel:boolean}[], options:{indiv:boolean,svg:boolean,png:boolean,psd:boolean,pdf:boolean}}} s
 */
export function listing(s) {
  const pack =
      String(s.pack || '')
        .replace(/\s+/g, ' ')
        .trim() || 'Pack de designs',
    n = s.designs.length,
    o = s.options,
    sub = s.mode !== 'dtf';
  const usage = sub ? 'Sublimation' : 'DTF gang sheet',
    fin = ' – ' + pl(n, 'design', 'designs') + ' PNG transparent 300 DPI – ' + usage;
  const titre =
    pack.length + fin.length > 140 ? pack.slice(0, 140 - fin.length - 1).trimEnd() + '…' + fin : pack + fin;

  const nv = s.designs.filter(d => d.vectoriel).length,
    L = [];
  L.push(
    'Pack numérique de ' +
      pl(n, 'design', 'designs') +
      ' prêts à imprimer (' +
      (sub ? 'sublimation' : 'DTF') +
      ').',
    '',
    'Ce que tu reçois :'
  );
  if (o.indiv) L.push('• ' + n + ' PNG transparent' + (n > 1 ? 's' : '') + ', 300 DPI');
  if (o.svg && nv) L.push('• ' + pl(nv, 'SVG vectoriel', 'SVG vectoriels'));
  if (o.png) L.push('• Gang sheets PNG');
  if (o.psd) L.push('• Gang sheets PSD (un calque par design)');
  if (o.pdf) L.push('• Gang sheets PDF à la taille exacte');
  if (o.png || o.psd || o.pdf)
    L.push('• Format de feuille : ' + s.feuille + ', ' + pl(s.pages, 'page', 'pages'));
  if (s.mirror) L.push('', 'Les fichiers sont en miroir, prêts pour la sublimation.');
  L.push('', 'Les designs :');
  for (const d of s.designs.slice(0, MAX_LIGNES)) L.push('• ' + d.nom + ' : ' + fmt(d.widthIn) + ' po');
  if (n > MAX_LIGNES) L.push('… et ' + (n - MAX_LIGNES) + ' autres');
  L.push(
    '',
    'Imprime à 100 %, sans « ajuster à la page ».',
    "Produit numérique : aucun produit physique n'est expédié."
  );
  const description = L.join('\n');

  const mots = (pack.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length >= 4 && w !== 'pack');
  const brut = [
    sub ? 'sublimation' : 'dtf',
    ...mots,
    'png transparent',
    'fichier numérique',
    'téléchargement',
    '300 dpi',
    'design imprimable',
    sub ? 'design mug' : 'gang sheet',
    't-shirt design',
    'impression',
    'pack de designs'
  ];
  const tags = [...new Set(brut.map(t => t.trim()).filter(t => t && t.length <= 20))].slice(0, 13);
  const texte = 'TITRE\n' + titre + '\n\nDESCRIPTION\n' + description + '\n\nTAGS\n' + tags.join(', ') + '\n';
  return {titre, description, tags, texte};
}

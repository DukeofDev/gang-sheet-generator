// Écran Export : contrôle avant export (lignes vertes/rouges) et liste du contenu du ZIP.
import {nomPng, nomSvg, nomGangsheet, nomMockup, nomListing} from './noms-fichiers.js';
import {MODES} from './prefs.js';

const pl = (n, un, plusieurs) => n + ' ' + (n > 1 ? plusieurs : un);

/**
 * @param {{designs:number, exemplaires:number, pages:number, aDetourer:number, dpiBas:number, tropGrands:number,
 *   mode:string, mirror:boolean, nomPack:string}} s
 * @returns {{id:string, ok:boolean, texte:string, ecran:'designs'|'feuille'|'export'}[]}
 */
export function checklist(s) {
  const mode = MODES[s.mode] || MODES.sublimation;
  const miroirOk = s.mirror === mode.mirror;
  return [
    {
      id: 'designs',
      ok: s.designs > 0 && s.exemplaires > 0,
      ecran: 'designs',
      texte:
        s.designs > 0 && s.exemplaires > 0
          ? pl(s.designs, 'design', 'designs') +
            ' · ' +
            pl(s.exemplaires, 'exemplaire', 'exemplaires') +
            ' · ' +
            pl(s.pages, 'page', 'pages')
          : 'Ajoute des designs et une quantité'
    },
    {
      id: 'detourage',
      ok: s.aDetourer === 0,
      ecran: 'designs',
      texte: s.aDetourer
        ? pl(s.aDetourer, 'image à détourer', 'images à détourer')
        : 'Tous les fonds sont prêts'
    },
    {
      id: 'dpi',
      ok: s.dpiBas === 0,
      ecran: 'designs',
      texte: s.dpiBas
        ? pl(s.dpiBas, 'design sous 200 DPI', 'designs sous 200 DPI')
        : 'Résolution suffisante (200 DPI et plus)'
    },
    {
      id: 'preflight',
      ok: !(s.preflight > 0),
      ecran: 'pack',
      texte:
        s.preflight > 0
          ? pl(s.preflight, "design à vérifier avant d'imprimer", "designs à vérifier avant d'imprimer")
          : "Aucun problème d'impression repéré"
    },
    {
      id: 'taille',
      ok: s.tropGrands === 0,
      ecran: 'feuille',
      texte: s.tropGrands
        ? pl(s.tropGrands, 'design plus grand que la feuille', 'designs plus grands que la feuille')
        : 'Tout rentre dans la feuille'
    },
    {
      id: 'miroir',
      ok: miroirOk,
      ecran: 'feuille',
      texte: miroirOk
        ? mode.mirror
          ? 'Miroir activé (' + mode.label + ')'
          : 'Pas de miroir (' + mode.label + ')'
        : mode.mirror
          ? 'Active le miroir : requis en ' + mode.label
          : 'Le miroir est activé : inutile en ' + mode.label
    },
    {
      id: 'nom',
      ok: !!String(s.nomPack || '').trim(),
      ecran: 'export',
      texte: String(s.nomPack || '').trim()
        ? 'Nom du pack : ' + String(s.nomPack).trim()
        : 'Donne un nom à ton pack'
    }
  ];
}

/**
 * Fichiers du ZIP, dans l'ordre où ils y sont écrits.
 * @param {{pack:string, feuille:string, pages:number, mirror:boolean, designs:{nom:string, widthIn:number, vectoriel:boolean, numero?:number}[],
 *   options:{indiv:boolean, svg:boolean, png:boolean, psd:boolean, pdf:boolean}}} s
 */
export function contenuZip(s) {
  const out = [],
    o = s.options;
  if (o.indiv)
    s.designs.forEach((d, i) =>
      out.push({nom: nomPng(s.pack, d.numero || i + 1, d.widthIn, 300, s.mirror), type: 'png'})
    );
  if (o.svg)
    s.designs.forEach((d, i) => {
      if (d.vectoriel) out.push({nom: nomSvg(s.pack, d.numero || i + 1, d.widthIn), type: 'svg'});
    });
  for (let n = 1; n <= s.pages; n++)
    for (const k of ['png', 'psd', 'pdf'])
      if (o[k]) out.push({nom: nomGangsheet(s.pack, s.feuille, n, k, s.mirror), type: k});
  if (o.mock) {
    out.push(
      {nom: nomMockup(s.pack, 'couverture'), type: 'jpg'},
      {nom: nomMockup(s.pack, 'tshirt'), type: 'jpg'},
      {nom: nomMockup(s.pack, 'mug'), type: 'jpg'},
      {nom: nomListing(s.pack), type: 'txt'}
    );
  }
  return out;
}

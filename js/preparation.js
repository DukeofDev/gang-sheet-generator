// Écran Export : contrôle avant export (lignes vertes/rouges) et liste du contenu du ZIP.
import {pngFileName, svgFileName, sheetFileName, mockupFileName, listingFileName} from './file-names.js';
import {MODES} from './prefs.js';

const pl = (n, single, pluralForm) => n + ' ' + (n > 1 ? pluralForm : single);

/**
 * @param {{designs:number, exemplaires:number, pages:number, aDetourer:number, dpiBas:number, tropGrands:number,
 *   mode:string, mirror:boolean, nomPack:string}} s
 * @returns {{id:string, ok:boolean, texte:string, ecran:'designs'|'feuille'|'export'}[]}
 */
export function checklist(s) {
  const mode = MODES[s.mode] || MODES.sublimation;
  const mirrorMatches = s.mirror === mode.mirror;
  return [
    {
      id: 'designs',
      ok: s.designs > 0 && s.copies > 0,
      screen: 'designs',
      text:
        s.designs > 0 && s.copies > 0
          ? pl(s.designs, 'design', 'designs') +
            ' · ' +
            pl(s.copies, 'exemplaire', 'exemplaires') +
            ' · ' +
            pl(s.pages, 'page', 'pages')
          : 'Ajoute des designs et une quantité'
    },
    {
      id: 'detourage',
      ok: s.needsCutout === 0,
      screen: 'designs',
      text: s.needsCutout
        ? pl(s.needsCutout, 'image à détourer', 'images à détourer')
        : 'Tous les fonds sont prêts'
    },
    {
      id: 'dpi',
      ok: s.lowDpi === 0,
      screen: 'designs',
      text: s.lowDpi
        ? pl(s.lowDpi, 'design sous 200 DPI', 'designs sous 200 DPI')
        : 'Résolution suffisante (200 DPI et plus)'
    },
    {
      id: 'preflight',
      ok: !(s.preflight > 0),
      screen: 'pack',
      text:
        s.preflight > 0
          ? pl(s.preflight, "design à vérifier avant d'imprimer", "designs à vérifier avant d'imprimer")
          : "Aucun problème d'impression repéré"
    },
    {
      id: 'taille',
      ok: s.tooLarge === 0,
      screen: 'sheet',
      text: s.tooLarge
        ? pl(s.tooLarge, 'design plus grand que la feuille', 'designs plus grands que la feuille')
        : 'Tout rentre dans la feuille'
    },
    {
      id: 'miroir',
      ok: mirrorMatches,
      screen: 'sheet',
      text: mirrorMatches
        ? mode.mirror
          ? 'Miroir activé (' + mode.label + ')'
          : 'Pas de miroir (' + mode.label + ')'
        : mode.mirror
          ? 'Active le miroir : requis en ' + mode.label
          : 'Le miroir est activé : inutile en ' + mode.label
    },
    {
      id: 'nom',
      ok: !!String(s.packName || '').trim(),
      screen: 'export',
      text: String(s.packName || '').trim()
        ? 'Nom du pack : ' + String(s.packName).trim()
        : 'Donne un nom à ton pack'
    }
  ];
}

/**
 * Fichiers du ZIP, dans l'ordre où ils y sont écrits.
 * @param {{pack:string, feuille:string, pages:number, mirror:boolean, designs:{nom:string, widthIn:number, vectoriel:boolean, numero?:number}[],
 *   options:{indiv:boolean, svg:boolean, png:boolean, psd:boolean, pdf:boolean}}} s
 */
export function zipContents(s) {
  const out = [],
    o = s.options;
  if (o.indiv)
    s.designs.forEach((d, i) =>
      out.push({name: pngFileName(s.pack, d.numero || i + 1, d.widthIn, 300, s.mirror), type: 'png'})
    );
  if (o.svg)
    s.designs.forEach((d, i) => {
      if (d.vector) out.push({name: svgFileName(s.pack, d.numero || i + 1, d.widthIn), type: 'svg'});
    });
  for (let n = 1; n <= s.pages; n++)
    for (const k of ['png', 'psd', 'pdf'])
      if (o[k]) out.push({name: sheetFileName(s.pack, s.sheet, n, k, s.mirror), type: k});
  if (o.mock) {
    out.push(
      {name: mockupFileName(s.pack, 'couverture'), type: 'jpg'},
      {name: mockupFileName(s.pack, 'tshirt'), type: 'jpg'},
      {name: mockupFileName(s.pack, 'mug'), type: 'jpg'},
      {name: listingFileName(s.pack), type: 'txt'}
    );
  }
  return out;
}

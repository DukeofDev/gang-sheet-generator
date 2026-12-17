// Export screen: the pre-export checklist (green / red rows) and the list of files in the ZIP.
import {t} from './i18n.js';
import {pngFileName, svgFileName, sheetFileName, mockupFileName, listingFileName} from './file-names.js';
import {MODES} from './prefs.js';

/** Text of the "mirror" check: does the mirror setting match what the print mode needs? */
function mirrorCheckText(matches, mode) {
  const keys = matches
    ? {true: 'preparation.mirrorOn', false: 'preparation.noMirror'}
    : {true: 'preparation.enableMirror', false: 'preparation.mirrorUseless'};
  return t(keys[mode.mirror], {label: mode.label});
}
/**
 * @param {{designs:number, copies:number, pages:number, needsCutout:number, lowDpi:number, tooLarge:number,
 *   preflight?:number, mode:string, mirror:boolean, packName:string}} s
 * @returns {{id:string, ok:boolean, text:string, screen:'designs'|'pack'|'sheet'|'export'}[]}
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
          ? t('count.designs', {count: s.designs}) +
            ' · ' +
            t('count.copiesOnSheet', {count: s.copies}) +
            ' · ' +
            t('count.pages', {count: s.pages})
          : t('preparation.addDesignsAndQuantity')
    },
    {
      id: 'cutout',
      ok: s.needsCutout === 0,
      screen: 'designs',
      text: s.needsCutout
        ? t('count.imagesToCutOut', {count: s.needsCutout})
        : t('preparation.allBackgroundsReady')
    },
    {
      id: 'dpi',
      ok: s.lowDpi === 0,
      screen: 'designs',
      text: s.lowDpi ? t('count.designsUnder200', {count: s.lowDpi}) : t('preparation.resolutionOk')
    },
    {
      id: 'preflight',
      ok: !(s.preflight > 0),
      screen: 'pack',
      text:
        s.preflight > 0 ? t('count.designsToCheck', {count: s.preflight}) : t('preparation.noPrintProblem')
    },
    {
      id: 'size',
      ok: s.tooLarge === 0,
      screen: 'sheet',
      text: s.tooLarge ? t('count.designsTooLarge', {count: s.tooLarge}) : t('preparation.everythingFits')
    },
    {
      id: 'mirror',
      ok: mirrorMatches,
      screen: 'sheet',
      text: mirrorCheckText(mirrorMatches, mode)
    },
    {
      id: 'name',
      ok: !!String(s.packName || '').trim(),
      screen: 'export',
      text: String(s.packName || '').trim()
        ? t('preparation.packName', {name: String(s.packName).trim()})
        : t('preparation.nameYourPack')
    }
  ];
}

/**
 * Files of the ZIP, in the order they are written.
 * @param {{pack:string, sheet:string, pages:number, mirror:boolean,
 *   designs:{widthIn:number, vector:boolean, position?:number}[],
 *   options:{indiv:boolean, svg:boolean, png:boolean, psd:boolean, pdf:boolean, mock:boolean}}} s
 */
export function zipContents(s) {
  const out = [],
    o = s.options;
  if (o.indiv)
    s.designs.forEach((d, i) =>
      out.push({name: pngFileName(s.pack, d.position || i + 1, d.widthIn, 300, s.mirror), type: 'png'})
    );
  if (o.svg)
    s.designs.forEach((d, i) => {
      if (d.vector) out.push({name: svgFileName(s.pack, d.position || i + 1, d.widthIn), type: 'svg'});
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

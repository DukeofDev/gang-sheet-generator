// Brouillon d'annonce (titre, description, tags) à partir de ce que contient vraiment le pack. À relire et adapter avant de publier.
import {t} from './i18n.js';
import {inch} from './units.js';

const MAX_LISTED_LINES = 15;

/**
 * @param {{pack:string, mode:'sublimation'|'dtf', mirror:boolean, feuille:string, pages:number,
 *   designs:{nom:string, widthIn:number, vectoriel:boolean}[], options:{indiv:boolean,svg:boolean,png:boolean,psd:boolean,pdf:boolean}}} s
 */
export function listing(s) {
  const pack =
      String(s.pack || '')
        .replace(/\s+/g, ' ')
        .trim() || t('listing.defaultPackName'),
    n = s.designs.length,
    o = s.options,
    sub = s.mode !== 'dtf';
  const usage = sub ? 'Sublimation' : 'DTF gang sheet',
    suffix = t('listing.titleSuffix', {designs: t('count.designs', {count: n}), usage});
  const title =
    pack.length + suffix.length > 140
      ? pack.slice(0, 140 - suffix.length - 1).trimEnd() + '…' + suffix
      : pack + suffix;

  const nv = s.designs.filter(d => d.vector).length,
    L = [];
  L.push(
    t('listing.intro', {designs: t('count.designs', {count: n}), usage: sub ? 'sublimation' : 'DTF'}),
    '',
    t('listing.whatYouGet')
  );
  if (o.indiv) L.push(t('count.individualPngs', {count: n}));
  if (o.svg && nv) L.push('• ' + t('count.vectorSvgs', {count: nv}));
  if (o.png) L.push(t('listing.pngSheets'));
  if (o.psd) L.push(t('listing.psdSheets'));
  if (o.pdf) L.push(t('listing.pdfSheets'));
  if (o.png || o.psd || o.pdf)
    L.push(t('listing.sheetFormat', {sheet: s.sheet, pages: t('count.pages', {count: s.pages})}));
  if (s.mirror) L.push('', t('listing.mirrored'));
  L.push('', t('listing.theDesigns'));
  for (const d of s.designs.slice(0, MAX_LISTED_LINES)) L.push('• ' + d.name + ' : ' + inch(d.widthIn));
  if (n > MAX_LISTED_LINES) L.push(t('listing.andOthers', {others: n - MAX_LISTED_LINES}));
  L.push('', t('listing.printAt100'), t('listing.digitalProduct'));
  const description = L.join('\n');

  const words = (pack.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(
    w => w.length >= 4 && w !== 'pack'
  );
  const raw = [
    sub ? 'sublimation' : 'dtf',
    ...words,
    t('listing.tagTransparentPng'),
    t('listing.digitalFile'),
    t('listing.download'),
    '300 dpi',
    t('listing.printableDesign'),
    sub ? t('listing.tagMugDesign') : 'gang sheet',
    't-shirt design',
    t('listing.tagPrinting'),
    t('listing.designPack')
  ];
  const tags = [...new Set(raw.map(tag => tag.trim()).filter(tag => tag && tag.length <= 20))].slice(0, 13);
  const text = t('listing.textFile', {title, description, tags: tags.join(', ')});
  return {title, description, tags, text};
}

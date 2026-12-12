// Listing draft (title, description, tags) built from what the pack really contains. To be reviewed before publishing.
import {t} from './i18n.js';
import {inch} from './units.js';

const MAX_LISTED_LINES = 15;

/** Pack name with spaces collapsed, or the default name. */
function cleanPackName(raw) {
  return (
    String(raw || '')
      .replace(/\s+/g, ' ')
      .trim() || t('listing.defaultPackName')
  );
}

/** Pack name + suffix, the name being shortened with an ellipsis so the title stays within 140 characters. */
function buildTitle(pack, suffix) {
  if (pack.length + suffix.length <= 140) return pack + suffix;
  return pack.slice(0, 140 - suffix.length - 1).trimEnd() + '…' + suffix;
}

/** Description lines: what is in the pack, the first designs with their width, and the printing notes. */
function buildDescription(s, isSublimation) {
  const count = s.designs.length,
    options = s.options,
    vectorCount = s.designs.filter(d => d.vector).length,
    lines = [
      t('listing.intro', {
        designs: t('count.designs', {count}),
        usage: isSublimation ? 'sublimation' : 'DTF'
      }),
      '',
      t('listing.whatYouGet')
    ];
  if (options.indiv) lines.push(t('count.individualPngs', {count}));
  if (options.svg && vectorCount) lines.push('• ' + t('count.vectorSvgs', {count: vectorCount}));
  if (options.png) lines.push(t('listing.pngSheets'));
  if (options.psd) lines.push(t('listing.psdSheets'));
  if (options.pdf) lines.push(t('listing.pdfSheets'));
  if (options.png || options.psd || options.pdf)
    lines.push(t('listing.sheetFormat', {sheet: s.sheet, pages: t('count.pages', {count: s.pages})}));
  if (s.mirror) lines.push('', t('listing.mirrored'));
  lines.push('', t('listing.theDesigns'));
  for (const d of s.designs.slice(0, MAX_LISTED_LINES)) lines.push('• ' + d.name + ' : ' + inch(d.widthIn));
  if (count > MAX_LISTED_LINES) lines.push(t('listing.andOthers', {others: count - MAX_LISTED_LINES}));
  lines.push('', t('listing.printAt100'), t('listing.digitalProduct'));
  return lines.join('\n');
}

/** Up to 13 distinct tags of at most 20 characters: print mode, words of the pack name, then generic tags. */
function buildTags(pack, isSublimation) {
  const words = (pack.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(
      w => w.length >= 4 && w !== 'pack'
    ),
    raw = [
      isSublimation ? 'sublimation' : 'dtf',
      ...words,
      t('listing.tagTransparentPng'),
      t('listing.digitalFile'),
      t('listing.download'),
      '300 dpi',
      t('listing.printableDesign'),
      isSublimation ? t('listing.tagMugDesign') : 'gang sheet',
      't-shirt design',
      t('listing.tagPrinting'),
      t('listing.designPack')
    ];
  return [...new Set(raw.map(tag => tag.trim()).filter(tag => tag && tag.length <= 20))].slice(0, 13);
}

/**
 * @param {{pack:string, mode:'sublimation'|'dtf', mirror:boolean, sheet:string, pages:number,
 *   designs:{name:string, widthIn:number, vector:boolean}[],
 *   options:{indiv:boolean, svg:boolean, png:boolean, psd:boolean, pdf:boolean}}} s
 * @returns {{title:string, description:string, tags:string[], text:string}}
 */
export function listing(s) {
  const pack = cleanPackName(s.pack),
    isSublimation = s.mode !== 'dtf',
    usage = isSublimation ? 'Sublimation' : 'DTF gang sheet',
    suffix = t('listing.titleSuffix', {designs: t('count.designs', {count: s.designs.length}), usage}),
    title = buildTitle(pack, suffix),
    description = buildDescription(s, isSublimation),
    tags = buildTags(pack, isSublimation),
    text = t('listing.textFile', {title, description, tags: tags.join(', ')});
  return {title, description, tags, text};
}

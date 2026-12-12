// "To fix" list: the problems of one design, sorted from the most serious to the lightest.
import {t} from './i18n.js';
import {effectiveDpi, maxInches, dpiLevel} from './dpi.js';
import {fmt, inch} from './units.js';

const SEVERITY_ORDER = {bad: 0, warn: 1, info: 2};

/** Duplicate checks: exact copy of another design (bad) or a near copy (warning). */
function duplicateProblems(i) {
  if (i.exactDuplicateOf)
    return [
      {
        code: 'duplicate',
        severity: 'bad',
        text: t('problems.identicalTo', {name: i.exactDuplicateOf}),
        action: 'remove'
      }
    ];
  if (i.nearDuplicateOf)
    return [
      {
        code: 'near-duplicate',
        severity: 'warn',
        text: t('problems.veryCloseTo', {name: i.nearDuplicateOf}),
        action: 'remove'
      }
    ];
  return [];
}

/** Resolution check for raster designs: too blurry (bad) or only medium (warning) at the chosen width. */
function resolutionProblems(i) {
  if (i.kind === 'svg' || !Number.isFinite(i.srcPx) || !(i.widthIn > 0)) return [];
  const dpi = effectiveDpi(i.srcPx, i.widthIn),
    level = dpiLevel(dpi);
  if (level === 'bad')
    return [
      {
        code: 'dpi-low',
        severity: 'bad',
        text: t('problems.dpiTooBlurry', {dpi, width: fmt(i.widthIn), max: fmt(maxInches(i.srcPx))}),
        action: 'shrink'
      }
    ];
  if (level === 'warn')
    return [
      {
        code: 'dpi-medium',
        severity: 'warn',
        text: t('problems.dpiMedium', {dpi, max: inch(maxInches(i.srcPx))}),
        action: 'shrink'
      }
    ];
  return [];
}

/** The design is larger than the sheet, even rotated. */
function sheetSizeProblems(i) {
  if (!i.sheet || !i.heightIn) return [];
  const {w, h} = i.sheet,
    width = i.widthIn,
    height = i.heightIn;
  if ((width <= w && height <= h) || (width <= h && height <= w)) return [];
  return [
    {
      code: 'too-large',
      severity: 'bad',
      text: t('problems.largerThanSheet', {width: fmt(width), height: fmt(height)}),
      action: 'fitToSheet'
    }
  ];
}

/** Print-preflight findings (semi-transparent pixels, stray dust, white on white, thin lines). */
function preflightProblems(i) {
  const f = i.kind !== 'svg' && i.preflight;
  if (!f) return [];
  const applied = i.applied || {},
    pct = v => Math.round(v * 100) + ' %',
    found = [];
  if (f.semiRatio > 0.12 && !applied.threshold)
    found.push({
      code: 'semi-transparent',
      severity: 'warn',
      text: t('problems.semiTransparent', {pct: pct(f.semiRatio)}),
      action: 'threshold'
    });
  if (f.isolated >= 3 && !applied.removeDust)
    found.push({
      code: 'isolated-pixels',
      severity: 'warn',
      text: t('problems.isolatedPixels', {count: f.isolated}),
      action: 'removeDust'
    });
  if (f.whiteRatio >= 0.9)
    found.push({code: 'white-on-white', severity: 'warn', text: t('problems.almostWhite')});
  if (f.thinRatio > 0.03)
    found.push({
      code: 'thin-lines',
      severity: 'warn',
      text: t('problems.thinLines', {pct: pct(f.thinRatio)})
    });
  return found;
}

/** Background state: a solid background still to cut out (warning) or one already removed automatically (info). */
function backgroundProblems(i) {
  if (i.background === 'opaque')
    return [
      {code: 'opaque-background', severity: 'warn', text: t('problems.solidBackground'), action: 'cutout'}
    ];
  if (i.background === 'removed')
    return [{code: 'background-removed', severity: 'info', text: t('problems.backgroundDetected')}];
  return [];
}

/**
 * @param {{kind:string, srcPx:number, widthIn:number, heightIn?:number, empty:boolean,
 *   background:'transparent'|'opaque'|'removed', exactDuplicateOf:string|null, nearDuplicateOf:string|null,
 *   sheet?:{w:number,h:number}, applied?:{threshold?:boolean, removeDust?:boolean},
 *   preflight?:{semiRatio:number, isolated:number, whiteRatio:number, thinRatio:number}}} i
 * @returns {{code:string, severity:'bad'|'warn'|'info', text:string, action?:string}[]} sorted worst first
 */
export function listProblems(i) {
  const problems = [
    ...duplicateProblems(i),
    ...(i.empty ? [{code: 'empty', severity: 'bad', text: t('problems.nothingLeft'), action: 'remove'}] : []),
    ...resolutionProblems(i),
    ...sheetSizeProblems(i),
    ...preflightProblems(i),
    ...backgroundProblems(i)
  ];
  return problems.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

/** How many designs have a real problem (infos do not count), and how many of them a severe one. */
export function summarizeProblems(lists) {
  let designs = 0,
    severe = 0;
  for (const l of lists) {
    if (l.some(x => x.severity !== 'info')) designs++;
    if (l.some(x => x.severity === 'bad')) severe++;
  }
  return {designs, severe};
}

// Liste « À corriger » : problèmes d'un design, triés du plus grave au plus léger.
import {effectiveDpi, maxInches, dpiLevel} from './dpi.js';
import {fmt} from './units.js';

const SEVERITY_ORDER = {bad: 0, warn: 1, info: 2};

/**
 * @param {{kind:string, srcPx:number, widthIn:number, hauteurIn?:number, vide:boolean, fond:'transparent'|'opaque'|'retire',
 *   exactDe:string|null, quasiDe:string|null, feuille?:{w:number,h:number}, preflight?:{semiRatio:number,isoles:number,blancRatio:number,finRatio:number},
 *   corrige?:{seuil?:boolean,nettoyer?:boolean}}} i
 * @returns {{code:string, gravite:'bad'|'warn'|'info', texte:string, action?:string}[]}
 */
export function listProblems(i) {
  const p = [];
  if (i.exactDuplicateOf)
    p.push({
      code: 'duplicate',
      severity: 'bad',
      text: 'Identique à « ' + i.exactDuplicateOf + ' »',
      action: 'remove'
    });
  else if (i.nearDuplicateOf)
    p.push({
      code: 'near-duplicate',
      severity: 'warn',
      text: 'Très proche de « ' + i.nearDuplicateOf + ' »',
      action: 'remove'
    });
  if (i.empty)
    p.push({code: 'empty', severity: 'bad', text: 'Il ne reste rien après le détourage', action: 'remove'});
  if (i.kind !== 'svg' && Number.isFinite(i.srcPx) && i.widthIn > 0) {
    const dpi = effectiveDpi(i.srcPx, i.widthIn),
      level = dpiLevel(dpi);
    if (level === 'bad')
      p.push({
        code: 'dpi-low',
        severity: 'bad',
        text:
          dpi +
          ' DPI : trop flou à ' +
          fmt(i.widthIn) +
          ' po (max ' +
          fmt(maxInches(i.srcPx)) +
          ' po à 300 DPI)',
        action: 'shrink'
      });
    else if (level === 'warn')
      p.push({
        code: 'dpi-medium',
        severity: 'warn',
        text: dpi + ' DPI : correct, mais sous 300 (max ' + fmt(maxInches(i.srcPx)) + ' po)',
        action: 'shrink'
      });
  }
  if (i.sheet && i.heightIn) {
    const {w, h} = i.sheet,
      L = i.widthIn,
      H = i.heightIn;
    if (!((L <= w && H <= h) || (L <= h && H <= w)))
      p.push({
        code: 'too-large',
        severity: 'bad',
        text: 'Plus grand que la feuille (' + fmt(L) + ' × ' + fmt(H) + ' po)',
        action: 'fitToSheet'
      });
  }
  const f = i.kind !== 'svg' && i.preflight,
    ok = i.applied || {};
  if (f) {
    const pct = v => Math.round(v * 100) + ' %';
    if (f.semiRatio > 0.12 && !ok.threshold)
      p.push({
        code: 'semi-transparent',
        severity: 'warn',
        text: pct(f.semiRatio) + " de pixels semi-transparents : ils s'impriment délavés",
        action: 'threshold'
      });
    if (f.isolated >= 3 && !ok.removeDust)
      p.push({
        code: 'isolated-pixels',
        severity: 'warn',
        text: f.isolated + ' pixels isolés (poussière) autour du sujet',
        action: 'removeDust'
      });
    if (f.blancRatio >= 0.9)
      p.push({
        code: 'white-on-white',
        severity: 'warn',
        text: 'Design presque tout blanc : invisible sur un fond blanc'
      });
    if (f.finRatio > 0.03)
      p.push({
        code: 'thin-lines',
        severity: 'warn',
        text: 'Lignes trop fines (' + pct(f.finRatio) + " du design) : elles risquent de ne pas s'imprimer"
      });
  }
  if (i.background === 'opaque')
    p.push({
      code: 'opaque-background',
      severity: 'warn',
      text: 'Fond plein : à détourer pour imprimer',
      action: 'cutout'
    });
  else if (i.background === 'retire')
    p.push({code: 'background-removed', severity: 'info', text: 'Fond détecté et retiré automatiquement'});
  return p.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

/** Combien de designs ont un vrai problème (les infos ne comptent pas), dont combien de graves. */
export function summarizeProblems(lists) {
  let designs = 0,
    severe = 0;
  for (const l of lists) {
    if (l.some(x => x.severity !== 'info')) designs++;
    if (l.some(x => x.severity === 'bad')) severe++;
  }
  return {designs, severe};
}

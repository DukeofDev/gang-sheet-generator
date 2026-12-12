// Liste « À corriger » : problèmes d'un design, triés du plus grave au plus léger.
import {effectiveDpi, maxInches, dpiLevel} from './dpi.js';
import {fmt} from './units.js';

const ORDRE = {bad: 0, warn: 1, info: 2};

/**
 * @param {{kind:string, srcPx:number, widthIn:number, hauteurIn?:number, vide:boolean, fond:'transparent'|'opaque'|'retire',
 *   exactDe:string|null, quasiDe:string|null, feuille?:{w:number,h:number}, preflight?:{semiRatio:number,isoles:number,blancRatio:number,finRatio:number},
 *   corrige?:{seuil?:boolean,nettoyer?:boolean}}} i
 * @returns {{code:string, gravite:'bad'|'warn'|'info', texte:string, action?:string}[]}
 */
export function problemes(i) {
  const p = [];
  if (i.exactDe)
    p.push({code: 'doublon', gravite: 'bad', texte: 'Identique à « ' + i.exactDe + ' »', action: 'retirer'});
  else if (i.quasiDe)
    p.push({
      code: 'quasi-doublon',
      gravite: 'warn',
      texte: 'Très proche de « ' + i.quasiDe + ' »',
      action: 'retirer'
    });
  if (i.vide)
    p.push({code: 'vide', gravite: 'bad', texte: 'Il ne reste rien après le détourage', action: 'retirer'});
  if (i.kind !== 'svg' && Number.isFinite(i.srcPx) && i.widthIn > 0) {
    const dpi = effectiveDpi(i.srcPx, i.widthIn),
      niveau = dpiLevel(dpi);
    if (niveau === 'bad')
      p.push({
        code: 'dpi-bas',
        gravite: 'bad',
        texte:
          dpi +
          ' DPI : trop flou à ' +
          fmt(i.widthIn) +
          ' po (max ' +
          fmt(maxInches(i.srcPx)) +
          ' po à 300 DPI)',
        action: 'reduire'
      });
    else if (niveau === 'warn')
      p.push({
        code: 'dpi-moyen',
        gravite: 'warn',
        texte: dpi + ' DPI : correct, mais sous 300 (max ' + fmt(maxInches(i.srcPx)) + ' po)',
        action: 'reduire'
      });
  }
  if (i.feuille && i.hauteurIn) {
    const {w, h} = i.feuille,
      L = i.widthIn,
      H = i.hauteurIn;
    if (!((L <= w && H <= h) || (L <= h && H <= w)))
      p.push({
        code: 'trop-grand',
        gravite: 'bad',
        texte: 'Plus grand que la feuille (' + fmt(L) + ' × ' + fmt(H) + ' po)',
        action: 'ajuster'
      });
  }
  const f = i.kind !== 'svg' && i.preflight,
    ok = i.corrige || {};
  if (f) {
    const pct = v => Math.round(v * 100) + ' %';
    if (f.semiRatio > 0.12 && !ok.seuil)
      p.push({
        code: 'semi-transparent',
        gravite: 'warn',
        texte: pct(f.semiRatio) + " de pixels semi-transparents : ils s'impriment délavés",
        action: 'seuil'
      });
    if (f.isoles >= 3 && !ok.nettoyer)
      p.push({
        code: 'pixels-isoles',
        gravite: 'warn',
        texte: f.isoles + ' pixels isolés (poussière) autour du sujet',
        action: 'nettoyer'
      });
    if (f.blancRatio >= 0.9)
      p.push({
        code: 'blanc-sur-blanc',
        gravite: 'warn',
        texte: 'Design presque tout blanc : invisible sur un fond blanc'
      });
    if (f.finRatio > 0.03)
      p.push({
        code: 'lignes-fines',
        gravite: 'warn',
        texte: 'Lignes trop fines (' + pct(f.finRatio) + " du design) : elles risquent de ne pas s'imprimer"
      });
  }
  if (i.fond === 'opaque')
    p.push({
      code: 'fond-opaque',
      gravite: 'warn',
      texte: 'Fond plein : à détourer pour imprimer',
      action: 'detourer'
    });
  else if (i.fond === 'retire')
    p.push({code: 'fond-retire', gravite: 'info', texte: 'Fond détecté et retiré automatiquement'});
  return p.sort((a, b) => ORDRE[a.gravite] - ORDRE[b.gravite]);
}

/** Combien de designs ont un vrai problème (les infos ne comptent pas), dont combien de graves. */
export function resumeCorriger(listes) {
  let designs = 0,
    graves = 0;
  for (const l of listes) {
    if (l.some(x => x.gravite !== 'info')) designs++;
    if (l.some(x => x.gravite === 'bad')) graves++;
  }
  return {designs, graves};
}

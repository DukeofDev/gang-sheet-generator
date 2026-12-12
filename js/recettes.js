// Recettes : des réglages complets en un tap (feuille, miroir, marges, tailles proposées, exports).
// Les recettes personnelles restent sur l'appareil (localStorage), jamais envoyées nulle part.
import {PRESETS} from './sheets.js';
import {MODES} from './prefs.js';

const CLE = 'gsg.recettes';
const SORTIES = ['indiv', 'svg', 'png', 'psd', 'pdf'];

export const RECETTES = [
  {
    id: 'etsy-sublimation',
    label: 'Pack Etsy sublimation',
    description: 'Feuille 13 × 19 po en miroir, designs à 2, 3 et 4 po, ZIP complet.',
    mode: 'sublimation',
    sheet: '13x19',
    mirror: true,
    margin: '6,35',
    gap: '3',
    tailles: [2, 3, 4],
    sorties: {indiv: true, svg: true, png: true, psd: false, pdf: true}
  },
  {
    id: 'dtf',
    label: 'Gang sheet DTF',
    description: "Grande feuille 22 × 24 po sans miroir, prête pour l'imprimeur.",
    mode: 'dtf',
    sheet: '22x24',
    mirror: false,
    margin: '6,35',
    gap: '4',
    tailles: [3, 4, 6],
    sorties: {indiv: false, svg: false, png: true, psd: false, pdf: true}
  },
  {
    id: 'stickers',
    label: 'Stickers',
    description: 'Feuille 8,5 × 11 po, espace large pour découper, petites tailles.',
    mode: 'dtf',
    sheet: '8.5x11',
    mirror: false,
    margin: '6,35',
    gap: '5',
    tailles: [2, 3],
    sorties: {indiv: true, svg: false, png: true, psd: false, pdf: true}
  },
  {
    id: 'mug',
    label: 'Mug / tumbler',
    description: 'Feuille 8,5 × 11 po en miroir, un grand design de 8 po.',
    mode: 'sublimation',
    sheet: '8.5x11',
    mirror: true,
    margin: '6,35',
    gap: '3',
    tailles: [8, 9],
    sorties: {indiv: true, svg: false, png: true, psd: false, pdf: true}
  },
  {
    id: 'tshirt',
    label: 'T-shirt',
    description: 'Feuille 11 × 17 po sans miroir, designs de 10 à 12 po.',
    mode: 'dtf',
    sheet: '11x17',
    mirror: false,
    margin: '6,35',
    gap: '4',
    tailles: [10, 12],
    sorties: {indiv: true, svg: false, png: true, psd: false, pdf: true}
  }
];

const mmOk = v => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 50;
};
const tailles = l =>
  [
    ...new Set((Array.isArray(l) ? l : []).map(Number).filter(n => Number.isFinite(n) && n > 0 && n <= 22))
  ].sort((a, b) => a - b);
const sorties = s => Object.fromEntries(SORTIES.map(k => [k, !!(s && s[k])]));
const slug = t =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'recette';

/** Une recette perso valide (feuille connue, mode connu, marges lisibles, tailles et exports présents), nettoyée ; sinon null. */
function nettoyer(r) {
  if (
    !r ||
    typeof r !== 'object' ||
    typeof r.label !== 'string' ||
    !r.label.trim() ||
    typeof r.id !== 'string'
  )
    return null;
  if (!PRESETS.some(p => p.id === r.sheet) || !(r.mode in MODES) || !mmOk(r.margin) || !mmOk(r.gap))
    return null;
  const t = tailles(r.tailles),
    s = sorties(r.sorties);
  if (!t.length || !Object.values(s).some(Boolean)) return null;
  return {
    id: r.id,
    label: r.label.trim(),
    description: typeof r.description === 'string' ? r.description : 'Recette personnelle.',
    perso: true,
    mode: r.mode,
    sheet: r.sheet,
    mirror: !!r.mirror,
    margin: String(r.margin),
    gap: String(r.gap),
    tailles: t,
    sorties: s
  };
}

export function recetteDepuisReglages({nom, mode, sheet, mirror, margin, gap, tailles: t, sorties: s}) {
  const label = String(nom || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!label) throw new Error('Donne un nom à la recette.');
  const r = nettoyer({
    id: 'perso-' + slug(label),
    label,
    mode,
    sheet,
    mirror,
    margin,
    gap,
    tailles: t,
    sorties: s,
    description:
      'Recette personnelle : feuille ' +
      (PRESETS.find(p => p.id === sheet) || {label: sheet}).label +
      (mirror ? ', miroir' : ', sans miroir') +
      '.'
  });
  if (!r) throw new Error('Réglages invalides pour la recette.');
  return r;
}

export function chargerRecettes(stockage) {
  let brut = [];
  try {
    brut = JSON.parse((stockage && stockage.getItem(CLE)) || '[]');
  } catch {
    brut = [];
  }
  return (Array.isArray(brut) ? brut : []).map(nettoyer).filter(Boolean);
}
function ecrire(stockage, liste) {
  try {
    stockage.setItem(CLE, JSON.stringify(liste));
  } catch {
    throw new Error("Impossible d'enregistrer la recette sur cet appareil.");
  }
  return liste;
}
export function enregistrerRecette(stockage, recette) {
  const r = nettoyer(recette);
  if (!r) throw new Error("Recette invalide : impossible de l'enregistrer.");
  return ecrire(stockage, [...chargerRecettes(stockage).filter(x => x.id !== r.id), r]);
}
export function supprimerRecette(stockage, id) {
  return ecrire(
    stockage,
    chargerRecettes(stockage).filter(x => x.id !== id)
  );
}
export function recetteParId(id, perso = []) {
  return RECETTES.find(r => r.id === id) || perso.find(r => r.id === id);
}
export const tousLesChoix = stockage => [...RECETTES, ...chargerRecettes(stockage)];

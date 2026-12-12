// Thèmes : fond toujours neutre, un seul accent par thème. Les couleurs vivent ici pour que les tests vérifient les contrastes.
export const DEFAULT_THEME = 'graphite-menthe';

const NEUTRE = {
  clair: {
    bg: '#f3f4f5',
    card: '#ffffff',
    ink: '#1a1d21',
    mute: '#596069',
    line: '#dde0e4',
    ck1: '#ffffff',
    ck2: '#dfe2e6'
  },
  sombre: {
    bg: '#141517',
    card: '#1e2023',
    ink: '#eceef0',
    mute: '#a1a7af',
    line: '#2e3237',
    ck1: '#8d929b',
    ck2: '#767b85'
  }
};

// acc : fond des boutons principaux ; accink : texte posé dessus ; accText : l'accent utilisé comme texte ou contour sur une carte.
export const THEMES = [
  {
    id: 'graphite-menthe',
    label: 'Graphite menthe',
    clair: {acc: '#2fd4a7', accink: '#04271e', accText: '#00694f'},
    sombre: {acc: '#3fe0b4', accink: '#04271e', accText: '#3fe0b4'}
  },
  {
    id: 'chaud-famille',
    label: 'Chaud famille',
    clair: {acc: '#f4a14a', accink: '#2e1800', accText: '#8f4a00'},
    sombre: {acc: '#f7b062', accink: '#2e1800', accText: '#f7b062'}
  },
  {
    id: 'foret-douce',
    label: 'Forêt douce',
    clair: {acc: '#8cd19b', accink: '#0f2a17', accText: '#2a6a3b'},
    sombre: {acc: '#9bdba9', accink: '#0f2a17', accText: '#9bdba9'}
  },
  {
    id: 'bord-de-mer',
    label: 'Bord de mer',
    clair: {acc: '#5cc0dc', accink: '#04222c', accText: '#0a6580'},
    sombre: {acc: '#6dcbe5', accink: '#04222c', accText: '#6dcbe5'}
  },
  {
    id: 'lavande',
    label: 'Lavande',
    clair: {acc: '#b7a0f2', accink: '#1d1140', accText: '#5a3fb0'},
    sombre: {acc: '#c4b1f6', accink: '#1d1140', accText: '#c4b1f6'}
  },
  {
    id: 'framboise',
    label: 'Framboise',
    clair: {acc: '#f2698f', accink: '#3a0618', accText: '#b3174e'},
    sombre: {acc: '#f57fa1', accink: '#3a0618', accText: '#f57fa1'}
  }
];

export const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];

/** Toutes les couleurs d'un thème pour un schéma 'clair' ou 'sombre'. */
export const tokens = (id, scheme) => ({
  ...NEUTRE[scheme === 'sombre' ? 'sombre' : 'clair'],
  ...themeById(id)[scheme === 'sombre' ? 'sombre' : 'clair']
});

const lin = c => {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lum = h =>
  0.2126 * lin(parseInt(h.slice(1, 3), 16)) +
  0.7152 * lin(parseInt(h.slice(3, 5), 16)) +
  0.0722 * lin(parseInt(h.slice(5, 7), 16));
/** Rapport de contraste WCAG entre deux couleurs #rrggbb. */
export function contrast(a, b) {
  const x = lum(a),
    y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

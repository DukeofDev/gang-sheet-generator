import {t} from './i18n.js';
// Thèmes : fond toujours neutre, un seul accent par thème. Les couleurs vivent ici pour que les tests vérifient les contrastes.
export const DEFAULT_THEME = 'graphite-menthe';

const NEUTRAL_BASE = {
  light: {
    bg: '#f3f4f5',
    card: '#ffffff',
    ink: '#1a1d21',
    muted: '#596069',
    line: '#dde0e4',
    ck1: '#ffffff',
    ck2: '#dfe2e6'
  },
  dark: {
    bg: '#141517',
    card: '#1e2023',
    ink: '#eceef0',
    muted: '#a1a7af',
    line: '#2e3237',
    ck1: '#8d929b',
    ck2: '#767b85'
  }
};

// acc : fond des boutons principaux ; accink : texte posé dessus ; accText : l'accent utilisé comme texte ou contour sur une carte.
export const THEMES = [
  {
    id: 'graphite-menthe',
    label: t('theme.graphiteMint'),
    light: {acc: '#2fd4a7', accink: '#04271e', accText: '#00694f'},
    dark: {acc: '#3fe0b4', accink: '#04271e', accText: '#3fe0b4'}
  },
  {
    id: 'chaud-famille',
    label: t('theme.warmFamily'),
    light: {acc: '#f4a14a', accink: '#2e1800', accText: '#8f4a00'},
    dark: {acc: '#f7b062', accink: '#2e1800', accText: '#f7b062'}
  },
  {
    id: 'foret-douce',
    label: t('theme.softForest'),
    light: {acc: '#8cd19b', accink: '#0f2a17', accText: '#2a6a3b'},
    dark: {acc: '#9bdba9', accink: '#0f2a17', accText: '#9bdba9'}
  },
  {
    id: 'bord-de-mer',
    label: t('theme.seaside'),
    light: {acc: '#5cc0dc', accink: '#04222c', accText: '#0a6580'},
    dark: {acc: '#6dcbe5', accink: '#04222c', accText: '#6dcbe5'}
  },
  {
    id: 'lavande',
    label: t('theme.lavender'),
    light: {acc: '#b7a0f2', accink: '#1d1140', accText: '#5a3fb0'},
    dark: {acc: '#c4b1f6', accink: '#1d1140', accText: '#c4b1f6'}
  },
  {
    id: 'framboise',
    label: t('theme.raspberry'),
    light: {acc: '#f2698f', accink: '#3a0618', accText: '#b3174e'},
    dark: {acc: '#f57fa1', accink: '#3a0618', accText: '#f57fa1'}
  }
];

export const themeById = id => THEMES.find(theme => theme.id === id) || THEMES[0];

/** Toutes les couleurs d'un thème pour un schéma 'clair' ou 'sombre'. */
export const tokens = (id, scheme) => ({
  ...NEUTRAL_BASE[scheme === 'dark' ? 'dark' : 'light'],
  ...themeById(id)[scheme === 'dark' ? 'dark' : 'light']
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

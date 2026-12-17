import {t} from './i18n.js';
// Themes: always a neutral background, one accent per theme. The colours live here so tests can check the contrasts.
export const DEFAULT_THEME = 'pressdesign-lab';

const NEUTRAL_BASE = {
  light: {
    bg: '#faf6ef',
    card: '#fffdf8',
    ink: '#292019',
    muted: '#6f6257',
    line: '#e8dfd2',
    ck1: '#fffdf8',
    ck2: '#efe7da'
  },
  dark: {
    bg: '#171310',
    card: '#211a14',
    ink: '#f0e9de',
    muted: '#a79a8b',
    line: '#332a21',
    ck1: '#6e6154',
    ck2: '#57493b'
  }
};

// acc: background of the main buttons; accink: text on top of it; accText: the accent used as text or outline on a
// card.
export const THEMES = [
  {
    id: 'graphite-mint',
    label: t('theme.graphiteMint'),
    light: {acc: '#2fd4a7', accink: '#04271e', accText: '#00694f'},
    dark: {acc: '#3fe0b4', accink: '#04271e', accText: '#3fe0b4'}
  },
  {
    id: 'warm-family',
    label: t('theme.warmFamily'),
    light: {acc: '#f4a14a', accink: '#2e1800', accText: '#8f4a00'},
    dark: {acc: '#f7b062', accink: '#2e1800', accText: '#f7b062'}
  },
  {
    id: 'soft-forest',
    label: t('theme.softForest'),
    light: {acc: '#8cd19b', accink: '#0f2a17', accText: '#2a6a3b'},
    dark: {acc: '#9bdba9', accink: '#0f2a17', accText: '#9bdba9'}
  },
  {
    id: 'seaside',
    label: t('theme.seaside'),
    light: {acc: '#5cc0dc', accink: '#04222c', accText: '#0a6580'},
    dark: {acc: '#6dcbe5', accink: '#04222c', accText: '#6dcbe5'}
  },
  {
    id: 'lavender',
    label: t('theme.lavender'),
    light: {acc: '#b7a0f2', accink: '#1d1140', accText: '#5a3fb0'},
    dark: {acc: '#c4b1f6', accink: '#1d1140', accText: '#c4b1f6'}
  },
  {
    id: 'raspberry',
    label: t('theme.raspberry'),
    light: {acc: '#f2698f', accink: '#3a0618', accText: '#b3174e'},
    dark: {acc: '#f57fa1', accink: '#3a0618', accText: '#f57fa1'}
  },
  {
    id: 'pressdesign-lab',
    label: t('theme.pressDesignLab'),
    light: {acc: '#de8b57', accink: '#3a1c0d', accText: '#9c4a1e'},
    dark: {acc: '#e79a67', accink: '#3a1c0d', accText: '#efb287'}
  }
];

export const themeById = id => THEMES.find(theme => theme.id === id) || THEMES[0];

/** All the colours of a theme for a 'clair' (light) or 'sombre' (dark) scheme. */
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
/** WCAG contrast ratio between two #rrggbb colours. */
export function contrast(a, b) {
  const x = lum(a),
    y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

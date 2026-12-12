import {test} from 'node:test';
import assert from 'node:assert/strict';
import {THEMES, themeById, tokens, contrast, DEFAULT_THEME} from '../js/themes.js';

test('six thèmes, Graphite menthe par défaut', () => {
  assert.deepEqual(
    THEMES.map(t => t.id),
    ['graphite-menthe', 'chaud-famille', 'foret-douce', 'bord-de-mer', 'lavande', 'framboise']
  );
  assert.equal(DEFAULT_THEME, 'graphite-menthe');
  assert.equal(themeById('nimporte-quoi').id, 'graphite-menthe');
});
test('contraste : exemples connus', () => {
  assert.ok(Math.abs(contrast('#000000', '#ffffff') - 21) < 0.01);
  assert.ok(Math.abs(contrast('#777777', '#ffffff') - 4.48) < 0.05);
});
for (const t of THEMES)
  for (const scheme of ['light', 'dark']) {
    test(`${t.label} (${scheme}) : tous les textes ont au moins 4,5:1`, () => {
      const k = tokens(t.id, scheme);
      const pairs = {
        'texte/fond': [k.ink, k.bg],
        'texte/carte': [k.ink, k.card],
        'texte discret/carte': [k.muted, k.card],
        'texte discret/fond': [k.muted, k.bg],
        'texte sur accent': [k.accink, k.acc],
        'accent en texte/carte': [k.accText, k.card],
        'accent en texte/fond': [k.accText, k.bg]
      };
      for (const [name, [a, b]] of Object.entries(pairs))
        assert.ok(contrast(a, b) >= 4.5, name + ' : ' + contrast(a, b).toFixed(2));
    });
    test(`${t.label} (${scheme}) : le fond reste neutre (écart entre canaux ≤ 6)`, () => {
      const k = tokens(t.id, scheme);
      for (const c of [k.bg, k.card]) {
        const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
        assert.ok(Math.max(...v) - Math.min(...v) <= 6, c);
      }
    });
  }
test('chaque thème a un accent différent', () => {
  assert.equal(new Set(THEMES.map(t => tokens(t.id, 'light').acc)).size, 6);
});

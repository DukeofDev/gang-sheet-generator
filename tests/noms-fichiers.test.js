import test from 'node:test';
import assert from 'node:assert/strict';
import {slug, ajouteMiroir} from '../js/noms-fichiers.js';

test('slug : accents, espaces et symboles nettoyés', () => {
  assert.equal(slug('Été 2024 – Maman & Papa!'), 'ete-2024-maman-papa');
  assert.equal(slug('  Mon Logo  '), 'mon-logo');
  assert.equal(slug('Crème_brûlée (v2).PNG'), 'creme-brulee-v2-png');
});

test('slug : nom vide ou sans lettres -> valeur par défaut', () => {
  assert.equal(slug(''), 'design');
  assert.equal(slug('???'), 'design');
  assert.equal(slug('', 'pack'), 'pack');
});

test('slug : longueur limitée sans tiret final', () => {
  const s = slug('a'.repeat(30) + ' ' + 'b'.repeat(30));
  assert.ok(s.length <= 40);
  assert.doesNotMatch(s, /-$/);
});

test('ajouteMiroir : suffixe _miroir seulement si le miroir est actif', () => {
  assert.equal(ajouteMiroir('logo', true), 'logo_miroir');
  assert.equal(ajouteMiroir('logo', false), 'logo');
});

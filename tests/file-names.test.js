import test from 'node:test';
import assert from 'node:assert/strict';
import {slug, withMirrorSuffix} from '../js/file-names.js';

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
  assert.equal(withMirrorSuffix('logo', true), 'logo_miroir');
  assert.equal(withMirrorSuffix('logo', false), 'logo');
});

import {pngFileName, sheetFileName, psdFileName} from '../js/file-names.js';

test("nom d'un design du pack : nom-du-pack_01_3po_300dpi.png", () => {
  assert.equal(pngFileName('Mon Pack', 1, 3, 300, false), 'mon-pack_01_3po_300dpi.png');
  assert.equal(pngFileName('Été 2024', 12, 2.5, 300, false), 'ete-2024_12_2.5po_300dpi.png');
});

test("nom d'un design : le miroir ajoute _miroir avant l'extension", () => {
  assert.equal(pngFileName('pack', 3, 3, 300, true), 'pack_03_3po_300dpi_miroir.png');
});

test("nom d'une feuille : nom-du-pack_gangsheet-8.5x11_page1.png", () => {
  assert.equal(sheetFileName('Mon Pack', '8.5x11', 1, 'png', false), 'mon-pack_gangsheet-8.5x11_page1.png');
  assert.equal(sheetFileName('Mon Pack', '22x24', 3, 'pdf', false), 'mon-pack_gangsheet-22x24_page3.pdf');
  assert.equal(
    sheetFileName('Mon Pack', '8.5x11', 2, 'psd', true),
    'mon-pack_gangsheet-8.5x11_page2_miroir.psd'
  );
});

test('pack sans nom : nom par défaut propre', () => {
  assert.equal(sheetFileName('', '8.5x11', 1, 'png', false), 'pack_gangsheet-8.5x11_page1.png');
  assert.equal(pngFileName('   ', 1, 3, 300, false), 'pack_01_3po_300dpi.png');
});

test('nomPsd : même schéma que la feuille', () => {
  assert.equal(psdFileName('A b', '13x19', 1, false), 'a-b_gangsheet-13x19_page1.psd');
});

test("aucun nom ne contient d'espace, d'accent ou de caractère spécial", () => {
  for (const n of [
    pngFileName('Crème & Co!', 7, 4.25, 300, true),
    sheetFileName('Écran 50%', '8.5x14', 10, 'png', true)
  ])
    assert.match(n, /^[a-z0-9._-]+$/);
});

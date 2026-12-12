import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanName, uniqueName} from '../js/name-cleanup.js';

test("retire l'extension et le chemin", () => {
  assert.equal(cleanName('dossier/Chat noir.png'), 'Chat noir');
  assert.equal(cleanName('C:\\Users\\eric\\Loup.JPG'), 'Loup');
});
test('retire les marques de copie et de version, en français et en anglais', () => {
  assert.equal(cleanName('Loup (1).png'), 'Loup');
  assert.equal(cleanName('Loup - Copie.png'), 'Loup');
  assert.equal(cleanName('Copie de Loup.png'), 'Loup');
  assert.equal(cleanName('Loup copy.png'), 'Loup');
  assert.equal(cleanName('Copy of Loup.png'), 'Loup');
  assert.equal(cleanName('Loup_final_v2.png'), 'Loup');
  assert.equal(cleanName('loup-FINAL.png'), 'loup');
});
test('remplace _ et - par des espaces, supprime les espaces en double', () => {
  assert.equal(cleanName('chat__noir---mignon.png'), 'chat noir mignon');
  assert.equal(cleanName('  Chat   noir  .png'), 'Chat noir');
});
test("garde les accents (le slug s'en occupe à l'export) et coupe à 40 caractères", () => {
  assert.equal(cleanName('Été en famille.webp'), 'Été en famille');
  assert.ok(cleanName('a'.repeat(80) + '.png').length <= 40);
});
test('nom vide ou tout retiré : retombe sur « design »', () => {
  assert.equal(cleanName('.png'), 'design');
  assert.equal(cleanName('(1).png'), 'design');
  assert.equal(cleanName('final.png'), 'design');
});
test('nomUnique ajoute 2, 3… sans toucher aux noms libres, sans tenir compte de la casse', () => {
  assert.equal(uniqueName('Loup', ['Chat']), 'Loup');
  assert.equal(uniqueName('Loup', ['Loup']), 'Loup 2');
  assert.equal(uniqueName('Loup', ['loup', 'Loup 2']), 'Loup 3');
});

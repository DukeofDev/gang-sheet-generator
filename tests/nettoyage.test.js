import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nomPropre, nomUnique} from '../js/nettoyage.js';

test('retire l\'extension et le chemin', () => {
  assert.equal(nomPropre('dossier/Chat noir.png'), 'Chat noir');
  assert.equal(nomPropre('C:\\Users\\eric\\Loup.JPG'), 'Loup');
});
test('retire les marques de copie et de version, en français et en anglais', () => {
  assert.equal(nomPropre('Loup (1).png'), 'Loup');
  assert.equal(nomPropre('Loup - Copie.png'), 'Loup');
  assert.equal(nomPropre('Copie de Loup.png'), 'Loup');
  assert.equal(nomPropre('Loup copy.png'), 'Loup');
  assert.equal(nomPropre('Copy of Loup.png'), 'Loup');
  assert.equal(nomPropre('Loup_final_v2.png'), 'Loup');
  assert.equal(nomPropre('loup-FINAL.png'), 'loup');
});
test('remplace _ et - par des espaces, supprime les espaces en double', () => {
  assert.equal(nomPropre('chat__noir---mignon.png'), 'chat noir mignon');
  assert.equal(nomPropre('  Chat   noir  .png'), 'Chat noir');
});
test('garde les accents (le slug s\'en occupe à l\'export) et coupe à 40 caractères', () => {
  assert.equal(nomPropre('Été en famille.webp'), 'Été en famille');
  assert.ok(nomPropre('a'.repeat(80) + '.png').length <= 40);
});
test('nom vide ou tout retiré : retombe sur « design »', () => {
  assert.equal(nomPropre('.png'), 'design');
  assert.equal(nomPropre('(1).png'), 'design');
  assert.equal(nomPropre('final.png'), 'design');
});
test('nomUnique ajoute 2, 3… sans toucher aux noms libres, sans tenir compte de la casse', () => {
  assert.equal(nomUnique('Loup', ['Chat']), 'Loup');
  assert.equal(nomUnique('Loup', ['Loup']), 'Loup 2');
  assert.equal(nomUnique('Loup', ['loup', 'Loup 2']), 'Loup 3');
});

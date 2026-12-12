import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanName, uniqueName} from '../js/name-cleanup.js';

test('removes the extension and the path', () => {
  assert.equal(cleanName('dossier/Chat noir.png'), 'Chat noir');
  assert.equal(cleanName('C:\\Users\\eric\\Loup.JPG'), 'Loup');
});
test('removes copy and version marks, in French and English', () => {
  assert.equal(cleanName('Loup (1).png'), 'Loup');
  assert.equal(cleanName('Loup - Copie.png'), 'Loup');
  assert.equal(cleanName('Copie de Loup.png'), 'Loup');
  assert.equal(cleanName('Loup copy.png'), 'Loup');
  assert.equal(cleanName('Copy of Loup.png'), 'Loup');
  assert.equal(cleanName('Loup_final_v2.png'), 'Loup');
  assert.equal(cleanName('loup-FINAL.png'), 'loup');
});
test('replaces _ and - with spaces, removes double spaces', () => {
  assert.equal(cleanName('chat__noir---mignon.png'), 'chat noir mignon');
  assert.equal(cleanName('  Chat   noir  .png'), 'Chat noir');
});
test('keeps accents (the slug handles them on export) and cuts at 40 characters', () => {
  assert.equal(cleanName('Été en famille.webp'), 'Été en famille');
  assert.ok(cleanName('a'.repeat(80) + '.png').length <= 40);
});
test('empty name or everything removed: falls back to "design"', () => {
  assert.equal(cleanName('.png'), 'design');
  assert.equal(cleanName('(1).png'), 'design');
  assert.equal(cleanName('final.png'), 'design');
});
test('uniqueName adds 2, 3... without touching free names, case-insensitive', () => {
  assert.equal(uniqueName('Loup', ['Chat']), 'Loup');
  assert.equal(uniqueName('Loup', ['Loup']), 'Loup 2');
  assert.equal(uniqueName('Loup', ['loup', 'Loup 2']), 'Loup 3');
});

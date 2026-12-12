import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(root, p), 'utf8');
const sw = () => read('sw.js');
const listed = () => [...sw().matchAll(/^\s*'(\.\/[^']*)',?\s*$/gm)].map(m => m[1]);

test('la version du service worker est la même que celle de js/version.js', async () => {
  const {VERSION} = await import('../js/version.js');
  assert.match(VERSION, /^\d{4}-\d{2}-\d{2}\.\d+$/);
  assert.ok(
    sw().includes(`const VERSION = '${VERSION}';`),
    'sw.js doit contenir la même VERSION que js/version.js'
  );
});

test('chaque fichier listé dans le cache hors-ligne existe', () => {
  const files = listed();
  assert.ok(files.length > 20);
  for (const f of files) if (f !== './') assert.ok(existsSync(join(root, f)), f + ' est listé mais absent');
});

test('tous les modules js, la feuille de style, la page et le manifeste sont dans le cache', () => {
  const files = new Set(listed());
  const must = [
    './',
    './index.html',
    './css/style.css',
    './manifest.webmanifest',
    './js/vendor/imagetracer.min.js',
    ...readdirSync(join(root, 'js'))
      .filter(f => f.endsWith('.js'))
      .map(f => './js/' + f)
  ];
  for (const f of must) assert.ok(files.has(f), f + ' manque dans la liste du cache');
});

test('le service worker va chercher le réseau en premier, sans cache HTTP, pour ne jamais servir une vieille version', () => {
  const s = sw();
  assert.match(s, /cache:\s*'no-cache'/);
  assert.match(s, /caches\.delete/);
  assert.match(s, /skipWaiting/);
  assert.match(s, /clients\.claim/);
});

test('le manifeste est valide et ses icônes existent', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.lang, 'fr');
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, './');
  assert.ok(m.icons.some(i => i.sizes === '192x192') && m.icons.some(i => i.sizes === '512x512'));
  assert.ok(m.icons.some(i => (i.purpose || '').includes('maskable')));
  for (const i of m.icons) assert.ok(existsSync(join(root, i.src)), i.src);
});

test("index.html relie le manifeste, l'icône iOS et enregistre le service worker", () => {
  const h = read('index.html');
  assert.match(h, /rel="manifest" href="manifest\.webmanifest"/);
  assert.match(h, /rel="apple-touch-icon"/);
  assert.match(h, /name="theme-color"/);
  assert.match(h, /serviceWorker\.register\('sw\.js'/);
});

// Service worker: lets the tool open offline, without ever serving an old version.
// Strategy: network first (ignoring the browser's HTTP cache), the cache only when the network fails.
// On every update: change VERSION here AND in js/version.js (a test checks they are identical),
// and add any new file to the CACHED_FILES list (another test checks that no module is forgotten).
const VERSION = '2026-12-17.33';
const CACHE = 'gang-sheet-' + VERSION;
const CACHED_FILES = [
  './',
  './index.html',
  './css/style.css',
  './manifest.webmanifest',
  './js/vendor/imagetracer.min.js',
  './js/app.js',
  './js/brush.js',
  './js/canvas.js',
  './js/compose.js',
  './js/deflate.js',
  './js/despeckle.js',
  './js/dpi.js',
  './js/history.js',
  './js/idb.js',
  './js/mask.js',
  './js/maskrle.js',
  './js/multipack.js',
  './js/file-names.js',
  './js/packing.js',
  './js/pdf.js',
  './js/png.js',
  './js/pngstream.js',
  './js/project.js',
  './js/psd.js',
  './js/render.js',
  './js/sheets.js',
  './js/source.js',
  './js/sprite.js',
  './js/units.js',
  './js/vector.js',
  './js/vectorpresets.js',
  './js/version.js',
  './js/zip.js',
  './js/problems.js',
  './js/dedupe.js',
  './js/name-cleanup.js',
  './js/zipread.js',
  './js/prefs.js',
  './js/listing.js',
  './js/tasks.js',
  './js/contour.js',
  './js/svg-pdf.js',
  './js/nesting.js',
  './js/memory.js',
  './js/trimming.js',
  './js/project-file.js',
  './js/legacy.js',
  './js/i18n.js',
  './js/i18n/fr.js',
  './js/i18n/en.js',
  './js/library.js',
  './js/cut-paths.js',
  './js/enhance.js',
  './js/cost.js',
  './js/gauge.js',
  './js/fill-space.js',
  './js/yielding.js',
  './js/progress.js',
  './js/task-runner.js',
  './js/worker.js',
  './js/mockups.js',
  './js/preflight.js',
  './js/size.js',
  './js/variants.js',
  './js/bulk.js',
  './js/bulk-ui.js',
  './js/recipes.js',
  './js/recipes-ui.js',
  './js/preparation.js',
  './js/themes.js',
  './js/ui.js',
  '../../icons/icon-192.png',
  '../../icons/icon-512.png',
  '../../icons/icon-maskable-192.png',
  '../../icons/icon-maskable-512.png',
  '../../icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // 'reload': never take a copy from the browser's HTTP cache.
      await Promise.all(
        CACHED_FILES.map(async f => {
          const res = await fetch(new Request(f, {cache: 'reload'}));
          if (!res.ok) throw new Error(f + ' : ' + res.status);
          await cache.put(f, res);
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith('gang-sheet-') && k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      try {
        const res = await fetch(req, {cache: 'no-cache'});
        if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
        return res;
      } catch {
        const cache = await caches.open(CACHE);
        return (
          (await cache.match(req, {ignoreSearch: true})) ||
          (req.mode === 'navigate' ? await cache.match('./index.html') : null) ||
          Response.error()
        );
      }
    })()
  );
});

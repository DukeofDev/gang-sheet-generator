import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fnv1a, grayOf, dhash, hamming, groupDuplicates} from '../js/dedupe.js';

// Image de test : disque + barre, dessinée à n'importe quelle taille.
function scene(w, h, {noise = 0, mirror = false, inverted = false} = {}) {
  const px = new Uint8Array(w * h * 4);
  let s = 12345;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (mirror ? w - 1 - x : x) / w,
        v = y / h,
        i = (y * w + x) * 4;
      const disk = (u - 0.35) ** 2 + (v - 0.4) ** 2 < 0.06,
        bar = u > 0.6 && u < 0.75 && v > 0.2;
      let g = 120 + 60 * u;
      if (bar) g = 220;
      if (disk) g = 30;
      if (inverted) g = 255 - g;
      g = Math.max(0, Math.min(255, g + (rnd() - 0.5) * noise));
      px[i] = px[i + 1] = px[i + 2] = g;
      px[i + 3] = 255;
    }
  return px;
}
const h = (w, hh, o) => dhash(grayOf(scene(w, hh, o), w, hh), w, hh);

test("fnv1a : mêmes octets, même empreinte ; un octet change, l'empreinte change", () => {
  const a = new Uint8Array([1, 2, 3, 4]),
    b = new Uint8Array([1, 2, 3, 4]),
    c = new Uint8Array([1, 2, 3, 5]);
  assert.equal(fnv1a(a), fnv1a(b));
  assert.notEqual(fnv1a(a), fnv1a(c));
  assert.match(fnv1a(a), /^[0-9a-f]{16}$/);
});
test('grayOf : un pixel transparent devient gris moyen, un pixel opaque garde sa luminance', () => {
  const g = grayOf(new Uint8Array([255, 255, 255, 0, 0, 0, 0, 255]), 2, 1);
  assert.equal(g[0], 128);
  assert.equal(g[1], 0);
});
test('la même image à deux tailles donne presque la même empreinte', () => {
  assert.ok(hamming(h(400, 400), h(97, 97)) <= 4);
});
test('un peu de bruit JPG ne change presque rien', () => {
  assert.ok(hamming(h(300, 300), h(300, 300, {noise: 24})) <= 6);
});
test('une image différente (miroir, négatif) est loin', () => {
  assert.ok(hamming(h(300, 300), h(300, 300, {mirror: true})) > 10);
  assert.ok(hamming(h(300, 300), h(300, 300, {inverted: true})) > 10);
});
test("groupes : doublons exacts d'un côté, quasi-doublons de l'autre, chacun avec ses id", () => {
  const A = h(300, 300),
    A2 = h(120, 120),
    B = h(300, 300, {mirror: true});
  const out = groupDuplicates([
    {id: 1, exact: 'aa', dh: A},
    {id: 2, exact: 'aa', dh: A},
    {id: 3, exact: 'bb', dh: A2},
    {id: 4, exact: 'cc', dh: B}
  ]);
  assert.deepEqual(out.exactGroups, [[1, 2]]);
  assert.deepEqual(out.near, [[1, 3]]); // 2 est déjà un doublon exact de 1 : pas répété
  assert.ok(!JSON.stringify(out).includes('4'));
});
test('groupes : sans empreinte, pas de comparaison (SVG, erreur) et pas de plantage', () => {
  const out = groupDuplicates([
    {id: 1, exact: 'aa', dh: null},
    {id: 2, exact: 'bb', dh: null}
  ]);
  assert.deepEqual(out, {exactGroups: [], near: []});
});

test('un design réduit, dont le bord anticrénelé est différent, reste un quasi-doublon', () => {
  const large = scene(600, 300),
    renderSmallSprite = scene(246, 126);
  // bord flou : 2 pixels de contour semi-transparents sur la petite version seulement
  for (let x = 0; x < 246; x++)
    for (const y of [0, 1, 124, 125]) renderSmallSprite[(y * 246 + x) * 4 + 3] = 90;
  for (let y = 0; y < 126; y++)
    for (const x of [0, 1, 244, 245]) renderSmallSprite[(y * 246 + x) * 4 + 3] = 90;
  const a = dhash(grayOf(large, 600, 300), 600, 300),
    b = dhash(grayOf(renderSmallSprite, 246, 126), 246, 126);
  assert.ok(hamming(a, b) <= 6, 'distance ' + hamming(a, b));
});

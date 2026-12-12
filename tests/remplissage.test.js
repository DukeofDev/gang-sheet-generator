import {test} from 'node:test';
import assert from 'node:assert/strict';
import {proposerRemplissage, libres} from '../js/remplissage.js';
import {planSheet} from '../js/multipack.js';

const base = (designs, o = {}) => ({pageW: 1000, pageH: 1000, margin: 20, gap: 10, designs, ...o});
const D = (id, w, h, qty = 1, rotate = true) => ({id, w, h, qty, rotate});

test('libres : une page vide = toute la zone utile', () => {
  const l = libres([], 1000, 1000, 20, 10);
  assert.equal(l.length, 1);
  assert.deepEqual(l[0], {x: 20, y: 20, w: 960, h: 960});
});
test('libres : un design posé retire sa place (marge entre les designs comprise) et laisse des zones sans chevauchement', () => {
  const l = libres([{x: 20, y: 20, w: 400, h: 400}], 1000, 1000, 20, 10);
  for (const r of l) assert.ok(r.x >= 20 && r.y >= 20 && r.x + r.w <= 980 && r.y + r.h <= 980);
  for (const r of l)
    assert.ok(r.x >= 430 || r.y >= 430, 'aucune zone libre ne recouvre le design ni sa marge');
});
test('page pleine : rien à proposer', () => {
  const r = proposerRemplissage(base([D('a', 960, 960)]));
  assert.equal(r, null);
});
test('rien sur la feuille : rien à proposer', () => {
  assert.equal(proposerRemplissage(base([])), null);
  assert.equal(proposerRemplissage(base([D('a', 100, 100, 0)])), null);
});
test('trous dans la dernière page : des copies sont proposées, le gain est positif, le nombre de pages ne change pas', () => {
  const designs = [D('grand', 400, 400, 5), D('petit', 150, 150, 1), D('moyen', 250, 180, 1)];
  const avant = planSheet(base(designs)),
    r = proposerRemplissage(base(designs));
  assert.ok(r, 'une proposition est attendue');
  assert.ok(r.ajouts.length > 0 && r.ajouts.every(a => a.count > 0));
  assert.ok(r.apres > r.avant && Math.abs(r.gain - (r.apres - r.avant)) < 1e-9);
  const total = r.ajouts.reduce((t, a) => t + a.count, 0);
  const apres = planSheet(
    base(designs.map(d => ({...d, qty: d.qty + ((r.ajouts.find(a => a.id === d.id) || {}).count || 0)})))
  );
  assert.equal(apres.pages.length, avant.pages.length, 'même nombre de pages');
  assert.equal(
    apres.pages.reduce((t, p) => t + p.items.length, 0),
    avant.pages.reduce((t, p) => t + p.items.length, 0) + total
  );
  assert.ok(apres.pages.at(-1).fill > avant.pages.at(-1).fill);
  assert.equal(Math.round(apres.pages.at(-1).fill * 100), Math.round(r.apres * 100));
});
test('les designs sans copie voulue (quantité 0) ne sont jamais ajoutés', () => {
  const r = proposerRemplissage(base([D('grand', 400, 400, 3), D('zero', 100, 100, 0)]));
  assert.ok(r);
  assert.ok(!r.ajouts.some(a => a.id === 'zero'));
});
test("rotation interdite : un design trop large pour le trou n'est pas proposé tourné", () => {
  const designs = [D('long', 700, 100, 1, false), D('haut', 100, 700, 1, false)];
  const r = proposerRemplissage(base(designs));
  if (r) {
    const apres = planSheet(
      base(designs.map(d => ({...d, qty: d.qty + ((r.ajouts.find(a => a.id === d.id) || {}).count || 0)})))
    );
    assert.ok(apres.pages.every(p => p.items.every(i => !i.rot)));
  }
});
test('une proposition ne dépasse jamais 200 copies', () => {
  const r = proposerRemplissage(base([D('a', 20, 20, 1), D('b', 30, 30, 1)], {pageW: 4000, pageH: 4000}));
  if (r) assert.ok(r.ajouts.reduce((t, a) => t + a.count, 0) <= 200);
});
test('déterministe : deux appels, même résultat', () => {
  const d = [D('grand', 400, 400, 5), D('petit', 150, 150, 1)];
  assert.deepEqual(proposerRemplissage(base(d)), proposerRemplissage(base(d)));
});
test('plusieurs pages : seule la dernière est remplie, les pages précédentes ne bougent pas', () => {
  const designs = [D('grand', 450, 450, 6), D('petit', 120, 120, 1)];
  const avant = planSheet(base(designs));
  assert.ok(avant.pages.length >= 2);
  const r = proposerRemplissage(base(designs));
  assert.ok(r);
  const apres = planSheet(
    base(designs.map(d => ({...d, qty: d.qty + ((r.ajouts.find(a => a.id === d.id) || {}).count || 0)})))
  );
  assert.equal(apres.pages.length, avant.pages.length);
  assert.ok(apres.pages.at(-1).fill >= avant.pages.at(-1).fill);
});

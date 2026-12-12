import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  instantane,
  restaurer,
  appliquerLargeur,
  appliquerQuantite,
  appliquerRotation,
  selectionnerProblemes,
  sourcesADetourer,
  PileAnnuler,
  LARGEUR_MIN,
  LARGEUR_MAX
} from '../js/lot.js';

const mk = () => [
  {id: 1, name: 'a', widthIn: 2, qty: 1, rotate: true, source: {id: 's1', fondEtat: () => 'opaque'}},
  {id: 2, name: 'b', widthIn: 3, qty: 4, rotate: false, source: {id: 's2', fondEtat: () => 'transparent'}},
  {id: 3, name: 'c', widthIn: 4, qty: 2, rotate: true, source: {id: 's1', fondEtat: () => 'opaque'}}
];

test('même largeur pour la sélection seulement, les autres ne bougent pas', () => {
  const e = mk();
  const n = appliquerLargeur(e, new Set([1, 2]), 3.5);
  assert.equal(n, 2);
  assert.deepEqual(
    e.map(x => x.widthIn),
    [3.5, 3.5, 4]
  );
});
test('la largeur est bornée (jamais 0, jamais énorme) et arrondie au centième', () => {
  const e = mk();
  appliquerLargeur(e, new Set([1]), 0);
  assert.equal(e[0].widthIn, LARGEUR_MIN);
  appliquerLargeur(e, new Set([1]), 999);
  assert.equal(e[0].widthIn, LARGEUR_MAX);
  appliquerLargeur(e, new Set([1]), 2.3456);
  assert.equal(e[0].widthIn, 2.35);
  appliquerLargeur(e, new Set([1]), NaN);
  assert.equal(e[0].widthIn, 2.35, 'NaN ignoré');
});
test('même quantité : entier ≥ 0, bornée', () => {
  const e = mk();
  appliquerQuantite(e, new Set([1, 3]), 12);
  assert.deepEqual(
    e.map(x => x.qty),
    [12, 4, 12]
  );
  appliquerQuantite(e, new Set([2]), -5);
  assert.equal(e[1].qty, 0);
  appliquerQuantite(e, new Set([2]), 7.8);
  assert.equal(e[1].qty, 8);
  appliquerQuantite(e, new Set([2]), 1e9);
  assert.equal(e[1].qty, 9999);
});
test('rotation : tout activer, ou tout couper si déjà tout activé', () => {
  const e = mk();
  assert.equal(appliquerRotation(e, new Set([1, 2, 3])), true);
  assert.deepEqual(
    e.map(x => x.rotate),
    [true, true, true]
  );
  assert.equal(appliquerRotation(e, new Set([1, 2, 3])), false);
  assert.deepEqual(
    e.map(x => x.rotate),
    [false, false, false]
  );
});
test("annuler global : restaure largeur, quantité et rotation d'avant", () => {
  const e = mk(),
    snap = instantane(e);
  appliquerLargeur(e, new Set([1, 2, 3]), 5);
  appliquerQuantite(e, new Set([1, 2, 3]), 20);
  appliquerRotation(e, new Set([1, 2, 3]));
  restaurer(e, snap);
  assert.deepEqual(
    e.map(x => [x.widthIn, x.qty, x.rotate]),
    [
      [2, 1, true],
      [3, 4, false],
      [4, 2, true]
    ]
  );
});
test('le snapshot est une copie : modifier après ne le change pas', () => {
  const e = mk(),
    snap = instantane(e);
  e[0].widthIn = 9;
  assert.equal(snap[0].widthIn, 2);
});
test('« sélectionner les problèmes » : seulement ceux avec un vrai souci, pas les simples infos', () => {
  const e = mk(),
    pb = {1: [{gravite: 'bad'}], 2: [{gravite: 'info'}], 3: [{gravite: 'warn'}]};
  assert.deepEqual([...selectionnerProblemes(e, x => pb[x.id])].sort(), [1, 3]);
  assert.deepEqual([...selectionnerProblemes(e, () => [])], []);
});
test('détourage en lot : chaque image à fond plein une seule fois, même partagée par 2 designs', () => {
  const e = mk();
  const l = sourcesADetourer(e, new Set([1, 2, 3]));
  assert.deepEqual(
    l.map(s => s.id),
    ['s1']
  );
  assert.deepEqual(sourcesADetourer(e, new Set([2])), []);
});
test('pile Annuler : dernier fait, premier défait ; vide = rien', async () => {
  const p = new PileAnnuler();
  const log = [];
  assert.equal(await p.annuler(), null);
  p.empiler('A', () => log.push('a'));
  p.empiler('B', () => log.push('b'));
  assert.equal(p.dernier(), 'B');
  assert.equal(await p.annuler(), 'B');
  assert.equal(await p.annuler(), 'A');
  assert.deepEqual(log, ['b', 'a']);
  assert.equal(p.dernier(), null);
});
test('la pile garde au plus 20 actions', () => {
  const p = new PileAnnuler();
  for (let i = 0; i < 30; i++) p.empiler('x' + i, () => {});
  assert.equal(p.taille, 20);
  assert.equal(p.dernier(), 'x29');
});

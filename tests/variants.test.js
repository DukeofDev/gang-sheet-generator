import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planVariants, VARIANT_SIZES} from '../js/variants.js';

const src = (id, srcPx) => ({id, srcPx});
const e = (id, name, widthIn, s, qty = 1) => ({id, name, widthIn, qty, rotate: true, source: s});

test('par défaut 2, 3 et 4 po', () => {
  assert.deepEqual(VARIANT_SIZES, [2, 3, 4]);
});
test('crée une variante par taille manquante, avec la même image source (pas de réimport)', () => {
  const s = src('s1', 2400),
    l = [e(1, 'chat', 3, s, 5)];
  const p = planVariants(l, new Set([1]), [2, 3, 4]);
  assert.deepEqual(
    p.map(x => x.widthIn),
    [2, 4]
  );
  assert.ok(p.every(x => x.fromId === 1));
  assert.deepEqual(
    p.map(x => x.name),
    ['chat 2 po', 'chat 4 po']
  );
  assert.ok(
    p.every(x => x.qty === 5),
    'garde la quantité de départ'
  );
});
test('ne recrée pas une taille déjà présente pour la même image (même ré-exécutée)', () => {
  const s = src('s1', 2400),
    l = [e(1, 'chat', 3, s), e(2, 'chat 2 po', 2, s)];
  assert.deepEqual(
    planVariants(l, new Set([1]), [2, 3, 4]).map(x => x.widthIn),
    [4]
  );
});
test('une autre image avec la même taille ne bloque pas', () => {
  const l = [e(1, 'a', 3, src('s1', 2400)), e(2, 'b', 2, src('s2', 2400))];
  assert.deepEqual(
    planVariants(l, new Set([1]), [2]).map(x => x.widthIn),
    [2]
  );
});
test("plusieurs designs sélectionnés : variantes de chacun, dans l'ordre", () => {
  const l = [e(1, 'a', 3, src('s1', 2400)), e(2, 'b', 3, src('s2', 2400))];
  const p = planVariants(l, new Set([1, 2]), [2, 4]);
  assert.deepEqual(
    p.map(x => x.name),
    ['a 2 po', 'a 4 po', 'b 2 po', 'b 4 po']
  );
});
test('signale les variantes trop grandes pour la résolution (sous 200 DPI), sans les bloquer', () => {
  const l = [e(1, 'petit', 2, src('s1', 600))]; // 600 px : 300 DPI à 2 po, 150 DPI à 4 po
  const p = planVariants(l, new Set([1]), [3, 4]);
  assert.deepEqual(
    p.map(x => [x.widthIn, x.lowDpi]),
    [
      [3, false],
      [4, true]
    ]
  );
});
test("un SVG n'a jamais de problème de DPI", () => {
  const l = [e(1, 'logo', 2, src('s1', Infinity))];
  const p = planVariants(l, new Set([1]), [4, 20]);
  assert.ok(p.every(x => !x.lowDpi));
});
test('tailles invalides ignorées, doublons fusionnés, tri croissant', () => {
  const l = [e(1, 'a', 10, src('s1', 9000))];
  assert.deepEqual(
    planVariants(l, new Set([1]), [4, 'x', -1, 0, 3, 3, 99]).map(x => x.widthIn),
    [3, 4]
  );
});
test("le nom ne s'accumule pas : « chat 3 po » → « chat 2 po », pas « chat 3 po 2 po »", () => {
  const l = [e(1, 'chat 3 po', 3, src('s1', 2400))];
  assert.equal(planVariants(l, new Set([1]), [2])[0].name, 'chat 2 po');
});
test('tailles décimales : nom lisible en français', () => {
  const l = [e(1, 'a', 3, src('s1', 2400))];
  assert.equal(planVariants(l, new Set([1]), [2.5])[0].name, 'a 2,5 po');
});
test('rien de sélectionné → rien à faire', () => {
  assert.deepEqual(planVariants([e(1, 'a', 3, src('s', 2400))], new Set(), [2]), []);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  heightIn,
  changeWidth,
  changeHeight,
  inchesPourDpi,
  restoreOriginalProportions,
  isStretched,
  HEIGHT_SCALE_MIN,
  HEIGHT_SCALE_MAX
} from '../js/size.js';

const e = (w, heightScale, ratio = 2) => ({widthIn: w, heightScale, source: {ratio}});

test("hauteur = largeur ÷ ratio de l'image, × étirement (1 par défaut)", () => {
  assert.equal(heightIn(e(4, undefined)), 2);
  assert.equal(heightIn(e(4, 1)), 2);
  assert.equal(heightIn(e(4, 1.5)), 3);
});
test('lié : changer la largeur change la hauteur dans les mêmes proportions', () => {
  const x = e(4, 1);
  changeWidth(x, 6, true);
  assert.equal(x.widthIn, 6);
  assert.equal(heightIn(x), 3);
  assert.equal(x.heightScale, 1);
});
test('lié : changer la hauteur change la largeur', () => {
  const x = e(4, 1);
  changeHeight(x, 1, true);
  assert.equal(heightIn(x), 1);
  assert.equal(x.widthIn, 2);
});
test("lié garde l'étirement déjà choisi", () => {
  const x = e(4, 1.5);
  changeWidth(x, 8, true);
  assert.equal(x.heightScale, 1.5);
  assert.equal(heightIn(x), 6);
});
test("délié : changer la largeur ne touche pas la hauteur (l'image s'étire)", () => {
  const x = e(4, 1);
  changeWidth(x, 6, false);
  assert.equal(x.widthIn, 6);
  assert.equal(heightIn(x), 2);
  assert.ok(Math.abs(x.heightScale - 2 / 3) < 1e-9);
});
test('délié : changer la hauteur ne touche pas la largeur', () => {
  const x = e(4, 1);
  changeHeight(x, 4, false);
  assert.equal(x.widthIn, 4);
  assert.equal(heightIn(x), 4);
  assert.equal(x.heightScale, 2);
});
test('valeurs invalides ignorées (NaN, 0, négatif)', () => {
  const x = e(4, 1);
  for (const v of [NaN, 0, -3, Infinity]) {
    assert.equal(changeWidth(x, v, true), false);
    assert.equal(changeHeight(x, v, false), false);
  }
  assert.deepEqual([x.widthIn, x.heightScale], [4, 1]);
});
test('bornes : largeur 0,25 à 40 po, hauteur au moins 0,25 po', () => {
  const x = e(4, 1);
  changeWidth(x, 100, true);
  assert.equal(x.widthIn, 40);
  changeWidth(x, 0.01, true);
  assert.equal(x.widthIn, 0.25);
  const y = e(4, 1);
  changeHeight(y, 0.01, true);
  assert.ok(heightIn(y) >= 0.25 - 1e-9);
});
test('étirement limité (jamais plus de ×5 ni moins de ×0,2) quand on délie', () => {
  const x = e(4, 1);
  changeHeight(x, 100, false);
  assert.equal(x.heightScale, HEIGHT_SCALE_MAX);
  assert.equal(x.widthIn, 4);
  const y = e(4, 1);
  changeHeight(y, 0.25, false);
  assert.ok(y.heightScale >= HEIGHT_SCALE_MIN);
});
test("« proportions d'origine » remet l'étirement à 1 en gardant la largeur", () => {
  const x = e(4, 1.5);
  assert.equal(isStretched(x), true);
  restoreOriginalProportions(x);
  assert.equal(x.heightScale, 1);
  assert.equal(x.widthIn, 4);
  assert.equal(isStretched(x), false);
  assert.equal(isStretched(e(4, undefined)), false);
  assert.equal(isStretched(e(4, 1.0000001)), false);
});
test('DPI : la plus mauvaise des deux directions compte (largeur équivalente)', () => {
  // image 2:1 ; 4 po large mais 1 po haut = la hauteur est étirée ×(2 po de hauteur d'origine / 1 po)… équivalent 4 po de large en hauteur
  assert.equal(inchesPourDpi(e(4, 1)), 4);
  assert.equal(inchesPourDpi(e(4, 0.5)), 4); // hauteur 1 po ↔ largeur équivalente 2 po : la largeur (4) est la plus étirée
  assert.equal(inchesPourDpi(e(2, 2)), 4); // hauteur 2 po ↔ équivalent 4 po de large : la hauteur est la plus étirée
});

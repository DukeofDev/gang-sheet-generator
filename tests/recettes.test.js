import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  RECETTES,
  recetteParId,
  chargerRecettes,
  enregistrerRecette,
  supprimerRecette,
  recetteDepuisReglages,
  tousLesChoix
} from '../js/recettes.js';
import {PRESETS} from '../js/sheets.js';
import {MODES} from '../js/prefs.js';

const faux = (init = {}) => {
  const m = {...init};
  return {
    getItem: k => (k in m ? m[k] : null),
    setItem: (k, v) => {
      m[k] = String(v);
    },
    m
  };
};

test('les 5 recettes demandées existent, avec des réglages valides', () => {
  assert.deepEqual(
    RECETTES.map(r => r.label),
    ['Pack Etsy sublimation', 'Gang sheet DTF', 'Stickers', 'Mug / tumbler', 'T-shirt']
  );
  for (const r of RECETTES) {
    assert.ok(
      PRESETS.some(p => p.id === r.sheet),
      r.id + ' : feuille connue'
    );
    assert.ok(r.mode in MODES);
    assert.ok(r.tailles.length >= 1 && r.tailles.every(t => t > 0 && t <= 22), r.id + ' : tailles proposées');
    assert.ok(Object.values(r.sorties).some(Boolean), r.id + ' : au moins un export');
    assert.ok(r.description.length > 10);
  }
});
test('Sublimation = miroir ; DTF = grande feuille sans miroir', () => {
  const s = recetteParId('etsy-sublimation'),
    d = recetteParId('dtf');
  assert.equal(s.mirror, true);
  assert.equal(s.mode, 'sublimation');
  assert.equal(d.mirror, false);
  assert.equal(d.sheet, '22x24');
});
test('le pack Etsy propose 2, 3 et 4 po', () => {
  assert.deepEqual(recetteParId('etsy-sublimation').tailles, [2, 3, 4]);
});
test('recetteParId : inconnue → undefined ; cherche aussi dans les recettes perso', () => {
  assert.equal(recetteParId('nimporte'), undefined);
  const perso = [{id: 'perso-a', label: 'A'}];
  assert.equal(recetteParId('perso-a', perso).label, 'A');
});
test('recette perso : créée depuis les réglages, validée, rangée en stockage', () => {
  const st = faux();
  const r = recetteDepuisReglages({
    nom: '  Mon pack  été ',
    mode: 'dtf',
    sheet: '11x17',
    mirror: false,
    margin: '5',
    gap: '4',
    tailles: [3, 5],
    sorties: {indiv: true, svg: false, png: true, psd: false, pdf: true}
  });
  assert.equal(r.label, 'Mon pack été');
  assert.match(r.id, /^perso-/);
  assert.equal(r.perso, true);
  const liste = enregistrerRecette(st, r);
  assert.equal(liste.length, 1);
  assert.deepEqual(chargerRecettes(st), liste);
});
test('enregistrer sous le même nom remplace au lieu de dupliquer', () => {
  const st = faux();
  const base = {
    nom: 'Pack',
    mode: 'sublimation',
    sheet: '8.5x11',
    mirror: true,
    margin: '5',
    gap: '3',
    tailles: [2],
    sorties: {png: true}
  };
  enregistrerRecette(st, recetteDepuisReglages(base));
  const liste = enregistrerRecette(st, recetteDepuisReglages({...base, sheet: '13x19'}));
  assert.equal(liste.length, 1);
  assert.equal(liste[0].sheet, '13x19');
});
test('supprimer une recette perso', () => {
  const st = faux();
  const r = recetteDepuisReglages({
    nom: 'X',
    mode: 'dtf',
    sheet: '22x24',
    mirror: false,
    margin: '6',
    gap: '4',
    tailles: [3],
    sorties: {png: true}
  });
  enregistrerRecette(st, r);
  assert.deepEqual(supprimerRecette(st, r.id), []);
  assert.deepEqual(chargerRecettes(st), []);
});
test("stockage abîmé ou recette invalide : ignorée, jamais d'exception", () => {
  assert.deepEqual(chargerRecettes(faux({'gsg.recettes': '{pas du json'})), []);
  const st = faux({
    'gsg.recettes': JSON.stringify([
      {id: 'perso-z', label: 'Z', sheet: 'inconnue', mode: 'dtf', tailles: [1], sorties: {png: true}},
      null,
      5
    ])
  });
  assert.deepEqual(chargerRecettes(st), []);
});
test('recetteDepuisReglages refuse un nom vide et nettoie les tailles', () => {
  assert.throws(
    () =>
      recetteDepuisReglages({
        nom: '   ',
        mode: 'dtf',
        sheet: '22x24',
        mirror: false,
        margin: '6',
        gap: '4',
        tailles: [3],
        sorties: {png: true}
      }),
    /nom/i
  );
  const r = recetteDepuisReglages({
    nom: 'T',
    mode: 'dtf',
    sheet: '22x24',
    mirror: false,
    margin: '6',
    gap: '4',
    tailles: [5, -1, 'x', 3, 3, 0],
    sorties: {png: true}
  });
  assert.deepEqual(r.tailles, [3, 5]);
});
test("un stockage qui refuse l'écriture ne casse rien", () => {
  const st = {
    getItem: () => null,
    setItem: () => {
      throw new Error('plein');
    }
  };
  const r = recetteDepuisReglages({
    nom: 'Y',
    mode: 'dtf',
    sheet: '22x24',
    mirror: false,
    margin: '6',
    gap: '4',
    tailles: [3],
    sorties: {png: true}
  });
  assert.throws(() => enregistrerRecette(st, r), /enregistr/i);
});
test('tousLesChoix : recettes intégrées puis personnelles', () => {
  const st = faux();
  enregistrerRecette(
    st,
    recetteDepuisReglages({
      nom: 'Perso',
      mode: 'dtf',
      sheet: '22x24',
      mirror: false,
      margin: '6',
      gap: '4',
      tailles: [3],
      sorties: {png: true}
    })
  );
  const t = tousLesChoix(st);
  assert.equal(t.length, RECETTES.length + 1);
  assert.equal(t.at(-1).label, 'Perso');
});

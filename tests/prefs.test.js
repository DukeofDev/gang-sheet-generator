import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chargerPrefs, enregistrerPrefs, DEFAUTS, MODES, reglagesDuMode} from '../js/prefs.js';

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

test("sans rien d'enregistré : les défauts, Graphite menthe, Sublimation", () => {
  const p = chargerPrefs(faux());
  assert.deepEqual(p, DEFAUTS);
  assert.equal(p.theme, 'graphite-menthe');
  assert.equal(p.mode, 'sublimation');
  assert.equal(p.scheme, 'auto');
});
test("on retrouve ce qu'on a enregistré (feuille, marge, espace, mode, thème)", () => {
  const s = faux();
  assert.equal(
    enregistrerPrefs(s, {
      ...DEFAUTS,
      theme: 'lavande',
      mode: 'dtf',
      sheet: '22x24',
      margin: '5',
      gap: '2,5',
      scheme: 'sombre'
    }),
    true
  );
  assert.deepEqual(chargerPrefs(s), {
    ...DEFAUTS,
    theme: 'lavande',
    mode: 'dtf',
    sheet: '22x24',
    margin: '5',
    gap: '2,5',
    scheme: 'sombre'
  });
});
test('valeurs invalides ou JSON cassé : retombe sur les défauts, sans planter', () => {
  assert.deepEqual(chargerPrefs(faux({'gsg.prefs': '{pas du json'})), DEFAUTS);
  const p = chargerPrefs(
    faux({
      'gsg.prefs': JSON.stringify({
        theme: 'rose-bonbon',
        mode: 'x',
        sheet: '99x99',
        margin: '-3',
        gap: 'abc',
        scheme: 'bizarre'
      })
    })
  );
  assert.deepEqual(p, DEFAUTS);
});
test("stockage indisponible : pas d'exception, enregistrer renvoie false", () => {
  const casse = {
    getItem() {
      throw new Error('non');
    },
    setItem() {
      throw new Error('quota');
    }
  };
  assert.deepEqual(chargerPrefs(casse), DEFAUTS);
  assert.equal(enregistrerPrefs(casse, DEFAUTS), false);
  assert.deepEqual(chargerPrefs(null), DEFAUTS);
});
test('modes : sublimation = miroir + 13×19, DTF = sans miroir + 22×24', () => {
  assert.deepEqual(reglagesDuMode('sublimation'), {mirror: true, sheet: '13x19'});
  assert.deepEqual(reglagesDuMode('dtf'), {mirror: false, sheet: '22x24'});
  assert.deepEqual(Object.keys(MODES), ['sublimation', 'dtf']);
  assert.deepEqual(reglagesDuMode('inconnu'), reglagesDuMode('sublimation'));
});

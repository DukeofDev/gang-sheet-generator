import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadPrefs, savePrefs, DEFAULTS, MODES, modeSettings} from '../js/prefs.js';

const fakeStorage = (init = {}) => {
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
  const p = loadPrefs(fakeStorage());
  assert.deepEqual(p, DEFAULTS);
  assert.equal(p.theme, 'graphite-menthe');
  assert.equal(p.mode, 'sublimation');
  assert.equal(p.scheme, 'auto');
});
test("on retrouve ce qu'on a enregistré (feuille, marge, espace, mode, thème)", () => {
  const s = fakeStorage();
  assert.equal(
    savePrefs(s, {
      ...DEFAULTS,
      theme: 'lavande',
      mode: 'dtf',
      sheet: '22x24',
      margin: '5',
      gap: '2,5',
      scheme: 'dark'
    }),
    true
  );
  assert.deepEqual(loadPrefs(s), {
    ...DEFAULTS,
    theme: 'lavande',
    mode: 'dtf',
    sheet: '22x24',
    margin: '5',
    gap: '2,5',
    scheme: 'dark'
  });
});
test('valeurs invalides ou JSON cassé : retombe sur les défauts, sans planter', () => {
  assert.deepEqual(loadPrefs(fakeStorage({'gsg.prefs': '{pas du json'})), DEFAULTS);
  const p = loadPrefs(
    fakeStorage({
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
  assert.deepEqual(p, DEFAULTS);
});
test("stockage indisponible : pas d'exception, enregistrer renvoie false", () => {
  const corrupted = {
    getItem() {
      throw new Error('non');
    },
    setItem() {
      throw new Error('quota');
    }
  };
  assert.deepEqual(loadPrefs(corrupted), DEFAULTS);
  assert.equal(savePrefs(corrupted, DEFAULTS), false);
  assert.deepEqual(loadPrefs(null), DEFAULTS);
});
test('modes : sublimation = miroir + 13×19, DTF = sans miroir + 22×24', () => {
  assert.deepEqual(modeSettings('sublimation'), {mirror: true, sheet: '13x19'});
  assert.deepEqual(modeSettings('dtf'), {mirror: false, sheet: '22x24'});
  assert.deepEqual(Object.keys(MODES), ['sublimation', 'dtf']);
  assert.deepEqual(modeSettings('inconnu'), modeSettings('sublimation'));
});

test('prefs: the language choice is kept when valid and falls back to auto otherwise', () => {
  const store = value => ({getItem: () => JSON.stringify(value)});
  assert.equal(loadPrefs(store({language: 'en'})).language, 'en');
  assert.equal(loadPrefs(store({language: 'fr'})).language, 'fr');
  assert.equal(loadPrefs(store({language: 'de'})).language, 'auto');
  assert.equal(loadPrefs(store({})).language, 'auto');
});

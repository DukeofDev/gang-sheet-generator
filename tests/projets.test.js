import test from 'node:test';
import assert from 'node:assert/strict';
import {empaqueter, deballer, FORMAT} from '../js/fichier-projet.js';
import {Bibliotheque, nomCopie, nomVersion, aElaguer, MAX_VERSIONS} from '../js/bibliotheque.js';
import {packProject, readProject} from '../js/project.js';
import {buildZip} from '../js/zip.js';
import {readZip} from '../js/zipread.js';

const rec = (id, extra = {}) => ({
  id,
  name: 'logo' + id + '.png',
  kind: 'raster',
  blob: new Blob([Uint8Array.from([1, 2, 3, id])], {type: 'image/png'}),
  rmbg: true,
  tol: 30,
  shrink: 1,
  contig: true,
  trim: false,
  feather: 1,
  fixSeuil: false,
  fixNet: false,
  fixDebruit: 1,
  fixNettete: 2,
  usesvg: false,
  vopts: {ncol: 16},
  maskRuns: Uint32Array.from([0, 2, 2, 1]),
  manual: 2,
  traced: null,
  ...extra
});
const projet = () =>
  packProject({
    settings: {
      sheet: '13x19',
      margin: '6,35',
      gap: '3',
      bord: '2',
      bordCol: '#000000',
      decoupe: true,
      pack: 'été',
      mirror: true
    },
    entries: [
      {id: 1, source: {id: 7}, name: 'a', widthIn: 3, qty: 5, rotate: true},
      {id: 2, source: {id: 8}, name: 'b', widthIn: 1.5, qty: 1, rotate: false}
    ]
  });
const octets = async fichiers => new Uint8Array(await (await buildZip(fichiers)).arrayBuffer());

test('readProject garde le contour et les lignes de découpe', () => {
  const s = readProject(JSON.parse(JSON.stringify(projet()))).settings;
  assert.equal(s.bord, '2');
  assert.equal(s.bordCol, '#000000');
  assert.equal(s.decoupe, true);
});
test('fichier projet : aller-retour complet (réglages, designs, images, masque)', async () => {
  const f = await empaqueter({
    project: projet(),
    records: [
      rec(7),
      rec(8, {
        kind: 'svg',
        name: 'v.svg',
        blob: new Blob(['<svg/>'], {type: 'image/svg+xml'}),
        maskRuns: null
      })
    ]
  });
  assert.ok(f.some(x => x.name === 'projet.json'));
  const back = deballer(await readZip(await octets(f)));
  assert.deepEqual(
    back.project.entries.map(e => [e.id, e.sourceId, e.widthIn, e.qty, e.rotate]),
    [
      [1, 7, 3, 5, true],
      [2, 8, 1.5, 1, false]
    ]
  );
  assert.equal(back.project.settings.pack, 'été');
  assert.equal(back.project.settings.bord, '2');
  const r7 = back.records.find(r => r.id === 7),
    r8 = back.records.find(r => r.id === 8);
  assert.deepEqual([...r7.maskRuns], [0, 2, 2, 1]);
  assert.ok(r7.maskRuns instanceof Uint32Array);
  assert.equal(r7.fixDebruit, 1);
  assert.equal(r7.fixNettete, 2);
  assert.deepEqual([...new Uint8Array(await r7.blob.arrayBuffer())], [1, 2, 3, 7]);
  assert.equal(r7.blob.type, 'image/png');
  assert.equal(await r8.blob.text(), '<svg/>');
  assert.equal(r8.maskRuns, null);
  assert.equal(r8.blob.type, 'image/svg+xml');
});
test("fichier projet : les images portent leur vraie extension, même si le nom n'en a pas", async () => {
  const f = await empaqueter({
    project: projet(),
    records: [
      rec(7, {name: 'logo'}),
      rec(8, {name: 'v', blob: new Blob(['<svg/>'], {type: 'image/svg+xml'})})
    ]
  });
  assert.deepEqual(
    f.map(x => x.name),
    ['projet.json', 'images/7.png', 'images/8.svg']
  );
  const back = deballer(await readZip(await octets(f)));
  assert.equal(back.records[0].blob.type, 'image/png');
});
test('fichier projet : un ZIP quelconque est refusé avec un message clair', async () => {
  const z = await readZip(await octets([{name: 'a.txt', data: Uint8Array.from([65])}]));
  assert.throws(() => deballer(z), /pas un projet/);
});
test('fichier projet : JSON abîmé, mauvaise version, image manquante', async () => {
  const txt = o => new TextEncoder().encode(JSON.stringify(o));
  assert.throws(
    () => deballer([{name: 'projet.json', data: new TextEncoder().encode('{pas du json')}]),
    /abîmé/
  );
  assert.throws(
    () =>
      deballer([
        {name: 'projet.json', data: txt({format: FORMAT, version: 99, project: projet(), sources: []})}
      ]),
    /version/i
  );
  const f = await empaqueter({project: projet(), records: [rec(7), rec(8)]});
  const sans = (await readZip(await octets(f))).filter(x => !x.name.includes('8'));
  assert.throws(() => deballer(sans), /image manquante/i);
});
test('fichier projet : un projet sans design est refusé', async () => {
  const vide = packProject({settings: {}, entries: []});
  assert.throws(() => deballer(await_sync(vide)), /vide|aucun design/i);
});
function await_sync(project) {
  return [
    {
      name: 'projet.json',
      data: new TextEncoder().encode(JSON.stringify({format: FORMAT, version: 1, project, sources: []}))
    }
  ];
}

/* ---------- Bibliothèque : versions, copies, modèles ---------- */
const fauxStore = () => {
  const m = {};
  const t = s => m[s] || (m[s] = new Map());
  return {
    put: async (s, k, v) => {
      t(s).set(k, v);
    },
    get: async (s, k) => (t(s).has(k) ? t(s).get(k) : null),
    del: async (s, k) => {
      t(s).delete(k);
    },
    all: async s => [...t(s).values()],
    size: s => t(s).size
  };
};

test('nomCopie : « X (copie) », puis « X (copie 2) », sans écraser personne', () => {
  assert.equal(nomCopie('Été', []), 'Été (copie)');
  assert.equal(nomCopie('Été', ['Été (copie)']), 'Été (copie 2)');
  assert.equal(nomCopie('Été (copie)', ['Été (copie)']), 'Été (copie 2)');
  assert.equal(nomCopie('', []), 'Projet (copie)');
});
test('nomVersion : date et heure lisibles', () =>
  assert.match(nomVersion(new Date(2026, 11, 12, 1, 5)), /12.*déc.*01.*05|2026-12-12/i));
test('aElaguer : garde les MAX_VERSIONS plus récentes versions, jamais les copies ni les modèles', () => {
  const metas = [];
  for (let i = 0; i < MAX_VERSIONS + 3; i++) metas.push({id: 'v' + i, type: 'version', date: i});
  metas.push({id: 'm', type: 'modele', date: -5}, {id: 'c', type: 'copie', date: -9});
  assert.deepEqual(aElaguer(metas).sort(), ['v0', 'v1', 'v2']);
  assert.deepEqual(aElaguer(metas.slice(0, 4)), []);
});
test("Bibliotheque : enregistrer, lister (récent d'abord), ouvrir, supprimer", async () => {
  const st = fauxStore(),
    b = new Bibliotheque(st);
  const a = await b.enregistrer({
    type: 'copie',
    nom: 'Été (copie)',
    project: projet(),
    records: [rec(7), rec(8)],
    now: 1000
  });
  await b.enregistrer({
    type: 'modele',
    nom: 'Modèle mug',
    project: projet(),
    records: [rec(7), rec(8)],
    now: 2000
  });
  const l = await b.lister();
  assert.deepEqual(
    l.map(x => x.nom),
    ['Modèle mug', 'Été (copie)']
  );
  assert.equal(l[0].nbDesigns, 2);
  assert.ok(l[0].octets > 0);
  assert.equal(l[0].type, 'modele');
  assert.ok(!('records' in l[0]) && !('project' in l[0])); // la liste reste légère : pas d'images
  const o = await b.ouvrir(a.id);
  assert.equal(o.project.entries.length, 2);
  assert.equal(o.records.length, 2);
  await b.supprimer(a.id);
  assert.equal((await b.lister()).length, 1);
  assert.equal(st.size('library'), 1);
  assert.equal(await b.ouvrir(a.id), null);
});
test('Bibliotheque : les vieilles versions sont élaguées, les modèles restent', async () => {
  const st = fauxStore(),
    b = new Bibliotheque(st);
  await b.enregistrer({type: 'modele', nom: 'M', project: projet(), records: [rec(7)], now: 1});
  for (let i = 0; i < MAX_VERSIONS + 4; i++)
    await b.enregistrer({type: 'version', nom: 'v' + i, project: projet(), records: [rec(7)], now: 10 + i});
  const l = await b.lister(),
    vs = l.filter(x => x.type === 'version');
  assert.equal(vs.length, MAX_VERSIONS);
  assert.equal(vs[vs.length - 1].nom, 'v4');
  assert.equal(l.filter(x => x.type === 'modele').length, 1);
  assert.equal(st.size('library'), MAX_VERSIONS + 1);
});
test('Bibliotheque : un enregistrement abîmé ne casse pas la liste', async () => {
  const st = fauxStore(),
    b = new Bibliotheque(st);
  await b.enregistrer({type: 'copie', nom: 'ok', project: projet(), records: [rec(7)], now: 1});
  await st.put('libmeta', 'x', null);
  await st.put('libmeta', 'y', {id: 'y'});
  assert.deepEqual(
    (await b.lister()).map(x => x.nom),
    ['ok']
  );
});

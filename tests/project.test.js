import test from 'node:test';
import assert from 'node:assert/strict';
import {SCHEMA, packSource, packProject, readProject, Autosaver} from '../js/project.js';

const src = (id, extra = {}) => ({
  id,
  name: 'logo ' + id,
  kind: 'raster',
  blob: new Blob(['x']),
  rmbg: true,
  tol: 30,
  shrink: 1,
  contig: true,
  trim: true,
  feather: 2,
  useSvg: false,
  vectorOptions: {ncol: 16, simp: 40, minArea: 10, noise: 2},
  mask: Uint8Array.from([1, 1, 0, 0, 1]),
  manual: 2,
  traced: null,
  svgRaw: null,
  ...extra
});

test('packSource : réglages et masque compressé, sans les gros objets du navigateur', () => {
  const r = packSource(src(7));
  assert.equal(r.id, 7);
  assert.equal(r.tol, 30);
  assert.equal(r.feather, 2);
  assert.equal(r.manual, 2);
  assert.deepEqual([...r.maskRuns], [0, 2, 2, 1]);
  assert.ok(r.blob instanceof Blob);
  assert.equal(packSource(src(8, {mask: null})).maskRuns, null);
});

test('packProject / readProject : les designs gardent leur ordre, leur taille et leur quantité', () => {
  const rec = packProject({
    settings: {sheet: '13x19', margin: '6,35', gap: '3', mirror: true, pack: 'hiver'},
    entries: [
      {id: 1, source: {id: 7}, name: 'a', widthIn: 3, qty: 5, rotate: true},
      {id: 2, source: {id: 8}, name: 'b', widthIn: 1.5, qty: 1, rotate: false}
    ]
  });
  assert.equal(rec.schema, SCHEMA);
  const back = readProject(JSON.parse(JSON.stringify(rec)));
  assert.deepEqual(
    back.entries.map(e => [e.id, e.sourceId, e.name, e.widthIn, e.qty, e.rotate]),
    [
      [1, 7, 'a', 3, 5, true],
      [2, 8, 'b', 1.5, 1, false]
    ]
  );
  assert.equal(back.settings.sheet, '13x19');
  assert.equal(back.settings.mirror, true);
  assert.equal(back.settings.pack, 'hiver');
});

test("readProject : un enregistrement d'une autre version ou abîmé est refusé", () => {
  assert.equal(readProject(null), null);
  assert.equal(readProject({schema: 999, entries: []}), null);
  assert.equal(readProject({schema: SCHEMA, entries: 'oups'}), null);
  const ok = readProject({
    schema: SCHEMA,
    settings: {},
    entries: [{id: 1, sourceId: 2, name: 'x', widthIn: -4, qty: -2, rotate: 1}]
  });
  assert.deepEqual(
    [ok.entries[0].widthIn > 0, ok.entries[0].qty >= 0, ok.entries[0].rotate],
    [true, true, true]
  );
});

function fakeStore() {
  const data = {project: new Map(), sources: new Map()};
  return {
    data,
    async put(s, k, v) {
      data[s].set(k, v);
    },
    async get(s, k) {
      return data[s].get(k) ?? null;
    },
    async del(s, k) {
      data[s].delete(k);
    },
    async clear() {
      data.project.clear();
      data.sources.clear();
    },
    async all(s) {
      return [...data[s].values()];
    }
  };
}

test('sauvegarde auto : seuls les designs modifiés sont réécrits', async () => {
  const store = fakeStore(),
    sources = new Map([
      [1, src(1)],
      [2, src(2)]
    ]);
  let writes = 0;
  const put = store.put;
  store.put = async (s, k, v) => {
    if (s === 'sources') writes++;
    return put(s, k, v);
  };
  const a = new Autosaver(store, {
    getProject: () => ({
      settings: {},
      entries: [{id: 1, source: sources.get(1), name: 'a', widthIn: 2, qty: 1, rotate: true}]
    }),
    getSource: id => sources.get(id)
  });
  a.markSource(1);
  a.markSource(2);
  await a.flush();
  assert.equal(writes, 2);
  assert.equal(store.data.sources.size, 2);
  a.markProject();
  await a.flush();
  assert.equal(writes, 2, "rien d'autre à écrire");
  a.markSource(2);
  await a.flush();
  assert.equal(writes, 3);
});

test('sauvegarde auto : retirer un design supprime sa copie et charger relit tout', async () => {
  const store = fakeStore(),
    sources = new Map([
      [1, src(1)],
      [2, src(2)]
    ]);
  const a = new Autosaver(store, {
    getProject: () => ({
      settings: {sheet: '8.5x11'},
      entries: [{id: 5, source: sources.get(1), name: 'a', widthIn: 2, qty: 3, rotate: true}]
    }),
    getSource: id => sources.get(id)
  });
  a.markSource(1);
  a.markSource(2);
  a.markProject();
  await a.flush();
  a.removeSource(2);
  await a.flush();
  assert.equal(store.data.sources.size, 1);
  const loaded = await a.load();
  assert.equal(loaded.project.entries[0].qty, 3);
  assert.deepEqual(
    loaded.sources.map(s => s.id),
    [1]
  );
  await a.clear();
  assert.equal(await a.load(), null);
});

test("sauvegarde auto : une erreur d'écriture est signalée sans tout casser", async () => {
  const store = fakeStore();
  store.put = async () => {
    throw new Error('quota');
  };
  const a = new Autosaver(store, {getProject: () => ({settings: {}, entries: []}), getSource: () => null});
  a.markProject();
  const r = await a.flush();
  assert.equal(r.ok, false);
  assert.match(r.error, /quota/);
});

test("l'étirement (hauteur déliée) et le cadenas sont enregistrés et relus ; valeurs folles ramenées à 1", () => {
  const rec = packProject({
    settings: {},
    entries: [
      {id: 1, source: {id: 7}, name: 'a', widthIn: 3, qty: 5, rotate: true, heightScale: 1.5, linked: false},
      {id: 2, source: {id: 8}, name: 'b', widthIn: 2, qty: 1, rotate: false}
    ]
  });
  const back = readProject(JSON.parse(JSON.stringify(rec)));
  assert.deepEqual(
    back.entries.map(e => [e.heightScale, e.linked]),
    [
      [1.5, false],
      [1, true]
    ]
  );
  const fou = readProject({
    schema: SCHEMA,
    settings: {},
    entries: [
      {id: 1, sourceId: 1, name: 'x', widthIn: 2, qty: 1, heightScale: -3, linked: 'non'},
      {id: 2, sourceId: 1, name: 'y', widthIn: 2, qty: 1, heightScale: 99}
    ]
  });
  assert.deepEqual(
    fou.entries.map(e => [e.heightScale, e.linked]),
    [
      [1, true],
      [1, true]
    ]
  );
});

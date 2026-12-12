import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {executer} from '../js/taches.js';
import {lancerTache, AnnulationError} from '../js/ouvrier.js';
import {autoMask} from '../js/mask.js';

// Même chargement que dans le Worker : la bibliothèque classique se range dans self.ImageTracer.
const tracer = (() => {
  const self = {};
  new Function('self', readFileSync(new URL('../js/vendor/imagetracer.min.js', import.meta.url), 'utf8'))(
    self
  );
  return self.ImageTracer;
})();

function image(W, H, f) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = f(x, y),
        o = (y * W + x) * 4;
      d.set(c, o);
    }
  return {d, W, H};
}
const rond = (x, y) => ((x - 20) ** 2 + (y - 20) ** 2 < 150 ? [200, 30, 30, 255] : [255, 255, 255, 255]);

test('executer « masque » donne le même résultat que autoMask', async () => {
  const img = image(40, 40, rond);
  const r = await executer('masque', {img, tol: 30}, () => {}, {});
  assert.deepEqual([...r], [...autoMask(img, 30)]);
});
test('executer « trace » produit un SVG et signale les étapes', async () => {
  const W = 40,
    H = 40,
    im = image(W, H, (x, y) => (rond(x, y)[0] === 200 ? [200, 30, 30, 255] : [0, 0, 0, 0]));
  const etapes = [];
  const r = await executer(
    'trace',
    {img: {data: im.d, width: W, height: H}, opts: {ncol: 4, noise: 0}},
    t => etapes.push(t),
    {tracer}
  );
  assert.match(r.text, /^<svg/);
  assert.ok(r.shapes > 0);
  assert.ok(etapes.length >= 1);
});
test('tâche inconnue : erreur claire', async () => {
  await assert.rejects(() => executer('nimportequoi', {}, () => {}, {}), /inconnue/);
});

/* ---- client : faux Worker ---- */
class FauxWorker {
  constructor(script) {
    this.script = script;
    FauxWorker.derniers.push(this);
    this.termine = false;
  }
  postMessage(m) {
    this.recu = m;
    if (FauxWorker.auto)
      queueMicrotask(() => {
        this.onmessage({data: {type: 'progres', texte: 'étape 1'}});
        this.onmessage({data: {type: 'fini', resultat: {ok: 42}}});
      });
  }
  terminate() {
    this.termine = true;
  }
}
FauxWorker.derniers = [];

test('lancerTache : résultat et progression via le Worker, qui est terminé ensuite', async () => {
  FauxWorker.auto = true;
  FauxWorker.derniers.length = 0;
  const vus = [];
  const r = await lancerTache(
    'trace',
    {a: 1},
    {progres: t => vus.push(t), creerWorker: () => new FauxWorker('x')}
  );
  assert.deepEqual(r, {ok: 42});
  assert.deepEqual(vus, ['étape 1']);
  assert.equal(FauxWorker.derniers[0].recu.type, 'trace');
  assert.ok(FauxWorker.derniers[0].termine);
});
test('lancerTache : annuler termine le Worker et rejette avec AnnulationError', async () => {
  FauxWorker.auto = false;
  FauxWorker.derniers.length = 0;
  const ctl = new AbortController();
  const p = lancerTache('trace', {}, {signal: ctl.signal, creerWorker: () => new FauxWorker('x')});
  ctl.abort();
  await assert.rejects(p, AnnulationError);
  assert.ok(FauxWorker.derniers[0].termine);
});
test('lancerTache : déjà annulé avant le départ, aucun Worker créé', async () => {
  FauxWorker.derniers.length = 0;
  const ctl = new AbortController();
  ctl.abort();
  await assert.rejects(
    lancerTache('trace', {}, {signal: ctl.signal, creerWorker: () => new FauxWorker('x')}),
    AnnulationError
  );
  assert.equal(FauxWorker.derniers.length, 0);
});
test('lancerTache : sans Worker, repli sur le fil principal avec le même résultat', async () => {
  const img = image(40, 40, rond);
  const r = await lancerTache('masque', {img, tol: 30}, {creerWorker: () => null, outils: {}});
  assert.deepEqual([...r], [...autoMask(img, 30)]);
});
test('lancerTache : un Worker qui plante au démarrage bascule sur le fil principal', async () => {
  const img = image(40, 40, rond);
  class Casse {
    constructor() {}
    postMessage() {
      queueMicrotask(() => this.onerror({message: 'module worker non supporté'}));
    }
    terminate() {}
  }
  const r = await lancerTache('masque', {img, tol: 30}, {creerWorker: () => new Casse(), outils: {}});
  assert.deepEqual([...r], [...autoMask(img, 30)]);
});
test('lancerTache : une erreur du calcul dans le Worker est transmise telle quelle', async () => {
  class Err {
    postMessage() {
      queueMicrotask(() =>
        this.onmessage({data: {type: 'erreur', message: 'Il ne reste rien à vectoriser'}})
      );
    }
    terminate() {}
  }
  await assert.rejects(lancerTache('trace', {}, {creerWorker: () => new Err()}), /Il ne reste rien/);
});

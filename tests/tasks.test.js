import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {executeTask} from '../js/tasks.js';
import {runTask, CancellationError} from '../js/task-runner.js';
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
const circle = (x, y) => ((x - 20) ** 2 + (y - 20) ** 2 < 150 ? [200, 30, 30, 255] : [255, 255, 255, 255]);

test('executer « masque » donne le même résultat que autoMask', async () => {
  const img = image(40, 40, circle);
  const r = await executeTask('mask', {img, tol: 30}, () => {}, {});
  assert.deepEqual([...r], [...autoMask(img, 30)]);
});
test('executer « trace » produit un SVG et signale les étapes', async () => {
  const W = 40,
    H = 40,
    im = image(W, H, (x, y) => (circle(x, y)[0] === 200 ? [200, 30, 30, 255] : [0, 0, 0, 0]));
  const recordedSteps = [];
  const r = await executeTask(
    'trace',
    {img: {data: im.d, width: W, height: H}, opts: {ncol: 4, noise: 0}},
    t => recordedSteps.push(t),
    {tracer}
  );
  assert.match(r.text, /^<svg/);
  assert.ok(r.shapes > 0);
  assert.ok(recordedSteps.length >= 1);
});
test('tâche inconnue : erreur claire', async () => {
  await assert.rejects(() => executeTask('nimportequoi', {}, () => {}, {}), /inconnue/);
});

/* ---- client : faux Worker ---- */
class FakeWorker {
  constructor(script) {
    this.script = script;
    FakeWorker.lastInstances.push(this);
    this.terminated = false;
  }
  postMessage(m) {
    this.received = m;
    if (FakeWorker.auto)
      queueMicrotask(() => {
        this.onmessage({data: {type: 'progress', text: 'étape 1'}});
        this.onmessage({data: {type: 'fini', result: {ok: 42}}});
      });
  }
  terminate() {
    this.terminated = true;
  }
}
FakeWorker.lastInstances = [];

test('lancerTache : résultat et progression via le Worker, qui est terminé ensuite', async () => {
  FakeWorker.auto = true;
  FakeWorker.lastInstances.length = 0;
  const seen = [];
  const r = await runTask(
    'trace',
    {a: 1},
    {progress: t => seen.push(t), createWorker: () => new FakeWorker('x')}
  );
  assert.deepEqual(r, {ok: 42});
  assert.deepEqual(seen, ['étape 1']);
  assert.equal(FakeWorker.lastInstances[0].received.type, 'trace');
  assert.ok(FakeWorker.lastInstances[0].terminated);
});
test('lancerTache : annuler termine le Worker et rejette avec CancellationError', async () => {
  FakeWorker.auto = false;
  FakeWorker.lastInstances.length = 0;
  const ctl = new AbortController();
  const p = runTask('trace', {}, {signal: ctl.signal, createWorker: () => new FakeWorker('x')});
  ctl.abort();
  await assert.rejects(p, CancellationError);
  assert.ok(FakeWorker.lastInstances[0].terminated);
});
test('lancerTache : déjà annulé avant le départ, aucun Worker créé', async () => {
  FakeWorker.lastInstances.length = 0;
  const ctl = new AbortController();
  ctl.abort();
  await assert.rejects(
    runTask('trace', {}, {signal: ctl.signal, createWorker: () => new FakeWorker('x')}),
    CancellationError
  );
  assert.equal(FakeWorker.lastInstances.length, 0);
});
test('lancerTache : sans Worker, repli sur le fil principal avec le même résultat', async () => {
  const img = image(40, 40, circle);
  const r = await runTask('mask', {img, tol: 30}, {createWorker: () => null, tools: {}});
  assert.deepEqual([...r], [...autoMask(img, 30)]);
});
test('lancerTache : un Worker qui plante au démarrage bascule sur le fil principal', async () => {
  const img = image(40, 40, circle);
  class BrokenWorker {
    constructor() {}
    postMessage() {
      queueMicrotask(() => this.onerror({message: 'module worker non supporté'}));
    }
    terminate() {}
  }
  const r = await runTask('mask', {img, tol: 30}, {createWorker: () => new BrokenWorker(), tools: {}});
  assert.deepEqual([...r], [...autoMask(img, 30)]);
});
test('lancerTache : une erreur du calcul dans le Worker est transmise telle quelle', async () => {
  class FailingWorker {
    postMessage() {
      queueMicrotask(() =>
        this.onmessage({data: {type: 'erreur', message: 'Il ne reste rien à vectoriser'}})
      );
    }
    terminate() {}
  }
  await assert.rejects(runTask('trace', {}, {createWorker: () => new FailingWorker()}), /Il ne reste rien/);
});

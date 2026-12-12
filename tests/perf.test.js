import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planSheet} from '../js/multipack.js';
import {proposerRemplissage} from '../js/remplissage.js';

// Générateur déterministe : mêmes designs à chaque exécution.
function designs(n) {
  let s = 12345;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  return Array.from({length: n}, (_, i) => ({
    id: 'd' + i,
    w: Math.round(300 + rnd() * 900),
    h: Math.round(300 + rnd() * 900),
    qty: 1 + Math.floor(rnd() * 3),
    rotate: rnd() > 0.3
  }));
}
const feuille = {pageW: 3900, pageH: 5700, margin: 75, gap: 38};

test('performance : 60 designs de tailles variées placés en moins de 2 s', () => {
  const d = designs(60),
    t = performance.now(),
    plan = planSheet({...feuille, designs: d}),
    ms = performance.now() - t;
  console.log('# 60 designs :', Math.round(ms), 'ms,', plan.pages.length, 'pages');
  assert.ok(ms < 2000, 'placement trop lent : ' + Math.round(ms) + ' ms');
  assert.equal(plan.unplaced.length, 0);
  assert.equal(
    plan.pages.reduce((sum, p) => sum + p.items.length, 0),
    d.reduce((sum, x) => sum + x.qty, 0),
    'chaque copie est placée une fois'
  );
});
test('performance : 150 designs (limite haute) en moins de 5 s', () => {
  const t = performance.now();
  planSheet({...feuille, designs: designs(150)});
  const ms = performance.now() - t;
  console.log('# 150 designs :', Math.round(ms), 'ms');
  assert.ok(ms < 5000);
});
test('performance : proposition de remplissage sur 60 designs en moins de 2 s', () => {
  const t = performance.now();
  proposerRemplissage({...feuille, designs: designs(60)});
  const ms = performance.now() - t;
  console.log('# remplissage 60 designs :', Math.round(ms), 'ms');
  assert.ok(ms < 2000);
});

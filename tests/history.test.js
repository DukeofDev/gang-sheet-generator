import test from 'node:test';
import assert from 'node:assert/strict';
import {History} from '../js/history.js';

const m = (...v) => Uint8Array.from(v);

test('undo then redo brings back each exact state', () => {
  const h = new History(10);
  let cur = m(1, 1, 1, 1);
  h.record(cur);
  cur = m(1, 0, 0, 1); // action 1
  h.record(cur);
  cur = m(0, 0, 0, 1); // action 2
  assert.ok(h.canUndo && !h.canRedo);
  cur = h.undo(cur);
  assert.deepEqual([...cur], [1, 0, 0, 1]);
  cur = h.undo(cur);
  assert.deepEqual([...cur], [1, 1, 1, 1]);
  assert.ok(!h.canUndo && h.canRedo);
  cur = h.redo(cur);
  assert.deepEqual([...cur], [1, 0, 0, 1]);
  cur = h.redo(cur);
  assert.deepEqual([...cur], [0, 0, 0, 1]);
  assert.ok(!h.canRedo);
});

test('a new action erases what could be redone', () => {
  const h = new History(10);
  h.record(m(1, 1));
  let cur = m(0, 1);
  cur = h.undo(cur);
  assert.ok(h.canRedo);
  h.record(cur);
  assert.ok(!h.canRedo);
});

test('memory is bounded: the oldest states disappear', () => {
  const h = new History(3),
    bits = i => m(i & 1, (i >> 1) & 1, (i >> 2) & 1); // a different state for each value of i
  for (let i = 0; i < 6; i++) h.record(bits(i));
  let cur = bits(7),
    steps = 0;
  while (h.canUndo) {
    cur = h.undo(cur);
    steps++;
  }
  assert.equal(steps, 3);
  assert.deepEqual([...cur], [...bits(3)]);
});

test('undo without history returns null, and clearing empties everything', () => {
  const h = new History(5);
  assert.equal(h.undo(m(1)), null);
  assert.equal(h.redo(m(1)), null);
  h.record(m(1));
  h.clear();
  assert.ok(!h.canUndo && !h.canRedo);
});

test('recorded states are copies (changing the mask afterwards does not change them)', () => {
  const h = new History(5),
    mask = m(1, 1, 1);
  h.record(mask);
  mask[1] = 0;
  assert.deepEqual([...h.undo(mask)], [1, 1, 1]);
});

test('dropping the last recorded step (a stroke that changed nothing)', () => {
  const h = new History(5);
  h.record(m(1, 0));
  h.record(m(0, 0));
  h.dropLast();
  assert.ok(h.canUndo);
  assert.deepEqual([...h.undo(m(1, 1))], [1, 0]);
  assert.ok(!h.canUndo);
  h.dropLast(); // no effect when empty
  assert.ok(!h.canUndo);
});

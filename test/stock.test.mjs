import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grams, tare, left, freshness, latestWeighs, isLow, queueEntry, when } from '../js/stock.js';

test('label weights to grams', () => {
  assert.equal(grams('1.75 oz'), 49.6);
  assert.equal(grams('49 g'), 49);
  assert.equal(grams('42.5'), 42.5);
  assert.equal(grams('two ounces'), null);
  assert.equal(grams(''), null);
});
test('what is left in a jar', () => {
  const it = { netG: 49.6, fullG: 247.6 };
  assert.equal(tare(it), 198);
  assert.deepEqual(left(it, 214.1), { g: 16.1, pct: 32 });
  assert.deepEqual(left(it, 190), { g: 0, pct: 0 }, 'a light reading never goes below empty');
  assert.deepEqual(left(it, 260), { g: 62, pct: 100 }, 'nor above full');
  assert.equal(left({ netG: 40 }, 200), null, 'no empty weight known');
  assert.equal(tare({ tareG: 196, fullG: 999, netG: 1 }), 196, 'a typed empty weight wins');
});
test('freshness by type', () => {
  const now = new Date(2026, 10, 26);
  assert.equal(freshness({ type: 'ground', bought: '2026-02-10' }, now).state, 'fresh');
  assert.equal(freshness({ type: 'ground', bought: '2023-06-01' }, now).state, 'fading');
  assert.equal(freshness({ type: 'ground', bought: '2021-06-01' }, now).state, 'old');
  assert.equal(freshness({ type: 'herb', bought: '2025-09-14' }, now).state, 'fading');
  assert.equal(freshness({ type: 'whole', bought: '2024-01-01' }, now).state, 'fresh');
  assert.equal(freshness({ type: 'ground' }, now), null);
});
test('the newest weighing per jar, and when it goes on the list', () => {
  const w = latestWeighs([{ item: 'a', at: 1, gross: 1 }, { item: 'a', at: 3, gross: 3 }, { item: 'b', at: 2, gross: 2 }, { item: '', at: 9 }]);
  assert.deepEqual([w.a.gross, w.b.gross, Object.keys(w).length], [3, 2, 2]);
  assert.equal(isLow({}, 20), true); assert.equal(isLow({}, 21), false); assert.equal(isLow({ lowPct: 35 }, 30), true); assert.equal(isLow({}, null), false);
});
test('one list entry until it is restocked', () => {
  const it = { id: 'cumin', name: 'Cumin', state: 'ok' };
  const e = queueEntry(it, [], 'out', 'q1', 5);
  assert.deepEqual(e, { id: 'q1', item: 'cumin', text: 'Cumin', why: 'out', at: 5, synced: false });
  assert.equal(queueEntry({ ...it, state: 'out' }, [], 'out', 'q2'), null);
  assert.equal(queueEntry(it, [e], 'low', 'q2'), null, 'one still waiting for Home Assistant');
  assert.ok(queueEntry(it, [{ ...e, synced: true }], 'out', 'q3'), 'restocked since the last one was listed');
  assert.equal(queueEntry({ ...it, buy: 'Cumin, 2 oz' }, [], 'out', 'q4').text, 'Cumin, 2 oz');
});

test('Pinch with no clock yet: its weighings and list entries go by when the ledger got them', () => {
  // Pinch posts a weighing without `at`, and a list entry with at 1, until it has the time
  const untimed = { item: 'a', gross: 1, _updated: 500 }, older = { item: 'a', gross: 2, at: 400, _updated: 401 }, newer = { item: 'a', gross: 3, at: 600, _updated: 601 };
  assert.equal(when(untimed), 500);
  assert.equal(when({ at: 1, _updated: 700 }), 700);
  assert.equal(when({ at: 650, _updated: 700 }), 650);
  assert.equal(latestWeighs([untimed, older]).a, untimed, 'newer than a timed one before it');
  assert.equal(latestWeighs([untimed, newer]).a, newer, 'an untimed weighing no longer beats every later one');
  assert.equal(latestWeighs([newer, untimed]).a, newer, 'in either order');
});

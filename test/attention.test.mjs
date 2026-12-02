import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLLS, look } from '../js/attention.js';
import { SAMPLE } from '../js/sample.js';

// Switchboard's read(coll): the collection's records as the ledger lists them, deleted ones left out.
const reader = data => coll => (data[coll] || []).filter(d => !d._deleted);
const data = Object.fromEntries(COLLS.map(c => [c, SAMPLE['larder.' + c]]));
const now = new Date(2026, 10, 26, 15, 30);
const T = s => Date.parse(s);

test('reads the items and the list, not the weighings', () => {
  assert.deepEqual(COLLS, ['items', 'queue']);
});

test('Needs a look counts what is on the list', () => {
  assert.deepEqual(look(reader(data), now), [{ text: 'Larder: 1 on the list', href: './' }]);
  const items = [{ id: 'a', name: 'Rice', state: 'out' }, { id: 'b', name: 'Beans', state: 'low' }, { id: 'c', name: 'Oats', state: 'ok' }];
  assert.deepEqual(look(reader({ items, queue: [] }), now), [{ text: 'Larder: 2 on the list', href: './' }]);
  assert.deepEqual(look(reader({ items: [{ id: 'c', name: 'Oats', state: 'ok' }] }), now), []);
  assert.deepEqual(look(reader({}), now), []);
});

test("a jar Pinch put on the list counts, as Larder will mark it low; one from before its restock doesn't", () => {
  const items = [{ id: 'cumin', name: 'Cumin', kind: 'jar', state: 'ok', stateAt: T('2026-11-20T12:00:00Z') }];
  const pinch = at => ({ id: 'q', item: 'cumin', text: 'Cumin', why: 'pinch', at: T(at), synced: true, _updated: T(at) });
  assert.deepEqual(look(reader({ items, queue: [pinch('2026-11-25T12:00:00Z')] }), now), [{ text: 'Larder: 1 on the list', href: './' }]);
  assert.deepEqual(look(reader({ items, queue: [pinch('2026-11-19T12:00:00Z')] }), now), []);
  assert.deepEqual(look(reader({ items, queue: [{ ...pinch('2026-11-25T12:00:00Z'), _deleted: true }] }), now), [], 'a deleted entry');
});

test("ticked off Home Assistant's list: not on the list any more, as Larder will mark it restocked when it next opens", async () => {
  const { things } = await import('../js/attention.js');
  const listedAt = T('2026-11-20T15:00:00Z');
  const items = [{ id: 'coffee', name: 'Coffee beans', place: 'Pantry', state: 'low', stateAt: listedAt }, { id: 'rice', name: 'Rice', state: 'out', stateAt: listedAt }];
  const entry = (item, bought) => ({ id: 'q-' + item, item, text: item, why: 'low', at: listedAt, synced: true, bought });
  const queue = [entry('coffee', T('2026-11-22T21:30:00Z')), entry('rice', false)];
  assert.deepEqual(look(reader({ items, queue }), now), [{ text: 'Larder: 1 on the list', href: './' }], 'a ticked-off item still counted');
  assert.equal(things(reader({ items, queue }), now).find(t => t.name === 'Coffee beans').where, 'Pantry', 'Find anything says it\'s on the list');
  // an older trip's tick (from before it went on the list again) doesn't take it off
  const again = [{ ...items[0], stateAt: T('2026-11-25T12:00:00Z') }];
  assert.deepEqual(look(reader({ items: again, queue }), now), [{ text: 'Larder: 1 on the list', href: './' }]);
});

test("Home Assistant not picking the list up is Larder's own notice", () => {
  const items = [{ id: 'rice', name: 'Rice', state: 'out', stateAt: T('2026-11-26T09:00:00') }];
  const queue = [{ id: 'q1', item: 'rice', text: 'Rice', why: 'out', at: T('2026-11-26T09:00:00'), synced: false, _updated: T('2026-11-26T09:00:00') },
    { id: 'q0', item: 'oats', text: 'Oats', why: 'low', at: T('2026-11-20T08:00:00'), synced: true, _updated: T('2026-11-20T08:05:00') }];
  assert.deepEqual(look(reader({ items, queue }), now), [{ text: 'Larder: 1 on the list', href: './' },
    { text: 'Larder: Home Assistant hasn\'t picked up the list since Nov 20 (6 days).', href: './' }]);
  assert.deepEqual(look(reader({ items, queue }), new Date(2026, 10, 26, 9, 20)), [{ text: 'Larder: 1 on the list', href: './' }], 'waiting 20 minutes: not yet');
});

test("Find anything is Larder's own search: name, place and list text, by name, with where it's kept and whether it's on the list", async () => {
  const { things } = await import('../js/attention.js');
  const { matches } = await import('../js/stock.js');
  const { found } = await import('../js/kit/find.js');
  const all = things(reader(data));
  assert.deepEqual(all.find(t => t.href === '#cumin'), { name: 'Cumin, ground', where: 'Spice drawer', href: '#cumin', texts: ['Cumin, ground', 'Spice drawer', undefined] });
  assert.equal(all.find(t => t.href === '#hvac-filters').where, 'Basement shelf · on the list');
  // what Switchboard finds is what Larder's box finds, in the same order (app.js shown(): items by name, stock.js matches)
  const items = [...SAMPLE['larder.items']].sort((a, b) => a.name.localeCompare(b.name));
  for (const q of ['ground cumin', 'drawer', '16x25', '2 lb', 'jalapeno', 'aa ', '']) {
    assert.deepEqual(all.filter(t => found(q, ...t.texts)).map(t => t.href), items.filter(it => matches(it, q)).map(it => '#' + it.id), q);
  }
});

test('Check a tag: a sticker names its item and where it is kept', async () => {
  const { tags } = await import('../js/attention.js');
  assert.deepEqual(tags(reader(data)).cumin, { name: 'Cumin, ground', where: 'Spice drawer' });
  assert.equal(Object.keys(tags(reader(data))).length, 8);
  assert.deepEqual(tags(reader({})), {});
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, bestByText, grams, netGrams, ozText, ouncesInstead, gramsInstead, overNet, tare, left, freshness, latestWeighs, isLow, queueEntry, when, jarSince, jarWeigh, newJar, onTheList, pinchLow, leftovers, listBought, restockedEntry, offGroceries, boughtDoc, worthReplacing, listedFor, moveStatus, sinceText, rowsFor, nameList } from '../js/stock.js';
// A phone on Eastern time: a jar's bought day starts at local midnight, not at UTC midnight (7 pm the evening
// before). Node takes a new TZ at once.
process.env.TZ = 'America/New_York';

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
  assert.equal(queueEntry(it, [e], 'low', 'q2'), null, 'one still waiting for the script');
  assert.ok(queueEntry(it, [{ ...e, synced: true }], 'out', 'q3'), 'restocked since the last one was listed');
  assert.equal(queueEntry({ ...it, buy: 'Cumin, 2 oz' }, [], 'out', 'q4').text, 'Cumin, 2 oz');
});

const at = s => Date.parse(s);
test('a weighing counts for the jar on the shelf now', () => {
  const cumin = { id: 'cumin', netG: 42.5, tareG: 196, bought: '2026-11-27' };
  const evening = { item: 'cumin', gross: 202, at: at('2026-11-27T01:00:00Z') };   // 8 pm on the 26th in New York: the old jar
  const morning = { item: 'cumin', gross: 238, at: at('2026-11-27T05:30:00Z') };   // 12:30 am on the 27th: the new one
  assert.equal(jarSince(cumin), at('2026-11-27T05:00:00Z'), 'the bought day starts at midnight in New York');
  assert.equal(jarWeigh(cumin, [evening]), null, 'the evening before it was bought');
  assert.equal(jarWeigh(cumin, [evening, morning]), morning);
  // "Bought a new jar" at noon: the old jar's weighing from this morning no longer counts, the next one does
  const noon = at('2026-11-27T17:00:00Z');
  const fresh = newJar({ ...cumin, bought: '2024-03-01', fullG: 238.5, tareG: undefined, state: 'low', stateAt: 5 }, noon);
  assert.equal(jarWeigh(fresh, [evening, morning]), null, 'a weighing from before the new jar');
  const later = { item: 'cumin', gross: 238.4, at: noon + 60000 };
  assert.equal(jarWeigh(fresh, [evening, morning, later]), later);
  assert.equal(jarSince({ id: 'x' }), 0, 'no bought date: every weighing counts');
});
test('a new jar: bought today, off the list, and the empty jar weight kept', () => {
  const noon = at('2026-11-27T17:00:00Z');
  const j = newJar({ id: 'oregano', name: 'Oregano', netG: 21.3, fullG: 217.3, bought: '2025-09-14', state: 'low', stateAt: 5, note: 'Greek' }, noon);
  assert.deepEqual(j, { id: 'oregano', name: 'Oregano', netG: 21.3, fullG: null, tareG: 196, bought: '2026-11-27', state: 'ok', stateAt: noon, jarAt: noon, note: 'Greek' });
  assert.equal(newJar({ id: 'a', netG: 40, tareG: 181 }, noon).tareG, 181, 'a typed empty weight stays');
  assert.equal(newJar({ id: 'b', netG: 40 }, noon).tareG, undefined, 'none known: still none');
  assert.equal(newJar({ id: 'c', bought: '2026-11-26' }, at('2026-11-27T04:30:00Z')).bought, '2026-11-26', 'today in New York (11:30 pm)');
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
  assert.equal(jarWeigh({ id: 'a', jarAt: 450 }, [untimed, older]), untimed);
  assert.equal(jarWeigh({ id: 'a', jarAt: 550 }, [untimed, older]), null);
});
test('restocked: what is still on its way to the list, and what the script already added', () => {
  const it = { id: 'aa', state: 'low', stateAt: 1000 };
  const q = [{ id: 'q1', item: 'aa', synced: true, at: 10 },              // an earlier time it was on the list
             { id: 'q2', item: 'aa', synced: false, at: 1000 },           // this time, not fetched yet
             { id: 'q3', item: 'aa', synced: true, at: 1, _updated: 1500 }, // this time, from Pinch with no clock, added
             { id: 'q4', item: 'aa', synced: false, _deleted: true },
             { id: 'q5', item: 'bb', synced: false, at: 1200 }];
  const { unsent, added } = onTheList(it, q);
  assert.deepEqual([unsent.map(x => x.id), added.map(x => x.id)], [['q2'], ['q3']]);
  assert.deepEqual(onTheList({ id: 'zz' }, q), { unsent: [], added: [] });
});
test("Pinch's list entry marks a jar low only when it came after the jar's last change", () => {
  const may15 = { id: 'q1', item: 'paprika', why: 'pinch', at: Date.parse('2026-05-15T12:00:00Z'), synced: true };
  const remade = { id: 'paprika', state: 'ok', stateAt: Date.parse('2026-11-27T12:00:00Z') };   // deleted and made again
  assert.equal(pinchLow(remade, [may15]), null, "an old jar's entry marked the new one low");
  assert.equal(pinchLow({ ...remade, stateAt: undefined }, [may15]), may15, 'no stateAt (an item made before it was saved)');
  const later = { ...may15, id: 'q2', at: Date.parse('2026-12-01T12:00:00Z'), synced: false };
  assert.equal(pinchLow(remade, [may15, later]), later);
  assert.equal(pinchLow({ ...remade, state: 'low' }, [later]), null, 'already low');
  assert.equal(pinchLow(remade, [{ ...later, why: 'low' }]), null, 'only Pinch entries');
  assert.equal(pinchLow(remade, [{ ...later, _deleted: true }]), null, 'taken back');
  assert.equal(pinchLow(remade, [{ ...later, at: 1, _updated: Date.parse('2026-12-01T12:00:00Z') }]).id, 'q2', 'no clock: when the ledger got it');
});
test('entries left waiting from before the last restock are taken back', () => {
  const rice = { id: 'rice', state: 'ok', stateAt: 2000 };
  const q = [{ id: 'q1', item: 'rice', at: 1000, synced: false },                // before the restock: left behind
             { id: 'q2', item: 'rice', at: 2500, synced: false },                // after it (another phone marked it since)
             { id: 'q3', item: 'rice', at: 900, synced: true },                  // the ledger's script has it: nothing to take
             { id: 'q4', item: 'rice', at: 800, synced: false, _deleted: true },
             { id: 'q5', item: 'tea', at: 1000, synced: false },
             { id: 'q6', item: 'rice', at: 1, _updated: 1500, synced: false }]; // Pinch with no clock, before the restock
  assert.deepEqual(leftovers(rice, q).map(x => x.id), ['q1', 'q6']);
  assert.deepEqual(leftovers({ ...rice, state: 'low' }, q), [], 'on the list: they are its entries');
  assert.deepEqual(leftovers({ id: 'rice', state: 'ok' }, q), [], 'no stateAt: nothing to go by');
});
test('the net weight as the label gives it: a number and oz or g', () => {
  assert.equal(netGrams('3.12', 'oz'), 88.5, 'a US label: NET WT 3.12 OZ (88g)');
  assert.equal(netGrams('49', 'g'), 49);
  assert.equal(netGrams('3,12', 'oz'), 88.5, 'a comma for the decimal point');
  assert.equal(netGrams('1.5 oz', 'g'), 42.5, 'a unit typed with it wins');
  assert.equal(netGrams('', 'oz'), null);
  assert.equal(netGrams('two', 'oz'), null);
  assert.equal(ozText(88.5), '3.12'); assert.equal(ozText(49.6), '1.75');
  assert.equal(netGrams(ozText(49.6), 'oz'), 49.6, 'round trip');
  assert.equal(ouncesInstead('3.12', 'g'), 88.5, 'a jar under 10 g is asked about');
  assert.equal(ouncesInstead('3.12 g', 'oz'), 88.5);
  assert.equal(ouncesInstead('49', 'g'), null);
  assert.equal(ouncesInstead('0.3', 'oz'), null, 'a tiny jar in ounces is fine (saffron)');
  assert.equal(ouncesInstead('3.12', 'oz'), null);
  assert.equal(gramsInstead('88', 'oz'), 88, 'the label\'s grams typed with oz beside them (2494.8 g) are asked about');
  assert.equal(gramsInstead('88,5', 'oz'), 88.5);
  assert.equal(gramsInstead('18', 'oz'), null, 'a big jar in ounces is fine');
  assert.equal(gramsInstead('20', 'oz'), null);
  assert.equal(gramsInstead('88 oz', 'oz'), null, 'oz typed with the number: meant');
  assert.equal(gramsInstead('88', 'g'), null);
  assert.equal(gramsInstead('', 'oz'), null);
  assert.equal(overNet({ netG: 3.1 }, { g: 86.4 }), true);
  assert.equal(overNet({ netG: 88.5 }, { g: 88.5 }), false);
  assert.equal(overNet({ netG: 88.5 }, { g: 106.3 }), true);
  assert.equal(overNet({ netG: 88.5 }, null), false);
});
test('search finds what you have, however it was typed', () => {
  const cumin = { name: 'Cumin, ground', place: 'Spice drawer' }, coffee = { name: 'Coffee beans', place: 'Pantry, top shelf', buy: 'Coffee beans, 2 lb bag' };
  assert.equal(matches(cumin, 'cumin '), true, 'the space a keyboard adds after a suggestion');
  assert.equal(matches(cumin, 'ground cumin'), true, 'words in any order');
  assert.equal(matches(cumin, 'Cumin, ground'), true);
  assert.equal(matches(cumin, 'CUM'), true);
  assert.equal(matches(coffee, '2 lb'), true, 'the shopping-list text');
  assert.equal(matches(coffee, 'pantry'), true, 'the place');
  assert.equal(matches({ name: 'Jalapeño flakes' }, 'jalapeno'), true, 'accents');
  assert.equal(matches({ name: 'Jalapeno flakes' }, 'jalapeño'), true);
  assert.equal(matches({ name: "Za'atar" }, 'za\u2019atar'), true, 'a phone keyboard\'s curly apostrophe');
  assert.equal(matches({ name: "Za'atar" }, 'zaatar'), true, 'no apostrophe at all');
  assert.equal(matches({ name: 'Za\u2019atar' }, "za'atar"), true);
  assert.equal(matches(cumin, 'saffron'), false);
  assert.equal(matches(cumin, 'cumin saffron'), false, 'every word');
  assert.equal(matches(cumin, '   '), true, 'nothing typed');
});

test('when the script last picked up the list, and the line once it has stopped', () => {
  const now = new Date(2026, 10, 27, 18, 5).getTime(), H = 3600e3, D = 24 * H;   // Fri Nov 27, 6:05 pm
  const sat = new Date(2026, 10, 21, 9, 30).getTime();
  const synced = (id, picked, at = picked - 60000) => ({ id, item: id, text: id, at, synced: true, _updated: picked });
  const wait = (id, at, extra = {}) => ({ id, item: id, text: id, at, synced: false, _updated: at + 2000, ...extra });
  // the ledger's script marked coffee on Saturday, and two entries have waited 6 and 4 days since
  let s = moveStatus([synced('coffee', sat), wait('aa', now - 6 * D), wait('beans', now - 4 * D)], now);
  assert.deepEqual(s.waiting.map(q => q.id), ['aa', 'beans']);
  assert.equal(s.last, sat);
  assert.equal(s.late, true);
  assert.equal(s.line, "Nothing has reached your Groceries list since Nov 21 (6 days). In the ledger sheet, open Extensions, Apps Script and run startGroceries.");
  assert.deepEqual(s.notice, ["Nothing has reached your Groceries list since Nov 21 (6 days).", "In the ledger sheet, open Extensions, Apps Script and run startGroceries."]);
  // nothing picked up ever (the guide's first the ledger's script checkpoint)
  s = moveStatus([wait('aa', now - H)], now);
  assert.equal(s.line, "Nothing has reached your Groceries list yet. In the ledger sheet, open Extensions, Apps Script and run startGroceries.");
  // earlier today: the time; yesterday: one day; last year: the year
  assert.match(moveStatus([synced('c', now - 3 * H), wait('aa', now - 2 * H)], now).line, /^Nothing has reached your Groceries list since 3:05 pm\. /);
  assert.match(moveStatus([synced('c', now - D), wait('aa', now - 2 * H)], now).line, /since Nov 26 \(1 day\)\. /);
  assert.match(moveStatus([synced('c', new Date(2025, 11, 30).getTime()), wait('aa', now - 2 * H)], now).line, /since Dec 30, 2025 \(332 days\)\. /);
  // not late: within half an hour of reaching the ledger (the ledger's script pulls every five minutes)
  assert.equal(moveStatus([synced('c', sat), wait('aa', now - 29 * 60000)], now).late, false);
  assert.equal(moveStatus([synced('c', sat), wait('aa', now - 31 * 60000)], now).late, true);
  // an entry that only reached the ledger now (made offline a day ago, its _updated just now): not late yet
  assert.equal(moveStatus([synced('c', sat), wait('aa', now - D, { _updated: now - 60000 })], now).late, false);
  // still on this phone (in its outbox): not the ledger's script's to pick up
  assert.equal(moveStatus([synced('c', sat), wait('aa', now - D)], now, ['aa']).late, false);
  // the ledger's script picked something up ten minutes ago: it's running
  assert.equal(moveStatus([synced('c', now - 10 * 60000), wait('aa', now - D)], now).late, false);
  // deleted entries and synced ones don't wait; nothing waiting, nothing late
  assert.deepEqual(moveStatus([wait('aa', now - D, { _deleted: true }), synced('c', sat)], now), { waiting: [], last: sat, late: false, line: '', notice: null });
  // the sample's ledger counts instead of keeping time: an entry's own time stands in
  assert.equal(moveStatus([{ id: 'q1', item: 'f', at: sat, synced: true, _updated: 1001 }, wait('aa', now - D, { _updated: 1002 })], now).line.includes('since Nov 21 (6 days)'), true);
});

test('since when, in a few words: the time today, the day this week, the date before that', () => {
  const now = new Date(2026, 10, 27, 18, 5);                                     // Fri Nov 27
  assert.equal(sinceText(new Date(2026, 10, 27, 9, 4).getTime(), now), '9:04 am');
  assert.equal(sinceText(new Date(2026, 10, 27, 0, 0).getTime(), now), '12:00 am');
  assert.equal(sinceText(new Date(2026, 10, 21, 23, 0).getTime(), now), 'Sat');
  assert.equal(sinceText(new Date(2026, 10, 20, 23, 0).getTime(), now), 'Nov 20');
  assert.equal(sinceText(new Date(2025, 10, 30).getTime(), now), 'Nov 30, 2025');
  assert.equal(sinceText(1003, now), '', 'not a real time');
});
test('Pinch keeps one weighing a jar, under the jar\'s id, beside the rows from when it added one a weighing', () => {
  // the rows a Pinch that added a row a weighing left (ids the ledger made up), then the jar's own row, put over by each
  // weighing since; a weighing with no clock goes by when the ledger got it
  const old = [{ id: '1a2b3c4d', item: 'cumin', gross: 230, at: 1000, _updated: 1001 }, { id: '5e6f7a8b', item: 'cumin', gross: 220, at: 2000, _updated: 2001 }];
  const own = { id: 'cumin', item: 'cumin', gross: 205.4, at: 3000, _updated: 3001, from: 'pinch' };
  assert.equal(latestWeighs([...old, own]).cumin, own, 'the jar\'s own row, newest, counts');
  assert.equal(latestWeighs([own, ...old]).cumin, own, 'in any order');
  assert.equal(latestWeighs([...old, { ...own, at: undefined, _updated: 2500 }]).cumin.gross, 205.4, 'untimed, by when the ledger got it');
  assert.equal(jarWeigh({ id: 'cumin', jarAt: 2500 }, [...old, own]), own, 'a new jar started between them: its own row');
  assert.deepEqual(rowsFor([{ id: 'cumin', kind: 'jar', netG: 42.5, tareG: 196 }], [...old, own])[0].left, { g: 9.4, pct: 22 });
});

// Pinch's log only grows (a row a weighing), and the home page drew each jar's row from the whole log, twice: 0.8 s a
// keystroke at 1,500 weighings. Its rows now come from one pass over the log, whatever the number of jars.
test("the home page's rows read Pinch's log once, however many jars", () => {
  const jars = Array.from({ length: 50 }, (_, i) => ({ id: 'j' + i, kind: 'jar', name: 'Jar ' + i, netG: 50, tareG: 100, bought: '2026-01-10' }));
  const items = [...jars, { id: 'rice', kind: 'stock', name: 'Rice' }];
  const log = [];
  for (let k = 0; k < 20; k++) for (const j of jars) log.push({ id: `w${k}-${j.id}`, item: j.id, gross: 150 - k, at: Date.parse('2026-02-01') + k * 86400000 });
  let passes = 0;
  const counted = new Proxy(log, { get: (a, k) => { if (k === Symbol.iterator || ['filter', 'forEach', 'map', 'reduce', 'find', 'some'].includes(k)) passes++; return Reflect.get(a, k); } });
  const now = new Date(2026, 10, 27);
  const rows = rowsFor(items, counted, now);
  assert.equal(passes, 1, `the log was read ${passes} times for ${items.length} rows`);
  assert.deepEqual(rows.map(r => r.item.id), items.map(i => i.id), 'in the items\' order');
  for (const r of rows.slice(0, 50)) {
    assert.equal(r.w, jarWeigh(r.item, log), 'not the jar\'s newest weighing');
    assert.deepEqual([r.left, r.age], [left(r.item, r.w.gross), freshness(r.item, now)]);
  }
  assert.deepEqual(rows[0].left, { g: 31, pct: 62 });
  assert.deepEqual(rows.at(-1), { item: items.at(-1), w: null, left: null, age: null }, 'a shelf item has no jar state');
  // a weighing from before the jar on the shelf now was started is the jar before it
  const fresh = rowsFor([{ ...jars[0], jarAt: Date.parse('2026-03-01') }], log, now)[0];
  assert.deepEqual([fresh.w, fresh.left], [null, null]);
});

test('ticked off Groceries: the entry marked bought restocks its item, once, as of then', () => {
  const listed = at('2026-11-20T15:00:00Z'), ticked = at('2026-11-22T21:30:00Z');   // 4:30 pm on the 22nd in New York
  const coffee = { id: 'coffee', kind: 'stock', name: 'Coffee beans', state: 'low', stateAt: listed };
  const added = { id: 'q1', item: 'coffee', text: 'Coffee beans', why: 'low', at: listed, synced: true, bought: false };
  assert.equal(listBought(coffee, [added]), null, 'added to the list, not ticked off yet');
  const got = { ...added, bought: ticked };
  assert.equal(listBought(coffee, [got]), got);
  assert.deepEqual(boughtDoc(coffee, got), { ...coffee, state: 'ok', stateAt: ticked });
  assert.equal(listBought(boughtDoc(coffee, got), [got]), null, 'restocked once: the next look changes nothing');
  assert.equal(listBought({ ...coffee, state: 'out', stateAt: ticked + 9e5 }, [{ ...got, at: listed }]), null, 'an older trip\'s entry restocked it after it went on the list again');
  assert.equal(listBought(coffee, [{ ...got, _deleted: true }]), null);
  assert.equal(listBought(coffee, [{ ...got, item: 'rice' }]), null, 'another item\'s');
  // never earlier than it went on the list (the ledger's script's clock behind the phone's)
  assert.equal(boughtDoc(coffee, { ...got, bought: listed - 60000 }).stateAt, listed + 1);
  // a jar: a new one from the store, bought that day, its weighings starting again, waiting for a sticker of its own
  const cumin = { id: 'cumin', kind: 'jar', name: 'Cumin', state: 'out', stateAt: listed, bought: '2023-06-01', netG: 42.5, fullG: 238.5, tagged: '2023-06-02' };
  const jar = boughtDoc(cumin, { ...got, item: 'cumin' });
  assert.deepEqual([jar.state, jar.stateAt, jar.bought, jar.jarAt, jar.tareG, jar.fullG, jar.newSticker, 'tagged' in jar], ['ok', ticked, '2026-11-22', ticked, 196, null, true, false]);
  // Pinch with no clock yet lists with at 1, so its entry is timed by when the sheet got it (_updated), and the
  // ledger's script's bought mark moves that past the time it gave: restocked after the entry, so it doesn't mark the jar low
  // again and get it restocked a second time
  const pinch = { id: 'p1', item: 'cumin', text: 'Cumin, ground', why: 'pinch', at: 1, synced: true, bought: ticked, _updated: ticked + 2500 };
  const low = { ...cumin, state: 'low', stateAt: listed };
  assert.equal(listBought(low, [pinch]), pinch);
  const back = boughtDoc(low, pinch);
  assert.equal(back.stateAt, ticked + 2501);
  assert.equal(pinchLow(back, [pinch]), null, 'the Pinch entry that restocked the jar marked it low again');
});

test('names in a sentence read right when a name holds a comma', () => {
  assert.equal(nameList(['Rice']), 'Rice');
  assert.equal(nameList(['Coffee beans', 'Cumin, ground']), 'Coffee beans and Cumin, ground');
  assert.equal(nameList(['Coffee beans', 'Cumin, ground', 'Rice']), 'Coffee beans; Cumin, ground; and Rice');
});

test('worth replacing: the fading and old jars not on the list already, oldest first, with their ages', () => {
  const now = new Date(2026, 10, 26);
  const jar = (id, name, type, bought, more = {}) => ({ id, name, kind: 'jar', type, bought, state: 'ok', ...more });
  const items = [jar('oregano', 'Oregano', 'herb', '2025-09-14'), jar('cumin', 'Cumin, ground', 'ground', '2023-06-01'),
    jar('paprika', 'Smoked paprika', 'ground', '2026-02-10'),                                  // fresh
    jar('sage', 'Sage', 'herb', '2021-01-01', { state: 'low', stateAt: 5 }),                   // on the list already
    jar('mace', 'Mace', 'ground'),                                                               // no bought date
    { id: 'coffee', name: 'Coffee beans', kind: 'stock', bought: '2020-01-01', state: 'ok' },  // not a jar
    jar('bay', 'Bay leaves', 'herb', '2023-06-01')];
  assert.deepEqual(worthReplacing(items, now).map(x => `${x.item.name} (${x.age})`), ['Bay leaves (3.4 yr)', 'Cumin, ground (3.4 yr)', 'Oregano (14 mo)']);
  assert.deepEqual(worthReplacing([], now), []);
});
test('why it is on the list: Replace it says old, until it is restocked', () => {
  const it = { id: 'oregano', state: 'low', stateAt: 100 };
  assert.equal(listedFor(it, [{ item: 'oregano', why: 'old', at: 100 }]), 'old');
  assert.equal(listedFor(it, [{ item: 'oregano', why: 'old', at: 50 }, { item: 'oregano', why: 'pinch', at: 100 }]), 'pinch', 'an older listing\'s entry');
  assert.equal(listedFor({ ...it, state: 'ok' }, [{ item: 'oregano', why: 'old', at: 100 }]), null);
  assert.equal(listedFor(it, [{ item: 'oregano', why: 'old', at: 100, _deleted: true }]), null);
});

test('restocked here while on Groceries: marked bought for the script to tick off, and a clockless Pinch entry stays before the restock', () => {
  const jar = { id: 'mace', kind: 'jar', state: 'ok', stateAt: 5000 };
  const q = { id: 'q1', item: 'mace', why: 'pinch', at: 1, synced: true, task: 'T1', _updated: 3000 };
  const done = restockedEntry(q, 5000);
  assert.deepEqual([done.at, done.bought, done.ticked, done.task], [3000, 5000, undefined, 'T1']);
  assert.equal(pinchLow(jar, [{ ...done, _updated: 5001 }]), null, 'the restock listed it again');
  // it isn't the script picking something up
  const now = new Date(2026, 10, 27, 9).getTime(), D = 86400000;
  const wait = { id: 'w', item: 'aa', at: now - D, synced: false, _updated: now - D };
  assert.equal(moveStatus([wait, { ...done, _updated: now - 1000 }], now).late, true);
  assert.equal(moveStatus([wait, { ...done, ticked: true, _updated: now - 1000 }], now).late, false);
});

test('deleted from Groceries by hand', () => {
  const it = { id: 'tea', state: 'low', stateAt: 100 }, q = { id: 'q1', item: 'tea', at: 100, synced: true, gone: true };
  assert.equal(offGroceries(it, [q]), true);
  assert.equal(offGroceries(it, [{ ...q, gone: undefined }]), false);
  assert.equal(offGroceries(it, []), false);
  assert.equal(offGroceries(it, [q, { id: 'q2', item: 'tea', at: 200, synced: false }]), false);
});

test('Best by: fresh to the end of the month, fading for a year, then old, whatever the bought date says', () => {
  const f = (bestBy, now, more = {}) => freshness({ type: 'herb', bestBy, ...more }, now)?.state;
  assert.equal(f('2026-11', new Date(2026, 10, 30, 23)), 'fresh');
  assert.equal(f('2026-11', new Date(2026, 11, 1)), 'fading');
  assert.equal(f('2026-11', new Date(2027, 10, 30)), 'fading');
  assert.equal(f('2026-11', new Date(2027, 11, 1)), 'old');
  assert.equal(f('2028-03', new Date(2026, 10, 26), { bought: '2020-01-01' }), 'fresh', 'the printed date wins');
  assert.equal(f('', new Date(2026, 10, 26)), undefined);
  assert.equal(f('2026-13', new Date(2026, 10, 26)), undefined);
  assert.equal(bestByText({ bestBy: '2024-04' }), 'best by Apr 2024');
  assert.equal(bestByText({}), '');
});
test('Best by in Worth replacing, sorted by how long each has been fading; a new jar drops the old date', () => {
  const now = new Date(2026, 10, 26), jar = (id, more) => ({ id, name: id, kind: 'jar', type: 'ground', ...more });
  assert.deepEqual(worthReplacing([jar('a', { bought: '2023-06-01' }), jar('b', { bestBy: '2022-02' }), jar('c', { bestBy: '2027-02' }), jar('d', {})], now).map(x => x.age), ['best by Feb 2022', '3.4 yr']);
  const n = newJar(jar('b', { bestBy: '2022-02' }), now.getTime());
  assert.deepEqual(['bestBy' in n, n.bought, freshness(n, now).state], [false, '2026-11-26', 'fresh']);
});

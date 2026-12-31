// The arithmetic behind Larder: how much is left in a jar, how old it is, and when to put something on the list.
// No DOM here, so it is unit-tested.
import { monthsSince, parseDay, today, daysSince, ageText } from './kit/ui.js';
import { found } from './kit/find.js';

// McCormick's guide to how long spices keep their flavour (quality, not safety): the first number is when it starts
// to fade, the second when it's really past it.
export const TYPES = {
  ground: { label: 'Ground spice', fresh: 24, old: 48 },
  whole: { label: 'Whole spice', fresh: 36, old: 48 },
  herb: { label: 'Dried herb', fresh: 12, old: 36 },
  blend: { label: 'Seasoning blend', fresh: 12, old: 36 },
  other: { label: 'Other', fresh: 24, old: 48 },
};

export const OZ = 28.3495;
// "1.75 oz", "49 g", "49" → grams (a bare number is grams).
export function grams(text) {
  const m = /^\s*([\d.]+)\s*(oz|g|gram|grams)?\s*$/i.exec(String(text || ''));
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!isFinite(n)) return null;
  return Math.round((/oz/i.test(m[2] || '') ? n * OZ : n) * 10) / 10;
}

// The label's net weight as typed beside its unit choice (US labels lead with ounces: "NET WT 3.12 OZ (88g)"), in grams
// to 0.1, or null. A unit typed with the number wins ("1.5 oz"); a comma works as the decimal point.
export function netGrams(text, unit = 'oz') {
  const m = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)\s*(oz|g|grams?)?\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.')), u = m[2] ? (/oz/i.test(m[2]) ? 'oz' : 'g') : unit === 'g' ? 'g' : 'oz';
  return isFinite(n) ? Math.round((u === 'oz' ? n * OZ : n) * 10) / 10 : null;
}
// Grams as ounces for the Edit sheet, to two places: 88.5 -> '3.12'.
export const ozText = g => String(Math.round((g / OZ) * 100) / 100);
// A net weight typed in grams that works out under 10 g is almost surely the label's ounces: the grams it would be.
export function ouncesInstead(text, unit) {
  const g = netGrams(text, unit);
  if (g == null || !(g > 0) || g >= 10 || /oz/i.test(String(text)) || (unit !== 'g' && !/g/i.test(String(text)))) return null;
  return netGrams(String(text).replace(/\s*(g|grams?)\s*$/i, ''), 'oz');
}
// The other way: a bare number with oz beside it (a new jar's default) over 20 oz, 567 g, more than the biggest common
// spice jars, is almost surely the label's grams in brackets ("NET WT 3.12 OZ (88g)"): the grams it would be.
export function gramsInstead(text, unit) {
  const m = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)\s*$/.exec(String(text ?? ''));
  if (!m || unit !== 'oz' || !(parseFloat(m[1].replace(',', '.')) > 20)) return null;
  return netGrams(text, 'g');
}
// A weighing that leaves well over the label's net weight (over 120%): the net weight is wrong, not the jar overfull.
export const overNet = (item, l) => !!l && item.netG > 0 && l.g > item.netG * 1.2;

// The empty jar's weight: given directly, or the full jar less the label's net weight.
export function tare(item) {
  if (item.tareG > 0) return item.tareG;
  if (item.fullG > 0 && item.netG > 0 && item.fullG > item.netG) return Math.round((item.fullG - item.netG) * 10) / 10;
  return null;
}

// What's left, from a weighing of the whole jar: { g, pct } or null when the jar's empty weight isn't known.
export function left(item, grossG) {
  const t = tare(item);
  if (t == null || !(item.netG > 0) || grossG == null) return null;
  const g = Math.max(0, Math.round((grossG - t) * 10) / 10);
  return { g, pct: Math.max(0, Math.min(100, Math.round((g / item.netG) * 100))) };
}

// The month printed on the jar ('2027-04', Best by): the first day after it, local time, or null when there's none.
export function bestByEnd(item) {
  const m = /^(\d{4})-(\d{2})/.exec(item.bestBy || '');
  return m && +m[2] >= 1 && +m[2] <= 12 ? new Date(+m[1], +m[2], 1) : null;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const bestByText = item => bestByEnd(item) ? `best by ${MONTHS[+item.bestBy.slice(5, 7) - 1]} ${item.bestBy.slice(0, 4)}` : '';
export const BEST_BY_OLD = 12;   // months past the printed month when a jar goes from fading to old (ours, not McCormick's)
// 'fresh', 'fading' or 'old'. By the date printed on the jar when it has one (it says more about this jar than the day it
// was bought): fresh to the end of that month, fading for a year after, then old. Otherwise by how long ago it was bought,
// against its type's guide. null with neither. since: the day it began to fade; months: since it was bought, or null.
export function freshness(item, now = new Date()) {
  const m = item.bought ? monthsSince(item.bought, now) : null, end = bestByEnd(item);
  if (end) {
    const old = new Date(end.getFullYear(), end.getMonth() + BEST_BY_OLD, 1);
    return { months: m, since: end, state: now < end ? 'fresh' : now < old ? 'fading' : 'old' };
  }
  if (m == null) return null;
  const t = TYPES[item.type] || TYPES.other;
  const fresh = item.freshMonths > 0 ? item.freshMonths : t.fresh, since = parseDay(item.bought);
  since.setMonth(since.getMonth() + fresh);
  return { months: m, since, state: m < fresh ? 'fresh' : m < Math.max(t.old, fresh) ? 'fading' : 'old' };
}

// The jars worth replacing (fading or old) that aren't on the list already, the one fading longest first:
// [{ item, age: '3.4 yr' or 'best by Apr 2024' }], for the home page's card ("Worth replacing: Cumin, ground (3.4 yr)").
export function worthReplacing(items, now = new Date()) {
  return items.filter(it => it.kind === 'jar' && (it.state || 'ok') === 'ok').map(item => ({ item, f: freshness(item, now) }))
    .filter(x => x.f && x.f.state !== 'fresh').sort((a, b) => a.f.since - b.f.since || a.item.name.localeCompare(b.item.name))
    .map(({ item }) => ({ item, age: bestByText(item) || ageText(item.bought, now) }));
}

// When a weighing or a list entry happened: its own time, or, from a Pinch that has no clock yet (it sends a weighing
// without `at`, and a list entry with at 1), when the ledger got it.
export const when = r => (r.at > 1 ? r.at : r._updated || 0);

// The newest weighing of each item, from Pinch's log.
export function latestWeighs(weighs) {
  const out = {};
  for (const w of weighs) if (w.item && (!out[w.item] || when(w) > when(out[w.item]))) out[w.item] = w;
  return out;
}

// When the jar on the shelf now was started: the last "Bought a new jar", or the start of the day it was bought (local
// midnight: Date.parse('2026-11-27') is midnight UTC, the evening before on Eastern time).
export function jarSince(item) {
  const day = item.bought ? parseDay(item.bought).getTime() : 0;
  return Math.max(item.jarAt || 0, isFinite(day) ? day : 0);
}
// This jar's newest weighing since then, or null: an older one was the jar before it.
export function jarWeigh(item, weighs) {
  const w = latestWeighs(weighs.filter(x => x.item === item.id))[item.id];
  return w && when(w) >= jarSince(item) ? w : null;
}
// A jar's state from the newest weighing of each item (latestWeighs, worked out once for the whole page): its newest
// weighing since the jar on the shelf now was started, what's left, and its age. All null for a shelf item.
export function jarStateIn(item, latest, now = new Date()) {
  if (item.kind !== 'jar') return { w: null, left: null, age: null };
  const w = latest[item.id] && when(latest[item.id]) >= jarSince(item) ? latest[item.id] : null;
  return { w, left: w ? left(item, w.gross) : null, age: freshness(item, now) };
}
// The home page's rows, [{ item, w, left, age }] in the items' order, from one pass over Pinch's log. The log only grows
// (a row a weighing), and reading it for every jar made each keystroke in the search slower month by month.
export function rowsFor(items, weighs, now = new Date()) {
  const latest = latestWeighs(weighs);
  return items.map(item => ({ item, ...jarStateIn(item, latest, now) }));
}

// A new jar of the same thing: off the list, bought today, the old jar's Best by gone, its weighings start again from now, and the empty jar's
// weight carries over (the same jar refilled, or the same brand's; Edit changes it).
export function newJar(item, now = Date.now()) {
  const { bestBy, ...rest } = item;
  return { ...rest, state: 'ok', stateAt: now, bought: today(new Date(now)), jarAt: now, tareG: tare(item) ?? item.tareG, fullG: null };
}

// Search: every word typed is found in the name, the place or the shopping-list text, the kit's way (js/kit/find.js,
// shared with Frostbite and Mothball): in any order, ignoring case, accents, apostrophes and commas ("ground cumin "
// finds "Cumin, ground"; "jalapeno" finds "Jalapeño"; "za’atar" and "zaatar" find "Za'atar"; "2 lb" finds the bag).
export const matches = (item, q) => found(q, item.name, item.place, item.buy);

// Whether a jar at this level should go on the list.
export const isLow = (item, pct) => pct != null && pct <= (item.lowPct > 0 ? item.lowPct : 20);

// A shopping-list entry for an item, or null when it's already on the list: the item was marked low or out and
// hasn't been restocked since, or an entry is still waiting for the ledger's script.
export function queueEntry(item, queue, why, id, now = Date.now()) {
  if (item.state === 'low' || item.state === 'out') return null;
  if (queue.some(q => q.item === item.id && !q.synced && !q._deleted)) return null;
  return { id, item: item.id, text: item.buy || item.name, why, at: now, synced: false };
}
// The entry Pinch made for this item that should mark it low here, or null: the item is ok, and Pinch listed it after
// the item last changed state (a restock, or the item being made: an entry from before that was another jar's, such as
// the one before a jar deleted and made again).
export function pinchLow(item, queue) {
  if ((item.state || 'ok') !== 'ok') return null;
  const mine = queue.filter(q => q.why === 'pinch' && q.item === item.id && !q._deleted && when(q) > (item.stateAt || 0));
  return mine.sort((a, b) => when(b) - when(a))[0] || null;
}
// Entries still waiting for the ledger's script from before the item was last restocked (or made): a phone that restocked it
// and was closed before its take-back went, or an older Larder, left them. They're taken back when Larder next loads.
export function leftovers(item, queue) {
  if ((item.state || 'ok') !== 'ok') return [];
  return queue.filter(q => q.item === item.id && !q.synced && !q._deleted && when(q) < (item.stateAt || 0));
}
// Why it's on the list now: the newest entry since it last went on ('old' for Replace it, 'low', 'out', 'pinch'), or
// null when it isn't on the list.
export function listedFor(item, queue) {
  if (item.state !== 'low' && item.state !== 'out') return null;
  const mine = queue.filter(q => q.item === item.id && !q._deleted && when(q) >= (item.stateAt || 0)).sort((a, b) => when(b) - when(a));
  return mine[0]?.why || null;
}

// Ticked off Groceries: the entry the ledger's script put there for this item since it went on the list, once the script
// has seen it ticked off, or null. bought is when it was ticked, from Google Tasks; the script looks every five minutes.
// Larder then marks the item restocked (boughtDoc), as of that time, so the next look finds it ok and changes nothing;
// an entry from before the item last went on the list is an older trip's.
export function listBought(item, queue) {
  if (item.state !== 'low' && item.state !== 'out') return null;
  const mine = queue.filter(q => q.item === item.id && !q._deleted && q.bought > 0 && when(q) >= (item.stateAt || 0));
  return mine.sort((a, b) => b.bought - a.bought)[0] || null;
}
// The item as restocked by that entry: off the list as of when it was ticked off (bought), never before it
// went on, and never before the entry itself. A Pinch with no clock yet lists with at 1, so its entry is timed by when
// the sheet got it (_updated), which the bought mark itself moves past bought: restocked before that, the entry would
// mark the jar low again (pinchLow). A jar is a new one from the store, as Bought a new jar's first answer: bought that
// day, its weighings starting again, and waiting for a sticker of its own (a refilled jar's sticker, written again,
// says it already holds the link).
export function boughtDoc(item, q) {
  const t = Math.max(q.bought, when(q) + 1, (item.stateAt || 0) + 1);
  if (item.kind !== 'jar') return { ...item, state: 'ok', stateAt: t };
  const { tagged, ...jar } = newJar(item, t);
  return { ...jar, newSticker: true };
}

// This item's list entries, when it's restocked: those still waiting for the ledger's script (taken back), and those the
// ledger's script has already added since the item went on the list (ticked off there by the script: restockedEntry).
export function onTheList(item, queue) {
  const mine = queue.filter(q => q.item === item.id && !q._deleted);
  return { unsent: mine.filter(q => !q.synced), added: mine.filter(q => q.synced && when(q) >= (item.stateAt || 0)) };
}

// An entry on Groceries whose item has been restocked here: bought now, without ticked, so the ledger's script ticks it
// off there. Its at is kept as when it was listed: a clockless Pinch's entry is timed by _updated, which this write moves
// past the restock, and pinchLow would list the jar again.
export const restockedEntry = (q, now = Date.now()) => ({ ...q, at: when(q), bought: now });
// Deleted from Groceries by hand (not ticked off) since the item went on the list: still low here until it's restocked.
export const offGroceries = (item, queue) => { const { unsent, added } = onTheList(item, queue); return !unsent.length && added.length > 0 && added.every(q => q.gone); };

// Names in a sentence: "Rice", "Coffee beans and Cumin, ground", "Coffee beans; Cumin, ground; and Rice". Semicolons
// between three or more, since a name can hold a comma of its own.
export const nameList = names => names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join('; ')}; and ${names.at(-1)}`;

// ---- is the ledger's script moving the list to Groceries?
// It looks at the list every five minutes and marks each entry it takes (synced), which stamps the entry's _updated: the
// newest of those is when it last picked something up (not one Larder itself has marked bought since: restockedEntry). An entry that has waited half an hour since it reached the
// ledger means it has stopped (or was never started: startGroceries in the ledger's Apps Script). held: ids still on this phone
// (its outbox), which haven't reached the ledger, so aren't the script's to pick up yet.
export const MOVE_LATE = 30 * 60000;
const REAL = Date.UTC(2020, 0, 1);   // an older time isn't one (the sample's ledger counts; Pinch before its clock)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const clock = d => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'am' : 'pm'}`;
const date = (d, now) => `${MON[d.getMonth()]} ${d.getDate()}${d.getFullYear() === now.getFullYear() ? '' : ', ' + d.getFullYear()}`;
export function moveStatus(queue, now = Date.now(), held = []) {
  const live = queue.filter(q => !q._deleted);
  const stamp = q => (q._updated > REAL ? q._updated : when(q));   // when the ledger last had it from someone
  const waiting = live.filter(q => !q.synced);
  const sent = waiting.filter(q => !held.includes(q.id)).map(stamp);
  const picked = live.filter(q => q.synced && (!q.bought || q.ticked)).map(stamp).filter(t => t > REAL);
  const last = picked.length ? Math.max(...picked) : 0;
  const late = sent.length > 0 && now - Math.min(...sent) > MOVE_LATE && now - last > MOVE_LATE;
  if (!late) return { waiting, last, late, line: '', notice: null };
  const n = new Date(now), d = new Date(last), days = daysSince(today(d), n);
  const head = !last ? 'Nothing has reached your Groceries list yet.'
    : `Nothing has reached your Groceries list since ${days < 1 ? clock(d) : `${date(d, n)} (${days === 1 ? '1 day' : days + ' days'})`}.`;
  const notice = [head, 'In the ledger sheet, open Extensions, Apps Script and run startGroceries.'];
  return { waiting, last, late, line: notice.join(' '), notice };
}
// Since when, in a few words: the time today ('9:04 am'), the day this week ('Sat'), the date before that ('Nov 20',
// with the year if it isn't this one); '' for a time that isn't one.
export function sinceText(ms, now = new Date()) {
  if (!(ms > REAL)) return '';
  const d = new Date(ms), days = daysSince(today(d), now);
  return days < 1 ? clock(d) : days < 7 ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] : date(d, now);
}

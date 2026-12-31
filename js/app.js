// Larder: a sticker on the shelf (or under a spice jar) for each thing you keep. Tap it when you open the last one
// and it goes on your Groceries list; for spices, it shows how much is left and how old the jar is.
import { $, $$, h, mount, toast, toastMs, undoToast, announce, sayFound, sayLedger, sheet, confirmSheet, route, go, dayText, ageText, daysSince, stampText, today, buzz, held, sampleLink, onRoute, crumb } from './kit/ui.js';
import { Ledger, watchConnectLinks, refusal, refusedLine, STILL_LOADING } from './kit/ledger.js';
import { tagUrl, uniqueSlug, newId } from './kit/tags.js';
import { nfcPanel } from './kit/panel.js';
import { TYPES, matches, bestByText, bestByEnd, jarSince, restockedEntry, offGroceries, netGrams, ozText, ouncesInstead, gramsInstead, overNet, tare, isLow, queueEntry, when, latestWeighs, jarStateIn, rowsFor, newJar, onTheList, pinchLow, leftovers, listBought, boughtDoc, worthReplacing, listedFor, moveStatus, sinceText, nameList } from './stock.js';
import { SAMPLE } from './sample.js';

const demo = new URLSearchParams(location.search).has('demo');
watchConnectLinks('larder', toast);
const ledger = new Ledger('larder', { demo: demo ? SAMPLE : null });
const app = $('#app');
let filter = '', tab = 'all';

const items = () => ledger.docs('items').sort((a, b) => a.name.localeCompare(b.name));
const item = id => ledger.doc('items', id);
const weighs = () => ledger.docs('weighs');
const queue = () => ledger.docs('queue').sort((a, b) => when(b) - when(a));
// A new item waits until this phone has heard from the ledger (before that its copy can't say which names are taken,
// and a save would replace the item another device has under that name), and asks for the latest first.
const fresh = then => e => held(e.currentTarget, ledger.catchUp(['items'])).then(then);

// A jar's state right now: the newest weighing of the jar on the shelf now, what's left, and its age. The home page
// works out every row's at once (rowsFor), from one pass over Pinch's log.
const jarState = it => jarStateIn(it, latestWeighs(weighs()));
const AGE = { fresh: ['ok', 'fresh'], fading: ['warn', 'fading'], old: ['bad', 'old'] };
const SINCE = Date.UTC(2020, 0, 1);   // an older stateAt isn't a real time (the sample used to say 1: Dec 31, 1969)

// list: the queue, for a jar on the list to be replaced (Replace it), which says so rather than low
function statusChip(it, s, list = []) {
  if (it.state === 'out') return h('span', { class: 'chip bad' }, 'out');
  if (it.state === 'low') return h('span', { class: 'chip warn' }, listedFor(it, list) === 'old' ? 'replace' : 'low');
  if (it.kind === 'jar') {
    if (overNet(it, s.left)) return h('span', { class: 'chip warn' }, 'check');
    // a low jar says so in words, not only in amber (the two chips look alike to red-green colour blindness)
    if (s.left) return isLow(it, s.left.pct) ? h('span', { class: 'chip warn' }, s.left.pct + '% · low') : h('span', { class: 'chip ok' }, s.left.pct + '%');
    return h('span', { class: 'chip' }, 'have');
  }
  return h('span', { class: 'chip ok' }, 'have');
}

// ---------------------------------------------------------------- home: do I have it?
// While something is typed in the search, everything is searched, whichever tab was open: "You don't have it" means
// nothing anywhere matched. A tab shows its own things and clears the search.
const shown = () => filter.trim() ? items().filter(it => matches(it, filter)) : items().filter(it => tab === 'all' || (tab === 'jar') === (it.kind === 'jar'));
// On the list, at the top of the page whenever anything is on it (under every item it was 25,000 px down a long
// larder): a row for each, opening the item, that says whether it's on Groceries yet, and since when it has waited.
// Once one has waited half an hour (the ledger's script moves the list every five minutes) a notice above the card says
// nothing has reached Groceries since then.
const waitingLine = since => { const t = sinceText(since); return t ? `Waiting to go on Groceries since ${t}` : 'Waiting to go on Groceries'; };
function renderHome() {
  const list = shown(), rows = new Map(rowsFor(items(), weighs()).map(r => [r.item.id, r]));   // typing in the search reuses these
  const q = queue(), moving = moveStatus(q, Date.now(), ledger.waiting('queue')), old = worthReplacing(items());
  const waitedSince = id => { const w = moving.waiting.filter(x => x.item === id).map(when); return w.length ? Math.min(...w) : null; };
  const listed = items().filter(it => it.state === 'low' || it.state === 'out'), wait = ledger.notReady('items');
  // what it found is said once typing stops (the list isn't read out at every letter)
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Do I have…', value: filter, 'aria-label': 'Search',
    oninput: e => { filter = e.target.value; const n = renderList(); if (filter.trim()) sayFound(n, `No "${filter.trim()}". You don't have it.`); else announce(''); } });
  const listEl = h('ul', { class: 'list' });
  const empty = () => h('li', { class: 'empty' }, wait || (filter.trim() ? `No "${filter.trim()}". You don't have it.` : 'Nothing here yet.'));
  // what the list shows: buttons that are pressed or not (they filter the one list; there are no panels to tab between)
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Show' }, [['all', 'Everything'], ['stock', 'Shelves'], ['jar', 'Spices']].map(([k, l]) =>
    h('button', { type: 'button', dataset: { tab: k }, onclick: () => { tab = k; filter = ''; render(); } }, l)));
  const showTab = () => { const on = filter.trim() ? 'all' : tab; for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.tab === on)); };
  function renderList() {
    const l = shown();
    mount(listEl, l.length ? l.map(row) : empty());
    showTab();
    return l.length;
  }
  const row = it => {
    const s = it.kind === 'jar' ? (rows.get(it.id) || jarState(it)) : null;   // a jar another tab saved since the page was drawn
    const sub = [it.place, s?.age ? bestByText(it) || (daysSince(it.bought) < 1 ? 'bought today' : ageText(it.bought) + ' old') : null].filter(Boolean).join(' · ');
    return h('li', {}, h('a', { class: 'row', href: '#' + it.id, 'data-key': 'item:' + it.id },
      h('span', { class: 'main' }, h('span', { class: 't' }, it.name), sub ? h('span', { class: 's' }, sub) : null),
      s?.age && s.age.state !== 'fresh' ? h('span', { class: 'chip ' + AGE[s.age.state][0] }, AGE[s.age.state][1]) : null,
      statusChip(it, s, q)));
  };
  mount(listEl, list.length ? list.map(row) : empty());
  showTab();
  return [
    moving.late ? h('div', { class: 'notice warn move-late' }, h('p', {}, h('b', {}, moving.notice[0]), ' ', moving.notice[1])) : null,
    listed.length ? h('section', { class: 'card on-list' }, h('h2', {}, 'On the list'),
      h('ul', { class: 'rows' }, listed.map(it => { const since = waitedSince(it.id);
        return h('li', {}, h('a', { class: 'row', href: '#' + it.id, 'data-key': 'listed:' + it.id },
          h('span', { class: 'main' }, h('span', { class: 't' }, it.buy || it.name), h('span', { class: 's' }, since != null ? waitingLine(since) : offGroceries(it, q) ? 'Deleted from Groceries' : 'On your Groceries list')),
          statusChip(it, rows.get(it.id), q))); }))) : null,
    // the spices to buy fresh at the shop, by McCormick's times, without opening every jar for its chip
    old.length ? h('section', { class: 'card worth' }, h('p', {}, h('b', {}, 'Worth replacing: '),
      old.map(({ item: it, age }, i) => [i ? ', ' : '', h('a', { href: '#' + it.id }, it.name), ` (${age})`]))) : null,
    search,
    tabs,
    listEl,
    wait && list.length ? h('p', { class: 'empty' }, wait) : null,
    h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', disabled: !!wait, onclick: fresh(() => editItem(null, 'stock')) }, 'New shelf item'),
      h('button', { type: 'button', class: 'btn ghost', disabled: !!wait, onclick: fresh(() => editItem(null, 'jar')) }, 'New spice jar')),
  ];
}

// ---------------------------------------------------------------- one item
// A press that changes the buttons under the thumb: the ones that come in stay inert for a moment, so a double tap's
// second tap doesn't press them (Restocked's second tap landed on Running low and put it straight back on the list).
let settleUntil = 0;
function settle() {
  settleUntil = Date.now() + 700;
  setTimeout(() => $$('.settling').forEach(el => el.classList.remove('settling')), 720);
}

// Running low, Opened the last one, Empty, Replace it. Undo, for a few seconds, puts the item back as it was and takes
// its new list entry back while the ledger's script hasn't got it (if it has, the item is back anyway, and the toast says so).
const ADDED = 'Undone. If it\'s on your Groceries list already, tick it off there.';
const onlyEntries = failed => failed.every(f => f.coll === 'queue') ? ADDED : '';
function mark(it, state, why) {
  if (state === 'ok') return restock(it);
  it = item(it.id) || it;
  const now = Date.now();
  let entry;
  const rec = ledger.undoable(() => {
    entry = queueEntry(it, queue(), why, newId(6), now);
    if (entry) ledger.put('queue', entry);
    ledger.put('items', { ...it, state, stateAt: now });
  });
  settle();
  buzz(60);
  undoToast(entry ? 'On the list. It reaches Groceries within five minutes.' : 'Already on the list.', ledger, rec, { render, said: onlyEntries });
  render();
}

// The list as the sheet has it now: true once a sync has come back, false if none does in 8 s (no signal). This
// phone's copy can be minutes old (a sticker tap opens the page from it), and the ledger's script may have fetched an
// entry since.
const upToDate = () => Promise.race([ledger.sync(['queue']), new Promise(r => setTimeout(() => r(false), 8000))]);
// Sends what's waiting now, and says whether these queue writes reached the sheet (a send already on its way when
// they were made goes without them, so up to three tries).
async function sent(ids) {
  const left = () => ledger.waiting('queue').some(id => ids.includes(id));
  for (let i = 0; i < 3 && left(); i++) if (!await ledger.flush()) return false;
  return !left();
}
// This item's list entries as the sheet has them now, or null with no answer in 8 s.
function onSheet(id) {
  const ask = ledger.call({ op: 'list', app: 'larder', coll: 'queue', since: 0, match: { item: id } }).then(j => j.docs || [], () => null);
  return Promise.race([ask, new Promise(r => setTimeout(() => r(null), 8000))]);
}

// After Restocked the item's page says so where "On the shopping list since" was, at that notice's height (so nothing
// moves under a second tap), then what the sheet said. It stays while the page is open, for a minute. An answer that
// comes once its page is closed is a toast that names the item, with any others that land while it shows.
const restocked = {};   // item id: { at, stateAt, h, said: null while asking, '' with nothing to say, or the answer }
const SAID = { had: 'It comes off your Groceries list within five minutes.', gone: 'Taken off the list before it reached Groceries.',
  unsure: 'If it\'s on your Groceries list, it comes off within five minutes.' };
const LATE = { had: ['it comes off your Groceries list within five minutes.', 'These come off your Groceries list within five minutes: '],
  gone: ['taken off the list before it reached Groceries.', 'Taken off the list before they reached Groceries: '],
  unsure: ['if it\'s on your Groceries list, it comes off within five minutes.', 'If these are on your Groceries list, they come off within five minutes: '] };
let heard = [], heardUntil = 0;
function answered(it, kind) {
  const r = route(), mine = restocked[it.id];
  if (mine && r.view === 'item' && r.id === it.id) {    // after the moment the buttons are inert, so a longer line moves nothing then
    mine.said = kind ? SAID[kind] : ''; setTimeout(render, Math.max(0, settleUntil - Date.now()));
    if (mine.away && kind) toast(SAID[kind]);            // the page went down to the sticker panel, away from the notice
    return;
  }
  if (!kind) return;
  if (Date.now() > heardUntil) heard = [];
  heard = [...heard.filter(x => x.name !== it.name), { name: it.name, kind }];
  const text = Object.entries(LATE).map(([k, [one, many]]) => {
    const names = heard.filter(x => x.kind === k).map(x => x.name);
    return !names.length ? '' : names.length === 1 ? `${names[0]}: ${one}` : many + nameList(names) + '.';
  }).filter(Boolean).join(' ');
  toast(text);
  heardUntil = Date.now() + toastMs(text);
}

// Restocked, or a new jar: off the list. A new jar from the store (store: true) has no sticker yet: the old jar's
// went out with the old jar. It's saved as not written (newSticker), and the page goes down to the sticker panel. The entries this copy has waiting for the ledger's script are taken back at once,
// in the same save as the item, and sent straight away, so a tab closed a moment later has still sent them (the
// ledger's script skips deleted entries, and ticks off one it had already added). Whether it had is only known
// from the sheet, asked in the same moment, before the take-back reaches it, so that's said once the sheet answers.
function restock(it, { store = false } = {}) {
  it = item(it.id) || it;
  const was = onTheList(it, queue()), now = Date.now();
  let doc = it.kind === 'jar' ? newJar(it, now) : { ...it, state: 'ok', stateAt: now };
  if (store) { const { tagged, ...rest } = doc; doc = { ...rest, newSticker: true }; }
  ledger.put('items', doc);
  for (const q of was.unsent) ledger.del('queue', q.id);
  for (const q of was.added) if (!q.bought && !q.gone) ledger.put('queue', restockedEntry(q, now));   // the ledger's script ticks it off Groceries
  const asked = onSheet(it.id);
  ledger.flush();
  restocked[it.id] = { at: now, stateAt: doc.stateAt, h: $('#app .notice.warn')?.offsetHeight || 0, said: null, away: store };
  $('#toast.show')?.classList.remove('show');   // the notice says it now: a toast from a press a moment ago ("On the list…") goes
  settle();
  buzz(60);
  render();
  if (store) $('#app .nfc')?.scrollIntoView({ block: 'center' });
  return offTheList(it, doc, was, asked);
}
async function offTheList(it, doc, was, asked) {
  const rows = await asked;
  const still = () => { const x = item(it.id); return !!x && (x.state || 'ok') === 'ok' && x.stateAt === doc.stateAt; };
  if (!still()) { delete restocked[it.id]; return; }   // marked again since: this answer is out of date
  const taken = new Set(was.unsent.map(q => q.id));
  let had = was.added.some(q => !q.gone && !q.ticked), unsure = false;
  for (const q of rows || []) {
    if (!taken.has(q.id) && q.item !== it.id) continue;          // another item's (a row a 1.0 ledger deleted carries no item)
    if (q._deleted) { if (taken.has(q.id)) unsure = true; }        // read after the take-back landed: who had it?
    else if (q.synced) {
      if (taken.has(q.id)) had = true;                             // its take-back, landing now, takes it off Groceries
      else if (q.gone || q.ticked) continue;                       // not open on Groceries any more
      else if (when(q) >= (it.stateAt || 0)) { had = true; if (!q.bought) ledger.put('queue', restockedEntry(q, doc.stateAt)); }   // added since this copy synced
    }
    else if (!taken.has(q.id)) { ledger.del('queue', q.id); taken.add(q.id); }   // waiting, and not in this copy yet
  }
  if (!taken.size && !had) return answered(it, '');
  const gone = !!rows && taken.size > 0 && !unsure && await sent([...taken]);
  answered(it, had ? 'had' : gone ? 'gone' : 'unsure');
}

function renderItem(it) {
  const jar = it.kind === 'jar';
  const s = jar ? jarState(it) : null;
  const t = jar ? tare(it) : null;
  const onList = it.state === 'low' || it.state === 'out', replace = listedFor(it, queue()) === 'old';
  // still waiting for the ledger's script: since when its entry went on the list, instead of "On the shopping list since"
  const unsent = onList ? onTheList(it, queue()).unsent.map(when) : [], waitSince = unsent.length ? sinceText(Math.min(...unsent)) : '';
  const done = restocked[it.id], justNow = !onList && done && done.stateAt === it.stateAt && Date.now() - done.at < 60000;
  const calm = Date.now() < settleUntil ? ' settling' : '';
  return [
    crumb('#', 'Everything'),
    h('div', { class: 'tape-wrap' }, h('span', { class: 'tape-cap' }, jar ? (TYPES[it.type] || TYPES.other).label : 'Shelf'), h('h2', { class: 'tape' }, it.name)),
    it.place ? h('p', { class: 'where' }, h('b', {}, 'Kept: '), it.place) : null,
    onList ? h('div', { class: 'notice warn' }, h('p', {}, h('b', {}, it.state === 'out' ? 'Out. ' : replace ? 'To replace. ' : 'Running low. '),
      unsent.length ? (waitSince ? `Waiting to go on Groceries since ${waitSince}.` : 'Waiting to go on Groceries.')
        : it.stateAt > SINCE ? `On the shopping list since ${dayText(today(new Date(it.stateAt)))}.` : 'On the shopping list.'))
      : justNow ? h('div', { class: 'notice ok', role: 'status', style: done.h ? `min-height:${done.h}px` : null },
        h('p', {}, h('b', {}, 'Restocked.'), done.said == null ? ' Checking the shopping list…' : done.said ? ' ' + done.said : '')) : null,
    jar ? h('section', { class: 'card jar' },
      // over the label's weight: the net weight or the empty jar's (one from "It was full" on a part-used jar) is wrong
      s.left && overNet(it, s.left) ? [h('p', { class: 'notice warn' }, `Pinch sees ${Math.round(s.left.g)} g in a jar labelled ${it.netUnit === 'oz' ? `${ozText(it.netG)} oz (${it.netG} g)` : it.netG + ' g'}: check the net weight and the empty jar's weight in Edit.`),
        h('p', { class: 'muted' }, `Weighed on Pinch ${stampText(when(s.w))}.`)]
      : s.left ? [h('div', { class: 'big' }, h('b', {}, s.left.pct + '%'), h('span', {}, ` left · ${s.left.g} g of ${it.netG} g`)),
        h('div', { class: 'meter ' + (isLow(it, s.left.pct) ? 'warn' : '') }, h('i', { style: `width:${s.left.pct}%` })),
        h('p', { class: 'muted' }, `Weighed on Pinch ${stampText(when(s.w))}.`)]
        : h('p', { class: 'muted' }, s.w ? `Pinch weighed it at ${s.w.gross} g, but the empty jar's weight isn't known yet.`
          : (it.bought ? 'Not weighed since it was bought. ' : 'Not weighed yet. ') + (it.newSticker ? 'Write its sticker below, then set it on Pinch.' : 'Set it on Pinch.')),
      s.age ? h('p', {}, h('span', { class: 'chip ' + AGE[s.age.state][0] }, AGE[s.age.state][1]), ' ' + [bestByText(it).replace(/^b/, 'B'), !it.bought ? '' : daysSince(it.bought) < 1 ? 'Bought today' : `Bought ${dayText(it.bought)} · ${ageText(it.bought)} old`].filter(Boolean).join(' · ')) : h('p', { class: 'muted' }, 'No Best by or bought date yet.'),
      !t && s.w && it.netG ? h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn ghost', onclick: () => { ledger.put('items', { ...it, fullG: s.w.gross }); toast('Full weight set.'); render(); } }, `It was full: use ${s.w.gross} g`)) : null,
      h('dl', { class: 'facts' },
        it.netG ? [h('dt', {}, 'Net weight'), h('dd', {}, it.netUnit === 'oz' ? `${ozText(it.netG)} oz (${it.netG} g)` : it.netG + ' g')] : null,
        t ? [h('dt', {}, 'Empty jar'), h('dd', {}, t + ' g')] : null,
        h('dt', {}, 'Goes on the list at'), h('dd', {}, (it.lowPct || 20) + '%'))) : null,
    h('div', { class: 'btns stack' + calm },
      onList ? h('button', { type: 'button', class: 'btn big', onclick: () => jar ? boughtJar(it, t) : restock(it) }, jar ? 'Bought a new jar' : 'Restocked')
        : [h('button', { type: 'button', class: 'btn big', onclick: () => mark(it, 'out', 'out') }, jar ? 'Empty: put it on the list' : 'Opened the last one'),
           h('button', { type: 'button', class: 'btn ghost wide', onclick: () => mark(it, 'low', 'low') }, 'Running low'),
           // fading or old by McCormick's times, though not low: on the list to buy a fresh jar
           jar && s.age && s.age.state !== 'fresh' ? h('button', { type: 'button', class: 'btn ghost wide replace', onclick: () => mark(it, 'low', 'old') }, 'Replace it: put it on the list') : null]),
    jar && !onList ? h('div', { class: 'btns' + calm }, h('button', { type: 'button', class: 'btn ghost', onclick: () => boughtJar(it, t) }, 'Bought a new jar')) : null,
    it.buy ? h('p', { class: 'muted' }, 'On the list as: ', h('b', {}, it.buy)) : null,
    it.note ? h('p', {}, it.note) : null,
    h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn ghost', onclick: () => editItem(it) }, 'Edit')),
    nfcPanel(tagUrl('p', it.id), { note: !jar ? 'On the shelf edge where the thing lives.' : it.newSticker
      ? 'Stick a new sticker under the new jar and write it here. The old jar\'s sticker can go out with the jar.' : 'Under the jar, in the middle of the base, so Pinch can read it too.',
      sample: !!ledger.demo, tagged: it.tagged, onWritten: () => { const { newSticker, ...now } = item(it.id) || it; ledger.put('items', { ...now, tagged: today() }); render(); } }),
  ];
}

// Bought a new jar, on the list or before it went on: the same jar refilled, its sticker still under it, or a new one
// from the store, which needs a sticker of its own before Pinch can tell which jar it is.
async function boughtJar(it, t) {
  const v = await sheet({ title: 'A new jar?', body: h('p', {}, 'Sets the bought date to today and starts its weighings again. ' + (t
    ? `The empty jar stays at ${t} g (change it in Edit if the new jar is a different one). ` : '') + 'A jar from the store needs a new sticker under it.'),
    ok: 'A new jar from the store', other: 'Refilled the same jar' });
  if (!v) return;
  restock(it, { store: !v.__other });
}

async function editItem(it, kind = it?.kind || 'stock', presetId = null) {
  const jar = kind === 'jar';
  const fields = [
    { name: 'name', label: 'Name', value: it?.name, required: true, placeholder: jar ? 'Smoked paprika' : 'Coffee beans' },
    { name: 'place', label: 'Where it\'s kept', value: it?.place, placeholder: jar ? 'Spice drawer' : 'Pantry, top shelf' },
    { name: 'buy', label: 'On the shopping list as', value: it?.buy, placeholder: 'Leave blank to use the name', hint: 'Brand and size help: "Coffee beans, 2 lb bag".' },
  ];
  // the net weight is a number and a unit beside it (a phone's number keypad has no letters); grams are what's saved,
  // with the unit it was typed in, so Edit shows it the same way again
  const unitWas = it ? (it.netUnit === 'oz' ? 'oz' : 'g') : 'oz', netWas = it?.netG ? (unitWas === 'oz' ? ozText(it.netG) : String(it.netG)) : '';
  if (jar) fields.push(
    { name: 'type', label: 'Kind', type: 'select', value: it?.type || 'ground', options: Object.entries(TYPES).map(([k, v]) => [k, v.label]) },
    { name: 'net', label: 'Net weight on the label', value: netWas, placeholder: '3.12', inputmode: 'decimal' },
    { name: 'netUnit', label: 'Unit', type: 'select', value: unitWas, options: [['oz', 'oz'], ['g', 'g']] },
    { name: 'bestBy', label: 'Best by', type: 'month', value: it?.bestBy, hint: 'Printed on the jar. The month is enough.' },
    { name: 'bought', label: 'Bought (if you know it)', type: 'date', value: it?.bought, hint: 'Used for its age when there\'s no Best by.' },
    { name: 'tare', label: 'Empty jar weight in grams (if you know it)', value: it?.tareG ? String(it.tareG) : '', placeholder: 'Leave blank: Pinch works it out from a full jar', inputmode: 'decimal' },
    { name: 'low', label: 'Put it on the list at (%)', type: 'number', value: it?.lowPct || 20, inputmode: 'numeric' });
  fields.push({ name: 'note', label: 'Note', type: 'textarea', rows: 2, value: it?.note });
  // The jar's Best by and weights as typed: the net weight in grams, with the unit it was typed in, and the empty jar's; or the
  // line that says why they don't read.
  const weights = v => {
    let net = null, netUnit = v.netUnit === 'g' ? 'g' : 'oz', tareG = null;
    if (!jar) return { net, netUnit, tareG };
    // a browser with no month picker (Firefox, Safari on a computer) gives a plain box to type in
    if (v.bestBy && !bestByEnd(v)) return { field: 'bestBy', line: 'Best by: the year and month, like 2027-04.' };
    net = v.net === '' ? null : netGrams(v.net, netUnit);
    if (v.net && net == null) return { field: 'net', line: 'Net weight: a number, like 3.12.' };
    tareG = v.tare.trim() === '' ? null : netGrams(v.tare, 'g');   // grams, a comma for the decimal point as in the net weight
    if (v.tare.trim() && tareG == null) return { field: 'tare', line: 'Empty jar weight: a number, like 196.' };
    if (/oz/i.test(v.net)) netUnit = 'oz'; else if (/g/i.test(v.net)) netUnit = 'g';
    if (it?.netG && v.net === netWas && netUnit === unitWas) net = it.netG;   // as it was: no drift through ounces
    return { net, netUnit, tareG };
  };
  // a new item starts now: a Pinch entry from before it (an item deleted and made again) isn't its
  const made = (v, w) => {
    const id = it?.id || presetId || uniqueSlug(v.name, new Set(ledger.docs('items').map(x => x.id)));
    const doc = { ...(it || { state: 'ok', stateAt: Date.now() }), id, kind, name: v.name, place: v.place, buy: v.buy, note: v.note };
    if (jar) Object.assign(doc, { type: v.type, netG: w.net, netUnit: w.netUnit, bought: v.bought || null, bestBy: v.bestBy || null, tareG: w.tareG, lowPct: Number(v.low) || 20 });
    // with no bought date, its weighings still start somewhere: today for a new jar, where they did for one that had a date
    if (jar && !v.bought) doc.jarAt = it ? jarSince(it) : new Date().setHours(0, 0, 0, 0);
    return doc;
  };
  // A Save that can't go keeps the sheet open with everything typed: a weight that doesn't read, or the ledger not
  // heard from yet. A weight that looks like the other unit is asked about in a sheet over this one, and Cancel there
  // comes back to this one as it was.
  let ready = null;
  const UNSURE = { field: 'net', line: 'Not saved. Check the net weight and its unit.' };
  const check = async v => {
    const w = weights(v);
    if (w.line) return w;
    if (!it && !ledger.synced('items')) return STILL_LOADING;
    const no = refusedLine(made(v, w));
    if (no) return no;
    const oz = jar && w.net !== it?.netG ? ouncesInstead(v.net, w.netUnit) : null;
    if (oz) {
      const n = v.net.replace(/\s*(g|grams?)\s*$/i, '');
      // sheet titles are set in capitals, and "3.12 G" isn't grams: the title names both units in words
      const ans = await sheet({ title: 'Ounces or grams?', body: h('p', {}, `You typed ${n} g. Most jars this size are ounces: ${n} oz is ${oz} g.`), ok: `Use ${oz} g`, other: `Keep ${w.net} g` });
      if (!ans) return UNSURE;
      if (!ans.__other) { w.net = oz; w.netUnit = 'oz'; }
    }
    const gr = jar && w.net !== it?.netG ? gramsInstead(v.net, w.netUnit) : null;
    if (gr) {
      const n = v.net.trim();
      const ans = await sheet({ title: 'Ounces or grams?', body: h('p', {}, `You typed ${n} oz, which is ${w.net} g, more than most jars. Labels give grams in brackets: ${n} g is ${ozText(gr)} oz.`),
        ok: `Use ${n} g`, other: `Keep ${n} oz` });
      if (!ans) return UNSURE;
      if (!ans.__other) { w.net = gr; w.netUnit = 'g'; }
    }
    ready = w;
  };
  const asked = sheet({ title: it ? 'Edit ' + it.name : jar ? 'New spice jar' : 'New shelf item', danger: it ? 'Delete' : null, fields, check,
    draft: 'item:' + (it?.id || `new-${kind}:${presetId || ''}`) });   // kept for this tab until Save or Cancel
  if (jar) unitBeside();
  const v = await asked;
  if (!v) return;
  // Deleted: its list entries still waiting for the ledger's script go in the same save, so it doesn't add a thing that's gone
  if (v.__danger) {
    const waiting = () => onTheList(it, queue()).unsent;
    if (!await confirmSheet(`Delete ${it.name}?`, 'Its sticker will open "not found" until you make an item with the same id.' + (waiting().length ? ' It comes off the shopping list too: it hasn\'t reached Groceries yet.' : ''), 'Delete', { danger: true })) return;
    const rec = ledger.undoable(() => { ledger.del('items', it.id); for (const q of waiting()) ledger.del('queue', q.id); });
    go('#'); undoToast(`${it.name} deleted.`, ledger, rec, { render, undone: () => go('#' + it.id) }); return;
  }
  // made from a sticker's page, and the item came in from the ledger while the sheet was open: keep that one
  if (!it && presetId && item(presetId)) { toast(`There's already ${item(presetId).name} on this sticker.`, 'bad'); go('#' + presetId); render(); return; }
  const doc = made(v, ready), id = doc.id;
  ledger.put('items', doc);
  go('#' + id); render();
  // An entry still waiting for the ledger's script goes on its list under the new name, but only if the sheet, asked now,
  // says it's still waiting: rewriting one the ledger's script has fetched would have it added again. No answer, no change.
  const text = doc.buy || doc.name, renamed = () => onTheList(doc, queue()).unsent.filter(q => q.text !== text);
  if (!renamed().length || !await upToDate()) return;
  const ids = renamed().map(q => q.id);
  for (const q of renamed()) ledger.put('queue', { ...q, text });
  sent(ids);
}

// The Edit sheet's unit choice sits beside the net weight's number, with what it comes to in grams under them.
function unitBeside() {
  const net = $('dialog[open] #f-net'), unit = $('dialog[open] #f-netUnit');
  if (!net || !unit) return;
  const own = unit.closest('.field'), row = h('span', { class: 'with-unit' }), hint = h('small', { class: 'net-hint', 'aria-live': 'polite' });
  net.replaceWith(row); row.append(net, unit); own.remove();
  unit.setAttribute('aria-label', 'Unit');
  row.after(hint);
  const show = () => { const g = netGrams(net.value, unit.value); hint.textContent = g != null && (unit.value === 'oz' || /oz/i.test(net.value)) ? `= ${g} g` : ''; };
  net.addEventListener('input', show); unit.addEventListener('change', show); show();
}

// ---------------------------------------------------------------- frame
function render() {
  const r = route();
  if (!ledger.connected) {
    mount(app, h('div', { class: 'card' }, h('h2', {}, 'Connect first'),
      h('p', {}, 'Larder keeps its shelves in your Switchboard ledger. Open Switchboard and press Connect beside Larder.'),
      h('div', { class: 'btns' }, h('a', { class: 'btn', href: 'https://tag.junkdrawer.works/#apps' }, 'Open Switchboard'), h('a', { class: 'btn ghost', href: '?demo' }, 'Try the sample'))));
    return;
  }
  let body;
  if (r.view === 'item') {
    const it = item(r.id), wait = ledger.notReady('items'), badId = refusal({ id: r.id });
    body = it ? renderItem(it) : [crumb('#', 'Everything'), h('p', { class: 'empty' }, wait || (badId ? `"${r.id}" can't be an item's id: letters, digits and dashes only.` : `Nothing called "${r.id}" yet.`)),
      !wait && !badId ? h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: fresh(() => item(r.id) ? render() : editItem(null, 'stock', r.id)) }, 'Make it a shelf item'),
        h('button', { type: 'button', class: 'btn ghost', onclick: fresh(() => item(r.id) ? render() : editItem(null, 'jar', r.id)) }, 'Make it a spice jar')) : null];
  } else body = renderHome();
  mount(app, body);
  const st = $('#sync'); st.className = 'sync ' + ledger.state; st.textContent = ledger.statusText();
  if (ledger.demo && !$('.sample-out')) st.after(sampleLink());
  document.title = r.view === 'item' && item(r.id) ? `${item(r.id).name} · Larder` : 'Larder';
}

onRoute(() => { for (const id in restocked) if (route().id !== id) delete restocked[id]; render(); });
ledger.on(() => { const st = $('#sync'); if (st) { st.className = 'sync ' + ledger.state; st.textContent = ledger.statusText(); } });
// The ledger's line said aloud only when it goes wrong, and when it's saved again after that
sayLedger(ledger);
render();
// Pinch adds a list entry itself when a jar weighs in low; mark that jar low here, once.
// And an entry left waiting from before the item's last restock (the phone that restocked it was closed before its
// take-back went) is taken back, before the ledger's script adds it.
// And one still waiting for an item that has been deleted (another phone listed it before the delete reached it).
// And an item ticked off your Groceries list (its entry marked bought there) is restocked, once, and said.
function reconcile() {
  const list = queue(), back = [];   // once: each item's entries are its own, so one item's change doesn't change another's
  for (const it of items()) {
    const q = pinchLow(it, list), got = listBought(it, list);
    if (q) ledger.put('items', { ...it, state: 'low', stateAt: when(q) });
    else if (got) { ledger.put('items', boughtDoc(it, got)); back.push(it.name); }
    else for (const old of leftovers(it, list)) ledger.del('queue', old.id);
  }
  for (const q of list) if (!q.synced && ledger.gone('items', q.item)) ledger.del('queue', q.id);
  if (back.length) toast(`Ticked off the shopping list, so restocked: ${nameList(back)}.`);
}
ledger.keepUp(['items', 'weighs', 'queue'], () => { reconcile(); render(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
window.__larder = { ledger, render, reconcile };

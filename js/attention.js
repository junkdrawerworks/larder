// What Switchboard's front page says about Larder. Switchboard imports this file from larder.junkdrawer.works and hands
// it the records it has read from the ledger (read only, with the key it holds), so its lines follow Larder's own rules
// in stock.js and its search's. No DOM and no ledger here: unit-tested in test/attention.test.mjs. (Pinch's weighings
// aren't read: the list says what's low.)
// read(coll): that collection's records, deleted ones left out. A link is relative to Larder's address.
import { pinchLow, moveStatus, listBought } from './stock.js';

export const COLLS = ['items', 'queue'];
// On the list: marked low or out, or listed by Pinch since its last restock (Larder marks that one low when it next opens),
// unless it was ticked off Groceries since it went on (Larder marks that one restocked when it next opens).
const listed = (item, queue) => !listBought(item, queue) && (item.state === 'low' || item.state === 'out' || !!pinchLow(item, queue));

// Needs a look: [{ text, href }], [] when nothing does. How many things are on the list ('Larder: 1 on the list'), and
// Larder's own notice when the ledger's script has stopped picking the list up.
export function look(read, now = new Date()) {
  const queue = read('queue'), n = read('items').filter(it => listed(it, queue)).length, moving = moveStatus(queue, now.getTime());
  return [n ? { text: `Larder: ${n} on the list`, href: './' } : null, moving.late ? { text: `Larder: ${moving.notice[0]}`, href: './' } : null].filter(Boolean);
}

// Find anything: every item, by name, as Larder's own search lists them, each with where it's kept and whether it's on
// the list ('Spice drawer · on the list'), opening the item. texts: what Larder's search looks in (stock.js matches:
// the name, the place and the shopping-list text), which Switchboard matches with the kit's find.js, as Larder does.
export function things(read) {
  const queue = read('queue');
  return [...read('items')].sort((a, b) => String(a.name).localeCompare(String(b.name))).map(it => ({
    name: String(it.name ?? it.id), where: [it.place, listed(it, queue) ? 'on the list' : ''].filter(Boolean).join(' \u00b7 '), href: '#' + it.id,
    texts: [it.name, it.place, it.buy] }));
}

// Check a tag: what each sticker is for, { id: { name, where } }. A shelf's or a jar's sticker: the item and where it's kept.
export function tags(read) {
  return Object.fromEntries(read('items').map(it => [it.id, { name: String(it.name ?? it.id), where: String(it.place ?? '') }]));
}

// What Switchboard's front page says about Larder. Switchboard imports this file from larder.junkdrawer.works and hands
// it the records it has read from the ledger (read only, with the key it holds), so its lines follow Larder's own rules
// in stock.js. No DOM and no ledger here: unit-tested in test/attention.test.mjs. (Pinch's weighings aren't read: the
// list says what's low.)
// read(coll): that collection's records, deleted ones left out. A link is relative to Larder's address.
import { pinchLow, haStatus } from './stock.js';

export const COLLS = ['items', 'queue'];
// On the list: marked low or out, or listed by Pinch since its last restock (Larder marks that one low when it next opens).
const listed = (item, queue) => item.state === 'low' || item.state === 'out' || !!pinchLow(item, queue);

// Needs a look: [{ text, href }], [] when nothing does. How many things are on the list ('Larder: 1 on the list'), and
// Larder's own notice when Home Assistant has stopped picking the list up.
export function look(read, now = new Date()) {
  const queue = read('queue'), n = read('items').filter(it => listed(it, queue)).length, ha = haStatus(queue, now.getTime());
  return [n ? { text: `Larder: ${n} on the list`, href: './' } : null, ha.late ? { text: `Larder: ${ha.notice[0]}`, href: './' } : null].filter(Boolean);
}

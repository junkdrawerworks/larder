// Larder's own checks, run by test/e2e.mjs on a phone-sized page.
const fakeNfc = () => { window.__nfc = { writes: [] }; window.NDEFReader = class { async write(m) { window.__nfc.writes.push(m.records[0].data); } async scan() {} }; };
export async function appChecks({ page, ctx, base, assert, problems }) {
  assert.match(await page.locator('#app').innerText(), /connect first/i);
  await page.addInitScript(fakeNfc);
  await page.goto(base + '?demo');
  await page.waitForSelector('.list .row');
  assert.equal(await page.locator('.list .row').count(), 8);
  await page.fill('.search', 'cum');
  assert.equal(await page.locator('.list .row').count(), 1);
  await page.fill('.search', 'saffron');
  assert.match(await page.locator('.list').innerText(), /You don't have it/);
  await page.fill('.search', '');
  await page.click('.tabs >> text=Spices');
  assert.equal(await page.locator('.list .row').count(), 4);
  // a jar: what's left and how old
  await page.goto(base + '?demo#smoked-paprika');
  await page.waitForSelector('.jar .big');
  assert.match(await page.locator('.jar .big').innerText(), /32%/);
  await page.goto(base + '?demo#cumin');
  await page.waitForSelector('.jar .big');
  assert.match(await page.locator('.jar').innerText(), /19%[\s\S]*fading/i);
  // a shelf: the last one opened goes on the list, once
  const unsent = id => page.evaluate(id => window.__larder.ledger.docs('queue').filter(q => q.item === id && !q.synced).map(q => q.text), id);
  await page.goto(base + '?demo#coffee');
  await page.click('text=Opened the last one');
  await page.waitForSelector('.toast.show >> text=On the list');
  await page.waitForSelector('.notice.warn >> text=Out.');
  assert.equal(await page.evaluate(() => window.__larder.ledger.docs('queue').filter(q => q.item === 'coffee').length), 1);
  // renamed while it waits for Home Assistant: the list gets the new name
  await page.click('#app >> text=Edit');
  await page.fill('#f-buy', 'Coffee beans, 5 lb bag');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('text=On the list as: Coffee beans, 5 lb bag');
  assert.deepEqual(await unsent('coffee'), ['Coffee beans, 5 lb bag'], 'the waiting entry kept the old name');
  // restocked before Home Assistant fetched it (a mis-tap put right): it's taken back
  await page.click('text=Restocked');
  await page.waitForSelector('.toast.show >> text=Restocked. Taken off the list before Home Assistant got it.');
  await page.waitForSelector('text=Opened the last one');
  assert.deepEqual(await unsent('coffee'), [], 'a restocked item still waits to go on the list');
  await page.click('text=Write sticker');
  await page.waitForFunction(() => window.__nfc.writes[0] === 'https://tag.junkdrawer.works/p/coffee');
  await page.waitForFunction(() => /^Written [A-Z][a-z]{2} \d{1,2}, \d{4}\.$/.test(document.querySelector('.nfc .state')?.textContent || ''));
  assert.equal(await page.locator('.nfc > .msg:last-child').textContent(), 'Written. Tap it with the phone to check it opens this page.');
  // one Home Assistant already added, put on the list in the sample on Nov 24
  await page.goto(base + '?demo#hvac-filters');
  assert.equal(await page.locator('.notice.warn').innerText(), 'Running low. On the shopping list since Nov 24, 2026.');
  // a record with no real time for it (the sample used to say 1): no date at all, not Dec 31, 1969
  await page.evaluate(() => { const { ledger, render } = window.__larder; ledger.put('items', { ...ledger.doc('items', 'hvac-filters'), stateAt: 1 }); render(); });
  assert.equal(await page.locator('.notice.warn').innerText(), 'Running low. On the shopping list.');
  await page.click('text=Restocked');
  await page.waitForSelector(".toast.show >> text=Restocked. Tick it off Home Assistant's list too.");
  // a jar Pinch put on the list, then a new jar bought: the old jar's weighing and purchase date go
  await page.goto(base + '?demo#cumin');
  await page.waitForSelector('.jar .big');
  await page.evaluate(() => {
    const { ledger, reconcile, render } = window.__larder, at = Date.now() - 60000;
    ledger.put('weighs', { id: 'w8', item: 'cumin', gross: 202, at, from: 'pinch' });
    ledger.put('queue', { id: 'q8', item: 'cumin', text: 'Cumin, ground', why: 'pinch', at, synced: false });
    reconcile(); render();
  });
  await page.waitForSelector('.notice.warn >> text=Running low.');
  assert.match(await page.locator('.jar .big').innerText(), /^14%/);
  await page.click('text=Bought a new jar');
  await page.waitForSelector('.toast.show >> text=Restocked. Taken off the list before Home Assistant got it.');
  await page.waitForSelector('text=Empty: put it on the list');
  let jar = await page.locator('.jar').innerText();
  assert.match(jar, /Not weighed since it was bought\. Set it on Pinch\./, 'the old jar\'s weighing still shows');
  assert.match(jar, /Bought today/);
  assert.match(jar, /Empty jar\s+196 g/, 'the empty jar weight was lost');
  assert.doesNotMatch(jar, /It was full/);
  assert.deepEqual(await unsent('cumin'), []);
  // a new jar before the old one went on the list, the old one weighed an hour ago: the same, after a yes
  await page.goto(base + '?demo#oregano');
  await page.evaluate(() => { window.__larder.ledger.put('weighs', { id: 'w7', item: 'oregano', gross: 202.4, at: Date.now() - 3600000 }); window.__larder.render(); });
  await page.waitForSelector('.jar .big >> text=30%');
  await page.click('text=Bought a new jar');
  await page.waitForSelector('dialog >> text=The empty jar stays at 196 g');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('.jar >> text=Not weighed since it was bought');
  jar = await page.locator('.jar').innerText();
  assert.match(jar, /Bought today/);
  assert.match(jar, /Empty jar\s+196 g/);
  assert.doesNotMatch(jar, /It was full/, "the old jar's weight offered as the new one's");
  // an address typed by hand that can't be an id: no offer to make it (the ledger would refuse it)
  await page.goto(base + '?demo#tree%20topper');
  await page.waitForSelector("text=can't be an item's id");
  assert.equal(await page.locator('text=Make it a shelf item').count(), 0);
  // a new jar from a sticker that isn't set up yet, then Pinch's weighing sets its full weight
  await page.goto(base + '?demo#garam');
  await page.click('text=Make it a spice jar');
  await page.fill('#f-name', 'Garam masala');
  await page.fill('#f-net', '1.5 oz');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('.tape >> text=Garam masala');
  assert.match(await page.locator('.jar').textContent(), /Bought today/, 'a jar bought today');
  assert.doesNotMatch(await page.locator('.jar').textContent(), /today old/);
  await page.evaluate(() => { window.__larder.ledger.put('weighs', { id: 'w9', item: 'garam', gross: 230.5, at: Date.now() + 1000 }); window.__larder.render(); });
  await page.click('text=It was full: use 230.5 g');
  await page.waitForSelector('.jar .big >> text=100%');
  await ledgerChecks({ page, ctx, base, assert, problems });
}

// Two tabs of Larder on one phone (the installed app left open, and the tab a sticker tap opens), connected to a
// pretend ledger (the kit's own DemoLedger behind script.google.com). The route stays, refusing, once these are done.
async function ledgerChecks({ page, ctx, base, assert, problems }) {
  const from = problems.length;
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const listed = Date.now() - 86400000;
  const google = new DemoLedger({ 'larder.items': [{ id: 'coffee', kind: 'stock', name: 'Coffee beans', state: 'low', stateAt: listed }],
    'larder.queue': [{ id: 'qc1', item: 'coffee', text: 'Coffee beans', why: 'low', at: listed, synced: false }] });
  let up = true;
  await ctx.route('https://script.google.com/**', route => (up
    ? route.fulfill({ contentType: 'application/json', body: JSON.stringify(google.handle(JSON.parse(route.request().postData() || '{}'))) })
    : route.abort('internetdisconnected')));
  await page.goto(base);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('larder.ledger', JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) })); });
  await page.goto('about:blank');
  await page.goto(base + '#coffee');
  await page.waitForSelector('.notice.warn >> text=Running low');
  // the sticker tap: a second tab, where it's restocked
  const tap = await ctx.newPage();
  await tap.goto(base + '#coffee');
  await tap.click('text=Restocked');
  await tap.waitForSelector('text=Opened the last one');
  await tap.waitForFunction(() => !/Saving/.test(document.querySelector('#sync').textContent));
  assert.equal(google.store['larder.queue'].qc1._deleted, true, 'the entry Home Assistant hadn\'t fetched is still in the sheet');
  // the first tab shows it without a reload, and its next change doesn't put the old state back
  await page.waitForSelector('text=Opened the last one', { timeout: 5000 });
  await page.click('text=Edit');
  await page.fill('#f-note', 'The big bag');
  await page.click('dialog >> button[type=submit]');
  await page.waitForFunction(() => !/Saving/.test(document.querySelector('#sync').textContent));
  assert.equal(google.store['larder.items'].coffee.state, 'ok', 'the restock stays');
  assert.equal(google.store['larder.items'].coffee.note, 'The big bag');
  await tap.close();
  up = false;
  await page.evaluate(() => localStorage.clear());
  await page.goto(base);
  for (let i = problems.length - 1; i >= from; i--) if (/script\.google\.com|Failed to load resource: net::ERR_INTERNET_DISCONNECTED/.test(problems[i])) problems.splice(i, 1);
}

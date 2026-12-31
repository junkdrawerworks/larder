// Larder's own checks, run by test/e2e.mjs on a phone-sized page.
const fakeNfc = () => { window.__nfc = { writes: [] }; window.NDEFReader = class { async write(m) { window.__nfc.writes.push(m.records[0].data); } async scan() {} }; };
// A phone with the page resized above its on-screen keyboard (390 x 500): the jar sheet opens with the focus on its
// title, not a field (so the keyboard waits for a tap), is named by it, and every field, focused in turn, sits above
// the Save bar, the net weight's unit beside it too.
async function keyboardChecks({ ctx, base, assert }) {
  const { fieldsUnderBar } = await import('./kit-checks.mjs');
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 500 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    const page = await phone.newPage();
    await page.goto(base + '?demo');
    await page.click('text=New spice jar');
    await page.getByRole('dialog', { name: 'New spice jar' }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'H2', 'a field took the focus on a touch screen, so the keyboard covered the sheet');
    assert.deepEqual(await fieldsUnderBar(page), [], 'a focused field sits under the Save bar');
  } finally { await phone.close(); }
}

export async function appChecks({ page, ctx, base, assert, problems }) {
  assert.match(await page.locator('#app').innerText(), /connect first/i);
  await page.addInitScript(fakeNfc);
  await page.goto(base + '?demo');
  await page.waitForSelector('.list .row');
  assert.equal(await page.locator('.list .row').count(), 8);
  // the sample says so under the name, with the way out beside it
  assert.equal(await page.locator('#sync').textContent(), 'Sample data: nothing is kept');
  assert.deepEqual(await page.locator('#sync + a.sample-out').evaluate(a => [a.textContent, a.getAttribute('href')]), ['Leave the sample', './']);
  await page.fill('.search', 'cum');
  assert.equal(await page.locator('.list .row').count(), 1);
  await page.fill('.search', 'saffron');
  assert.match(await page.locator('.list').innerText(), /You don't have it/);
  await page.fill('.search', '');
  await page.click('.tabs >> text=Spices');
  assert.equal(await page.locator('.list .row').count(), 4);
  // a jar at or under its list line says "low" in words, not only in amber
  assert.deepEqual(await page.locator('a.row[href="#cumin"] .chip').allTextContents(), ['fading', '19% · low'], 'a low jar is marked by colour alone');
  assert.deepEqual(await page.locator('a.row[href="#smoked-paprika"] .chip').allTextContents(), ['32%']);
  // typed as a keyboard and a person do, and from the Spices tab: it's found, wherever it is
  const found = async q => { await page.fill('.search', q); return page.locator('.list .row .t').allTextContents(); };
  assert.deepEqual(await found('coffee'), ['Coffee beans'], "on the Spices tab, 'coffee' said you don't have it");
  assert.equal(await page.locator('.tabs [aria-pressed=true]').textContent(), 'Everything');
  assert.equal(await page.locator('.tabs [role=tab]').count(), 0, 'the filter claims to be tabs, with no panels to switch');
  assert.deepEqual(await found('cumin '), ['Cumin, ground'], 'a trailing space');
  assert.deepEqual(await found('ground cumin'), ['Cumin, ground'], 'word order');
  assert.deepEqual(await found('2 lb bag'), ['Coffee beans'], 'the shopping-list text');
  assert.deepEqual(await found('saffron '), []);
  assert.equal(await page.locator('.list .empty').textContent(), 'No "saffron". You don\'t have it.');
  await page.click('.tabs >> text=Spices');
  assert.equal(await page.inputValue('.search'), '', 'a tab clears the search');
  assert.equal(await page.locator('.list .row').count(), 4);
  await page.click('.tabs >> text=Everything');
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
  // renamed while it waits for the ledger's script: the list gets the new name
  await page.click('#app >> text=Edit');
  await page.fill('#f-buy', 'Coffee beans, 5 lb bag');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('text=On the list as: Coffee beans, 5 lb bag');
  await page.waitForFunction(() => window.__larder.ledger.docs('queue').some(q => q.item === 'coffee' && q.text === 'Coffee beans, 5 lb bag'), null, { timeout: 3000 })
    .catch(() => {});
  assert.deepEqual(await unsent('coffee'), ['Coffee beans, 5 lb bag'], 'the waiting entry kept the old name');
  // restocked before the ledger's script fetched it (a mis-tap put right): it's taken back
  await page.click('text=Restocked');
  await page.waitForSelector('.notice.ok >> text=Restocked. Taken off the list before it reached Groceries.');
  await page.waitForSelector('text=Opened the last one');
  assert.deepEqual(await unsent('coffee'), [], 'a restocked item still waits to go on the list');
  // a double tap on Restocked (touch taps 150 ms apart): nothing moves under the thumb and the second tap presses nothing
  await page.click('text=Opened the last one');
  await page.waitForSelector('.notice.warn >> text=Out.');
  await page.waitForTimeout(800);
  const big = await page.locator('.btn.big').boundingBox();
  await page.touchscreen.tap(big.x + big.width / 2, big.y + big.height / 2);
  await page.waitForTimeout(150);
  assert.ok(Math.abs((await page.locator('.btn.big').boundingBox()).y - big.y) <= 2, 'the buttons moved under the thumb');
  await page.touchscreen.tap(big.x + big.width / 2, big.y + big.height / 2);
  await page.waitForSelector('.notice.ok >> text=Restocked.');
  assert.equal(await page.locator('.toast.show').count(), 0, 'Opened the last one\'s "On the list" toast stayed up under the Restocked notice');
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => window.__larder.ledger.doc('items', 'coffee').state), 'ok', "a double tap's second tap put it back on the list");
  assert.deepEqual(await unsent('coffee'), []);
  assert.equal(await page.locator('.nfc .msg.sample').textContent(), 'This writes a real sticker with the sample\'s link.');
  await page.click('text=Write sticker');
  await page.waitForFunction(() => window.__nfc.writes[0] === 'https://tag.junkdrawer.works/p/coffee');
  await page.waitForFunction(() => /^Written [A-Z][a-z]{2} \d{1,2}, \d{4}\.$/.test(document.querySelector('.nfc .state')?.textContent || ''));
  assert.equal(await page.locator('.nfc > .msg:last-child').textContent(), 'Written. Tap it with the phone to check it opens this page.');
  // one the ledger's script already added, put on the list in the sample on Nov 24
  await page.goto(base + '?demo#hvac-filters');
  assert.equal(await page.locator('.notice.warn').innerText(), 'Running low. On the shopping list since Nov 24, 2026.');
  // a record with no real time for it (the sample used to say 1): no date at all, not Dec 31, 1969
  await page.evaluate(() => { const { ledger, render } = window.__larder; ledger.put('items', { ...ledger.doc('items', 'hvac-filters'), stateAt: 1 }); render(); });
  assert.equal(await page.locator('.notice.warn').innerText(), 'Running low. On the shopping list.');
  await page.click('text=Restocked');
  await page.waitForSelector(".notice.ok >> text=Restocked. It comes off your Groceries list within five minutes.");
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
  await page.click('dialog[open] >> text=Refilled the same jar');
  await page.waitForSelector('.notice.ok >> text=Restocked. Taken off the list before it reached Groceries.');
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
  // a jar Pinch once listed (the ledger's script took it), deleted, then made again from its sticker: a fresh jar, not one
  // "on the shopping list since" the old entry's day
  await page.goto('about:blank');
  await page.goto(base + '?demo#smoked-paprika');
  await page.evaluate(() => window.__larder.ledger.put('queue', { id: 'q9', item: 'smoked-paprika', text: 'Smoked paprika', why: 'pinch', at: Date.now() - 6 * 86400000, synced: true }));
  await page.click('#app >> text=Edit');
  await page.click('dialog >> text=Delete');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('.search');
  await page.goto(base + '?demo#smoked-paprika');
  await page.click('text=Make it a spice jar');
  await page.fill('#f-name', 'Smoked paprika');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('.tape >> text=Smoked paprika');
  await page.evaluate(() => { window.__larder.reconcile(); window.__larder.render(); });
  assert.equal(await page.locator('.notice.warn').count(), 0, "the old jar's Pinch entry put the new one on the list");
  await page.waitForSelector('text=Empty: put it on the list');
  // an address typed by hand that can't be an id: no offer to make it (the ledger would refuse it)
  await page.goto(base + '?demo#tree%20topper');
  await page.waitForSelector("text=can't be an item's id");
  assert.equal(await page.locator('text=Make it a shelf item').count(), 0);
  // a new jar from a sticker that isn't set up yet, then Pinch's weighing sets its full weight
  await page.goto(base + '?demo#garam');
  await page.click('text=Make it a spice jar');
  await page.fill('#f-name', 'Garam masala');
  await page.fill('#f-net', '1.5');
  assert.equal(await page.inputValue('#f-bought'), '', 'a jar from the cupboard starts as bought today');
  await page.fill('#f-bought', await page.evaluate(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }));
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('.tape >> text=Garam masala');
  assert.match(await page.locator('.jar').textContent(), /Bought today/, 'a jar bought today');
  assert.doesNotMatch(await page.locator('.jar').textContent(), /today old/);
  await page.evaluate(() => { window.__larder.ledger.put('weighs', { id: 'w9', item: 'garam', gross: 230.5, at: Date.now() + 1000 }); window.__larder.render(); });
  await page.click('text=It was full: use 230.5 g');
  await page.waitForSelector('.jar .big >> text=100%');
  assert.equal(await page.evaluate(() => window.__larder.ledger.doc('items', 'garam').netG), 42.5, '1.5 oz');
  // the net weight as the label gives it, ounces first: a number, and oz beside it (a phone's number keypad has no letters)
  await page.goto(base + '?demo');
  await page.click('text=New spice jar');
  await page.fill('#f-name', 'Garlic powder');
  assert.equal(await page.inputValue('#f-netUnit'), 'oz');
  // a net weight that doesn't read keeps the sheet open with what was typed
  await page.fill('#f-net', '2 ounces');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('dialog[open] .sheet-msg >> text=Net weight: a number, like 3.12.');
  assert.equal(await page.inputValue('#f-name'), 'Garlic powder', 'the refused Save lost what was typed');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'f-net');
  await page.fill('#f-net', '3.12');
  assert.equal(await page.locator('.net-hint').textContent(), '= 88.5 g');
  assert.equal(await page.locator('label[for=f-tare]').textContent(), 'Empty jar weight in grams (if you know it)');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('.tape >> text=Garlic powder');
  const garlic = () => page.evaluate(() => { const d = window.__larder.ledger.doc('items', 'garlic-powder'); return [d.netG, d.netUnit]; });
  assert.deepEqual(await garlic(), [88.5, 'oz'], '3.12 oz saved as 3.1 g');
  assert.match(await page.locator('.facts').innerText(), /Net weight\s+3\.12 oz \(88\.5 g\)/);
  await page.click('#app >> text=Edit');
  assert.deepEqual([await page.inputValue('#f-net'), await page.inputValue('#f-netUnit')], ['3.12', 'oz']);
  // typed as grams by mistake: a jar that small is asked about
  await page.selectOption('#f-netUnit', 'g');
  await page.fill('#f-note', 'The big jar from the warehouse store');
  await page.click('dialog >> button[type=submit]');
  // the question opens over the Edit sheet; Cancel there goes back to it with everything typed, and nothing saved
  const question = page.locator('dialog[open]').last();
  await page.waitForSelector('dialog[open] >> text=Ounces or grams?');
  assert.equal(await question.locator('h2').textContent(), 'Ounces or grams?', 'the title reads "3.12 G" in capitals');
  assert.equal(await question.locator('form > p').textContent(), 'You typed 3.12 g. Most jars this size are ounces: 3.12 oz is 88.5 g.');
  assert.equal(await question.locator('.sheet-bar .btn.ghost').first().textContent(), 'Keep 3.1 g');
  await question.locator('text=Cancel').click();
  await page.waitForSelector('dialog[open] .sheet-msg >> text=Not saved. Check the net weight and its unit.');
  assert.equal(await page.locator('dialog[open]').count(), 1, 'Cancel on the question closed the Edit sheet too');
  assert.deepEqual([await page.inputValue('#f-net'), await page.inputValue('#f-netUnit'), await page.inputValue('#f-note')], ['3.12', 'g', 'The big jar from the warehouse store'],
    'Cancel on the question lost what was typed');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'f-net');
  assert.equal(await page.evaluate(() => window.__larder.ledger.doc('items', 'garlic-powder').note || ''), '', 'Cancel on the question saved');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('dialog[open] >> text=Ounces or grams?');
  await question.locator('text=Use 88.5 g').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.deepEqual(await garlic(), [88.5, 'oz']);
  // and the other way: the label's grams (in brackets on a US label) typed with oz beside them, a jar that big
  await page.goto(base + '?demo');
  await page.click('text=New spice jar');
  await page.fill('#f-name', 'Chili powder');
  await page.fill('#f-net', '88');
  await page.fill('#f-place', 'Spice drawer, back row');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('dialog[open] >> text=Ounces or grams?');
  assert.equal(await question.locator('form > p').textContent(), 'You typed 88 oz, which is 2494.8 g, more than most jars. Labels give grams in brackets: 88 g is 3.1 oz.');
  assert.equal(await question.locator('.sheet-bar .btn.ghost').first().textContent(), 'Keep 88 oz');
  await question.locator('text=Cancel').click();
  await page.waitForSelector('dialog[open] .sheet-msg >> text=Not saved. Check the net weight and its unit.');
  assert.deepEqual([await page.inputValue('#f-name'), await page.inputValue('#f-net'), await page.inputValue('#f-place')], ['Chili powder', '88', 'Spice drawer, back row'],
    'Cancel on the question lost what was typed');
  assert.equal(await page.evaluate(() => window.__larder.ledger.doc('items', 'chili-powder')), null, 'Cancel on the question saved');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('dialog[open] >> text=Ounces or grams?');
  await question.locator('text=Use 88 g').click();
  await page.waitForSelector('.tape >> text=Chili powder');
  assert.deepEqual(await page.evaluate(() => { const d = window.__larder.ledger.doc('items', 'chili-powder'); return [d.netG, d.netUnit]; }), [88, 'g'],
    '88 typed with oz beside it was saved as 2494.8 g without asking');
  // the empty jar's weight takes a comma for the decimal point, as the net weight does, and one that isn't a number is said
  const tareNow = () => page.evaluate(() => window.__larder.ledger.doc('items', 'chili-powder').tareG);
  await page.click('#app >> text=Edit');
  await page.fill('#f-tare', '45,5');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('.facts >> text=45.5 g');
  assert.equal(await tareNow(), 45.5, 'an empty jar weight typed with a comma was dropped');
  await page.click('#app >> text=Edit');
  await page.fill('#f-tare', 'about 45');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('dialog[open] .sheet-msg >> text=Empty jar weight: a number, like 196.');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'f-tare');
  assert.equal(await tareNow(), 45.5);
  await page.click('dialog[open] >> text=Cancel');
  // a jar whose net weight is wrong: Pinch's weighing says so instead of 100%
  await page.goto(base + '?demo#oregano');
  await page.evaluate(() => { const { ledger, render } = window.__larder; ledger.put('items', { ...ledger.doc('items', 'oregano'), netG: 3.1 });
    ledger.put('weighs', { id: 'w6', item: 'oregano', gross: 282.4, at: Date.now() - 60000 }); render(); });
  await page.waitForSelector('.jar .notice.warn');
  assert.equal(await page.locator('.jar .notice.warn').textContent(), 'Pinch sees 86 g in a jar labelled 3.1 g: check the net weight and the empty jar\'s weight in Edit.');
  assert.equal(await page.locator('.jar .big').count(), 0, 'it read 100%');
  await page.evaluate(() => { const { ledger, render } = window.__larder; ledger.put('items', { ...ledger.doc('items', 'oregano'), netG: 28.3, netUnit: 'oz', tareG: 120 }); render(); });
  await page.waitForSelector('.jar .notice.warn >> text=labelled 1 oz (28.3 g)');
  assert.equal(await page.locator('.jar .notice.warn').textContent(), 'Pinch sees 162 g in a jar labelled 1 oz (28.3 g): check the net weight and the empty jar\'s weight in Edit.',
    'the line gives the label\'s grams for a jar entered in ounces');
  await keyboardChecks({ ctx, base, assert });
  await ledgerChecks({ page, ctx, base, assert, problems });
  await secondDevice({ ctx, base, assert });
  await searchFreshJar({ ctx, base, assert });
  await stickerPage({ ctx, base, assert });
  // Back from an item 40 rows down lands where the list was
  const { backKeepsPlace } = await import('./kit-checks.mjs');
  // every link, button and card header on the sample's screens is a 44 px target, the On the list rows too
  await (await import('./kit-checks.mjs')).targetsAudit({ browser: ctx.browser(), base, assert, hashes: ['', '#coffee', '#smoked-paprika', '#garam', '#oregano', '#nothing'] });
  await backKeepsPlace({ browser: ctx.browser(), base, assert, app: 'larder', colls: { weighs: [], queue: [],
    items: Array.from({ length: 50 }, (_, i) => ({ id: `thing-${i + 1}`, kind: 'stock', name: `Thing ${String(i + 1).padStart(2, '0')}`, place: 'Pantry', state: 'ok', stateAt: 1e12 })) } });
  await restockLeave({ ctx, base, assert });
  await lateAnswers({ ctx, base, assert });
  await moveChecks({ ctx, base, assert });
  await boughtChecks({ ctx, base, assert });
  await deleteLook({ ctx, base, assert });
  await worthChecks({ ctx, base, assert });
  await (await import('./kit-checks.mjs')).draftChecks({ browser: ctx.browser(), base, assert, path: '#cumin', open: ['#app >> text=Edit'], field: 'f-note' });
  await onListChecks({ ctx, base, assert });
  await newJarChecks({ ctx, base, assert });
  await bestByChecks({ page, base, assert });
  await deleteChecks({ ctx, base, assert });
  await undoChecks({ ctx, base, assert });
  // a screen reader's place: the item's name is a heading and takes the focus; Running low pressed, the focus goes to it
  await (await import('./kit-checks.mjs')).focusChecks({ browser: ctx.browser(), base, assert, row: 'a.row[href="#coffee"]', name: 'Coffee beans',
    press: async p => { await p.locator('button', { hasText: 'Running low' }).focus(); await p.keyboard.press('Enter'); }, kept: 'h2.tape' });
  // a field is named by its label alone, and its hint is its description; the net weight's unit beside it is named Unit
  await (await import('./kit-checks.mjs')).sheetNames({ browser: ctx.browser(), base, assert, path: '#coffee', open: ['#app >> text=Edit'],
    fields: [['On the shopping list as', 'Brand and size help: "Coffee beans, 2 lb bag".'], ['Name', '']] });
  await (await import('./kit-checks.mjs')).sheetNames({ browser: ctx.browser(), base, assert, path: '#cumin', open: ['#app >> text=Edit'], fields: [['Net weight on the label', ''], ['Unit', '']] });
  // the phone's text at 150% and 200%: names read whole, nothing runs off the screen
  await (await import('./kit-checks.mjs')).zoomChecks({ browser: ctx.browser(), base, assert, hashes: ['', '#coffee', '#cumin', '#hvac-filters'], sheet: { hash: '#cumin', open: ['#app >> text=Edit'] } });
  // names a screen reader reads: no arrow drawn for the eye, every picture named
  await (await import('./kit-checks.mjs')).nameChecks({ browser: ctx.browser(), base, assert, hashes: ['', '#coffee', '#cumin'], want: [['link', 'Everything']] });
  // what a screen reader is handed: a press's toast, not the screen; a search said once typing stops (it was five times for 'cumin')
  await (await import('./kit-checks.mjs')).liveChecks({ browser: ctx.browser(), base, assert, path: '#coffee', press: async p => p.click('text=Running low') });
  await (await import('./kit-checks.mjs')).liveChecks({ browser: ctx.browser(), base, assert, search: '.search', words: 'saffron' });
}

// Undo, in the toast for a few seconds after Running low and Delete: the item goes back as it was on the sheet, and its
// new list entry is taken back while the ledger's script hasn't got it; once it has, the item still comes back and the toast
// says to tick it off there. A deleted item comes back with the entries it took off the list, and the page goes back to it.
async function undoChecks({ ctx, base, assert }) {
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const was = Date.now() - 86400000;
  const google = new DemoLedger({ 'larder.items': [{ id: 'rice', kind: 'stock', name: 'Rice', buy: 'Rice, 5 lb bag', state: 'ok', stateAt: was }] });
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    await phone.route('https://script.google.com/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(google.handle(JSON.parse(route.request().postData() || '{}'))) }));
    await phone.addInitScript(() => { try { localStorage.getItem('larder.ledger') || localStorage.setItem('larder.ledger',
      JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) })); } catch {} });
    const p = await phone.newPage();
    const synced = () => p.waitForFunction(() => window.__larder.ledger.pending === 0 && /^(Up to date|Saved)$/.test(document.querySelector('#sync').textContent));
    const undo = async said => { await p.click('#toast.show .toast-act'); await p.waitForSelector(`#toast.show >> text=${said}`); };
    const entries = () => Object.values(google.store['larder.queue'] || {});
    await p.goto(base + '#rice');
    await p.waitForSelector('text=Running low');
    await p.click('text=Running low');
    await p.waitForSelector('#toast.show >> text=On the list. It reaches Groceries within five minutes.');
    await synced();
    assert.deepEqual([google.store['larder.items'].rice.state, entries().length], ['low', 1]);
    await undo('Undone.');
    await p.waitForSelector('text=Running low');
    await synced();
    assert.deepEqual([google.store['larder.items'].rice.state, google.store['larder.items'].rice.stateAt, entries()[0]._deleted], ['ok', was, true], 'Running low stayed on the sheet');
    // the ledger's script picked the entry up before Undo
    await p.click('text=Opened the last one');
    await synced();
    const q = entries().find(e => !e._deleted);
    google.write('larder.queue', { ...q, synced: true });
    await undo("Undone. If it's on your Groceries list already, tick it off there.");
    await synced();
    assert.deepEqual([google.store['larder.items'].rice.state, google.store['larder.queue'][q.id].synced, google.store['larder.queue'][q.id]._deleted], ['ok', true, undefined]);
    // Delete with an entry waiting: both come back, and the page goes back to the item
    await p.click('text=Running low');
    await synced();
    const waiting = entries().find(e => !e._deleted && !e.synced);
    await p.click('#app >> text=Edit');
    await p.click('dialog >> text=Delete');
    await p.click('dialog[open] button[type=submit]');
    await p.waitForSelector('#toast.show >> text=Rice deleted.');
    await synced();
    assert.deepEqual([google.store['larder.items'].rice._deleted, google.store['larder.queue'][waiting.id]._deleted], [true, true]);
    await undo('Undone.');
    await p.waitForSelector('.tape >> text=Rice');
    assert.equal(await p.evaluate(() => location.hash), '#rice');
    await synced();
    assert.deepEqual([google.store['larder.items'].rice._deleted, google.store['larder.items'].rice.state, google.store['larder.queue'][waiting.id]._deleted],
      [undefined, 'low', undefined], 'the delete wasn\'t taken back on the sheet');
  } finally { await phone.close(); }
}

// An item deleted while its list entry waits for the ledger's script: the entry is taken back in the same save, so the
// ledger's script doesn't add a thing Larder no longer has. One another phone made before the delete reached it is taken
// back when Larder next loads.
async function deleteChecks({ ctx, base, assert }) {
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const listed = Date.now() - 86400000;
  const google = new DemoLedger({ 'larder.items': [{ id: 'rice', kind: 'stock', name: 'Rice', state: 'ok', stateAt: listed }, { id: 'tea', kind: 'stock', name: 'Tea', state: 'ok', stateAt: listed }] });
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  try {
    const batches = [];
    await phone.route('https://script.google.com/**', async route => {
      const body = JSON.parse(route.request().postData() || '{}');
      if (body.op === 'batch') batches.push(body.ops.map(o => `${o.op} ${o.coll} ${o.id}`));
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(google.handle(body)) });
    });
    await phone.addInitScript(() => { try { localStorage.getItem('larder.ledger') || localStorage.setItem('larder.ledger',
      JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) })); } catch {} });
    const p = await phone.newPage();
    const synced = () => p.waitForFunction(() => window.__larder.ledger.pending === 0 && /^(Up to date|Saved)$/.test(document.querySelector('#sync').textContent));
    await p.goto(base + '#rice');
    await p.click('text=Opened the last one');
    await p.waitForSelector('.notice.warn >> text=Out.');
    await synced();
    const entry = Object.values(google.store['larder.queue']).find(q => q.item === 'rice');
    assert.equal(entry.synced, false);
    batches.length = 0;
    await p.click('#app >> text=Edit');
    await p.click('dialog >> text=Delete');
    await p.waitForSelector('dialog[open] >> text=It comes off the shopping list too: it hasn\'t reached Groceries yet.');
    await p.click('dialog[open] button[type=submit]');
    await p.waitForSelector('.search');
    await synced();
    assert.equal(google.store['larder.items'].rice._deleted, true);
    assert.equal(google.store['larder.queue'][entry.id]._deleted, true, 'deleted, and the script would still add it');
    assert.deepEqual(batches.map(b => b.sort()), [[`del items rice`, `del queue ${entry.id}`].sort()], 'not in the same save');
    // another phone listed tea just before this one's delete reached the sheet: taken back at the next load
    google.handle({ op: 'put', app: 'larder', coll: 'queue', id: 'qt9', doc: { item: 'tea', text: 'Tea', why: 'low', at: Date.now(), synced: false } });
    await p.evaluate(() => { window.__larder.ledger.del('items', 'tea'); });
    await synced();
    await p.reload();
    await p.waitForFunction(() => window.__larder.ledger.gone('queue', 'qt9') && window.__larder.ledger.pending === 0, null, { timeout: 10000 }).catch(() => {});
    assert.equal(google.store['larder.queue'].qt9._deleted, true, 'a deleted item\'s entry from another phone still goes to the script');
  } finally { await phone.close(); }
}

// A jar from the back of the cupboard: only the Best by on its label. It's judged by that, Pinch's weighings count from
// the day it was set up, it's in Worth replacing by its printed month, and a new jar doesn't keep the old one's date.
async function bestByChecks({ page, base, assert }) {
  await page.goto('about:blank');
  await page.goto(base + '?demo#nutmeg');
  await page.click('text=Make it a spice jar');
  await page.fill('#f-name', 'Nutmeg');
  await page.fill('#f-bestBy', '2024-04');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('.tape >> text=Nutmeg');
  const jar = () => page.locator('.jar').innerText();
  assert.match(await jar(), /Not weighed yet\. Set it on Pinch\./);
  assert.match(await jar(), /Best by Apr 2024/);
  assert.doesNotMatch(await jar(), /Bought/);
  const doc = () => page.evaluate(() => window.__larder.ledger.doc('items', 'nutmeg'));
  assert.deepEqual([(await doc()).bought, (await doc()).bestBy], [null, '2024-04']);
  await page.evaluate(() => { window.__larder.ledger.put('weighs', { id: 'w-nut', item: 'nutmeg', gross: 230, at: Date.now() }); window.__larder.render(); });
  await page.waitForSelector('text=Pinch weighed it at 230 g');
  await page.goto(base + '?demo#');
  await page.waitForSelector('text=Nutmeg (best by Apr 2024)');
  await page.goto(base + '?demo#nutmeg');
  await page.click('text=Bought a new jar');
  await page.click('dialog >> text=Refilled the same jar');
  await page.waitForSelector('.jar >> text=Bought today');
  assert.doesNotMatch(await jar(), /Best by/);
}

// Bought a new jar asks which: the same jar refilled keeps its sticker; a new one from the store doesn't have one (the
// old jar's went out with the old jar), so the page goes to the sticker panel, which says to stick and write a new one,
// and Write sticker is the button to press until it's written. The question never says to set the jar on Pinch.
async function newJarChecks({ ctx, base, assert }) {
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    const page = await phone.newPage();
    await page.addInitScript(fakeNfc);
    await page.goto(base + '?demo#cinnamon-sticks');
    await page.waitForSelector('.tape >> text=Cinnamon sticks');
    await page.evaluate(() => { const { ledger, render } = window.__larder; ledger.put('items', { ...ledger.doc('items', 'cinnamon-sticks'), tagged: '2026-11-01' }); render(); });
    const doc = () => page.evaluate(() => window.__larder.ledger.doc('items', 'cinnamon-sticks'));
    const line = 'Stick a new sticker under the new jar and write it here. The old jar\'s sticker can go out with the jar.';
    // refilled: as before, the sticker stays
    await page.click('text=Bought a new jar');
    const q = page.getByRole('dialog', { name: 'A new jar?' });
    await q.waitFor({ timeout: 3000 });
    assert.deepEqual(await q.locator('.sheet-bar button').allTextContents(), ['Refilled the same jar', 'Cancel', 'A new jar from the store']);
    assert.doesNotMatch(await q.locator('form > p').textContent(), /Pinch/, 'the question says to set a jar on Pinch that has no sticker yet');
    await q.locator('text=Refilled the same jar').click();
    await page.waitForSelector('.jar >> text=Bought today');
    assert.deepEqual([(await doc()).tagged, (await doc()).newSticker], ['2026-11-01', undefined]);
    assert.equal(await page.locator('.nfc .state').textContent(), 'Written Nov 1, 2026.');
    assert.match(await page.locator('.jar').innerText(), /Not weighed since it was bought\. Set it on Pinch\./);
    // from the store: no sticker under it yet
    await page.evaluate(() => scrollTo(0, 0));
    await page.click('text=Bought a new jar');
    await q.waitFor();
    await q.locator('button[type=submit]').click();
    const said = page.locator('.nfc .msg', { hasText: line });
    await said.waitFor({ timeout: 3000 });
    await page.waitForTimeout(300);
    const box = await said.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 844, `the sticker panel's line is ${Math.round(box.y)} px down, out of view`);
    assert.equal(await page.locator('.nfc .state').count(), 0, 'the old jar\'s sticker still counts as written');
    assert.equal(await page.locator('.nfc button', { hasText: 'Write sticker' }).getAttribute('class'), 'btn');
    assert.match(await page.locator('.jar').innerText(), /Not weighed since it was bought\. Write its sticker below, then set it on Pinch\./);
    assert.deepEqual([(await doc()).tagged, (await doc()).newSticker], [undefined, true]);
    // written: the panel is as for any jar again
    await page.click('text=Write sticker');
    await page.waitForFunction(() => window.__nfc.writes.at(-1) === 'https://tag.junkdrawer.works/p/cinnamon-sticks');
    await page.waitForFunction(() => /^Written /.test(document.querySelector('.nfc .state')?.textContent || ''));
    assert.equal(await page.locator('.nfc .msg', { hasText: line }).count(), 0, 'the line stayed after the sticker was written');
    assert.equal((await doc()).newSticker, undefined);
    assert.match(await page.locator('.jar').innerText(), /Not weighed since it was bought\. Set it on Pinch\./);
  } finally { await phone.close(); }
}

// What's on the shopping list is at the top of the home page, above the search, however many items there are: each
// entry a row a thumb can hit, saying whether the ledger's script has it yet, opening the item; a long list text with no
// spaces wraps inside the row.
async function onListChecks({ ctx, base, assert }) {
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    const page = await phone.newPage();
    await page.goto(base + '?demo');
    await page.waitForSelector('.list .row');
    await page.evaluate(() => { const { ledger, render } = window.__larder, now = Date.now();
      for (let i = 1; i <= 40; i++) ledger.put('items', { id: `thing-${i}`, kind: 'stock', name: `Thing ${String(i).padStart(2, '0')}`, place: 'Pantry', state: 'ok', stateAt: now });
      ledger.put('items', { id: 'zest', kind: 'stock', name: 'Zest', buy: 'Lemon-zest-organic-two-ounce-jar-from-the-market-stall', state: 'out', stateAt: now - 60000 });
      ledger.put('queue', { id: 'qz', item: 'zest', text: 'Lemon-zest-organic-two-ounce-jar-from-the-market-stall', why: 'out', at: now - 60000, synced: false });
      render(); scrollTo(0, 0); });
    const card = page.locator('section.on-list');
    await card.waitFor({ timeout: 3000 });
    assert.equal(await card.locator('h2').textContent(), 'On the list');
    const rows = card.locator('a.row');
    assert.deepEqual(await rows.evaluateAll(rs => rs.map(r => [r.getAttribute('href'), r.querySelector('.t').textContent, r.querySelector('.s').textContent.replace(/since .*/, 'since …')])),
      [['#hvac-filters', 'Furnace filters 16x25x1 (2)', 'On your Groceries list'], ['#zest', 'Lemon-zest-organic-two-ounce-jar-from-the-market-stall', 'Waiting to go on Groceries since …']]);
    for (const box of await rows.evaluateAll(rs => rs.map(r => { const b = r.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: b.height, right: b.right, sw: r.scrollWidth, cw: r.clientWidth }; }))) {
      assert.ok(box.bottom <= 844, `a list entry is ${Math.round(box.top)} px down, below the screen`);
      assert.ok(box.h >= 44, `a list entry is ${box.h} px tall`);
      assert.ok(box.right <= 390 && box.sw <= box.cw, 'a long list text is cut off at the edge');
    }
    const [cardBox, search] = [await card.boundingBox(), await page.locator('.search').boundingBox()];
    assert.ok(cardBox.y + cardBox.height <= search.y, 'the list isn\'t above the search');
    await rows.last().click();
    await page.waitForSelector('.tape >> text=Zest');
    assert.equal(await page.evaluate(() => location.hash), '#zest');
    // nothing on the list: no card
    await page.evaluate(() => { const { ledger } = window.__larder; for (const it of ledger.docs('items')) if (it.state !== 'ok') ledger.put('items', { ...it, state: 'ok' }); location.hash = '#'; });
    await page.waitForSelector('.search');
    assert.equal(await page.locator('section.on-list').count(), 0);
  } finally { await phone.close(); }
}

// the ledger's script stopped six days ago: each line waiting for it says since when, a notice above the card says it hasn't
// picked up the list since then, and a waiting item's page says it's waiting, not on the list. Once the ledger's script
// picks them up, the notice goes and the lines say nothing more.
async function moveChecks({ ctx, base, assert }) {
  const { moveStatus, sinceText } = await import(new URL('../js/stock.js', import.meta.url));
  const D = 86400000, now = Date.now();
  const items = [{ id: 'aa', kind: 'stock', name: 'AA batteries', state: 'out', stateAt: now - 6 * D },
    { id: 'coffee', kind: 'stock', name: 'Coffee beans', buy: 'Coffee beans, 2 lb bag', state: 'low', stateAt: now - 4 * D },
    { id: 'filters', kind: 'stock', name: 'Furnace filters', state: 'low', stateAt: now - 7 * D }].map(d => ({ ...d, _updated: d.stateAt }));
  let queue = [{ id: 'q1', item: 'filters', text: 'Furnace filters', why: 'low', at: now - 7 * D, synced: true, _updated: now - 6 * D },
    { id: 'q2', item: 'aa', text: 'AA batteries', why: 'out', at: now - 6 * D, synced: false, _updated: now - 6 * D + 2000 },
    { id: 'q3', item: 'coffee', text: 'Coffee beans, 2 lb bag', why: 'low', at: now - 4 * D, synced: false, _updated: now - 4 * D + 2000 }];
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    await phone.route('https://script.google.com/**', async route => {
      const b = JSON.parse(route.request().postData() || '{}');
      const docs = { items, queue, weighs: [] }[b.coll] || [];
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(b.op === 'list' ? { ok: true, time: Date.now(), docs } : { ok: true, results: [] }) });
    });
    await phone.addInitScript(() => { try { localStorage.getItem('larder.ledger') || localStorage.setItem('larder.ledger',
      JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) })); } catch {} });
    const p = await phone.newPage();
    await p.goto(base + '#');
    await p.waitForSelector('.move-late');
    const want = moveStatus(queue, Date.now());
    assert.equal(await p.locator('.move-late').innerText(), want.line);
    assert.match(want.line, /^Nothing has reached your Groceries list since [A-Z][a-z]{2} \d{1,2}(, \d{4})? \(6 days\)\. In the ledger sheet, open Extensions, Apps Script and run startGroceries\.$/);
    assert.deepEqual(await p.locator('section.on-list a.row').evaluateAll(rs => rs.map(r => [r.querySelector('.t').textContent, r.querySelector('.s').textContent])), [
      ['AA batteries', `Waiting to go on Groceries since ${sinceText(now - 6 * D)}`], ['Coffee beans, 2 lb bag', `Waiting to go on Groceries since ${sinceText(now - 4 * D)}`], ['Furnace filters', 'On your Groceries list']]);
    const [notice, card] = [await p.locator('.move-late').boundingBox(), await p.locator('section.on-list').boundingBox()];
    assert.ok(notice.y + notice.height <= card.y, 'the notice isn\'t above the On the list card');
    // a waiting item's page: waiting for the ledger's script since when; one it has picked up: on the list since when
    await p.goto(base + '#coffee');
    await p.waitForSelector('.notice.warn');
    assert.equal(await p.locator('.notice.warn').innerText(), `Running low. Waiting to go on Groceries since ${sinceText(now - 4 * D)}.`);
    await p.goto(base + '#filters');
    await p.waitForSelector('.notice.warn >> text=On the shopping list since');
    // the ledger's script is back and picks both up: the notice goes, and the lines say no more
    queue = queue.map(q => ({ ...q, synced: true, _updated: Date.now() }));
    await p.goto(base + '#');
    await p.reload();
    await p.waitForFunction(() => document.querySelector('section.on-list') && !/waiting/i.test(document.querySelector('section.on-list').textContent));
    assert.deepEqual(await p.locator('section.on-list .s').allTextContents(), Array(3).fill('On your Groceries list'));
    assert.equal(await p.locator('.move-late').count(), 0, 'the notice stayed once the script picked the list up');
    await p.goto(base + '#coffee');
    await p.waitForSelector('.notice.warn >> text=On the shopping list since');
  } finally { await phone.close(); }
}

// At the shop: the home page's card names every fading or old jar, oldest first, each opening its page; Replace it on a
// fading jar's page puts it on the list though it isn't low, says so on its page and its chip, and it leaves the card.
async function worthChecks({ ctx, base, assert }) {
  const { ageText } = await import(new URL('../js/kit/ui.js', import.meta.url));
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    const p = await phone.newPage();
    await p.goto(base + '?demo');
    await p.waitForSelector('.list .row');
    assert.equal(await p.locator('section.worth').innerText(), `Worth replacing: Cumin, ground (${ageText('2023-06-01')}), Oregano (${ageText('2025-09-14')})`);
    const card = await p.locator('section.worth').boundingBox(), search = await p.locator('.search').boundingBox();
    assert.ok(card.y + card.height <= search.y, 'the card isn\'t above the search');
    await p.click('section.worth >> text=Oregano');
    await p.waitForSelector('.tape >> text=Oregano');
    await p.click('text=Replace it: put it on the list');
    await p.waitForSelector('.notice.warn >> text=To replace.');
    await p.waitForSelector('.toast.show >> text=On the list. It reaches Groceries within five minutes.');
    const q = await p.evaluate(() => window.__larder.ledger.docs('queue').filter(x => x.item === 'oregano'));
    assert.deepEqual(q.map(x => [x.why, x.text, x.synced]), [['old', 'Oregano', false]]);
    assert.equal(await p.locator('text=Replace it: put it on the list').count(), 0, 'still offered once it was on the list');
    await p.click('text=‹ Everything');
    await p.waitForSelector('section.on-list');
    assert.deepEqual(await p.locator('section.on-list a.row').evaluateAll(rs => rs.map(r => [r.querySelector('.t').textContent, r.querySelector('.chip').textContent])),
      [['Furnace filters 16x25x1 (2)', 'low'], ['Oregano', 'replace']]);
    assert.equal(await p.locator('section.worth').innerText(), `Worth replacing: Cumin, ground (${ageText('2023-06-01')})`);
    // a fresh jar isn't offered it
    await p.goto(base + '?demo#smoked-paprika');
    await p.waitForSelector('.tape >> text=Smoked paprika');
    assert.equal(await p.locator('text=Replace it: put it on the list').count(), 0, 'a fresh jar offered Replace it');
  } finally { await phone.close(); }
}

// Delete's confirm, light and dark: its button is white (the card colour) with a red border and red words, as Delete
// inside Edit, not a solid red beside Save's paprika; its words read at 4.5:1 or more.
async function deleteLook({ ctx, base, assert }) {
  const { contrast } = await import('./kit-checks.mjs');
  for (const dark of [false, true]) {
    const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' });
    try {
      const p = await phone.newPage();
      await p.goto(base + '?demo#coffee');
      await p.click('#app >> text=Edit');
      const style = sel => p.locator(sel).evaluate(b => { const s = getComputedStyle(b); return { bg: s.backgroundColor, color: s.color, border: s.borderTopColor }; });
      const save = await style('dialog[open] button[type=submit]'), inEdit = await style('dialog[open] .btn.danger');
      await p.click('dialog[open] >> text=Delete');
      await p.getByRole('dialog', { name: 'Delete Coffee beans?' }).waitFor();
      const del = await style('dialog[open] button[type=submit]');
      const panel = await p.evaluate(() => { const i = document.createElement('i'); i.style.color = getComputedStyle(document.documentElement).getPropertyValue('--panel'); document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; });
      const scheme = dark ? 'dark' : 'light';
      assert.equal(del.bg, panel, `${scheme}: the confirm's Delete isn't white (the card colour): ${del.bg}`);
      assert.deepEqual([del.color, del.border], [inEdit.color, inEdit.color], `${scheme}: the confirm's Delete isn't red words and a red border, as Delete inside Edit`);
      assert.notEqual(del.bg, save.bg, `${scheme}: the confirm's Delete is filled like Save`);
      assert.ok(contrast(del.color, del.bg) >= 4.5, `${scheme}: the confirm's Delete is ${contrast(del.color, del.bg).toFixed(2)}:1`);
    } finally { await phone.close(); }
  }
}

// Ticked off on Groceries at the shop: its next pull marks the entries bought, and Larder, opened, marks
// those items restocked (a jar as a new one from the store, waiting for its sticker) and says so once. An older trip's
// entry, bought, doesn't restock what's on the list now; opened again, nothing more is written or said.
async function boughtChecks({ ctx, base, assert }) {
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const D = 86400000, listed = Date.now() - 2 * D, ticked = Date.now() - 3600000;
  const google = new DemoLedger({ 'larder.items': [
    { id: 'coffee', kind: 'stock', name: 'Coffee beans', state: 'low', stateAt: listed },
    { id: 'cumin', kind: 'jar', type: 'ground', name: 'Cumin, ground', netG: 42.5, fullG: 238.5, bought: '2023-06-01', tagged: '2023-06-02', state: 'out', stateAt: listed },
    { id: 'rice', kind: 'stock', name: 'Rice', state: 'out', stateAt: listed + 60000 },
    { id: 'tea', kind: 'stock', name: 'Tea', state: 'low', stateAt: listed }],
  'larder.queue': [
    { id: 'qc', item: 'coffee', text: 'Coffee beans', why: 'low', at: listed, synced: true, bought: ticked },
    { id: 'qj', item: 'cumin', text: 'Cumin, ground', why: 'out', at: listed, synced: true, bought: ticked },
    { id: 'qr', item: 'rice', text: 'Rice', why: 'out', at: listed - 30 * D, synced: true, bought: ticked },   // last month's trip
    { id: 'qt', item: 'tea', text: 'Tea', why: 'low', at: listed, synced: true, bought: false }] });
  let puts = 0;
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    await phone.route('https://script.google.com/**', route => {
      const b = JSON.parse(route.request().postData() || '{}');
      if (b.op === 'batch') puts += b.ops.filter(o => o.coll === 'items').length;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(google.handle(b)) });
    });
    await phone.addInitScript(() => { try { localStorage.getItem('larder.ledger') || localStorage.setItem('larder.ledger',
      JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) })); } catch {} });
    const p = await phone.newPage();
    await p.goto(base);
    await p.waitForSelector('.toast.show >> text=Ticked off the shopping list, so restocked: Coffee beans and Cumin, ground.', { timeout: 10000 });
    await p.waitForFunction(() => /^(Up to date|Saved)$/.test(document.querySelector('#sync').textContent));
    const it = google.store['larder.items'];
    assert.deepEqual([it.coffee.state, it.coffee.stateAt], ['ok', ticked]);
    assert.deepEqual([it.cumin.state, it.cumin.jarAt, it.cumin.newSticker, it.cumin.tagged, it.cumin.tareG], ['ok', ticked, true, undefined, 196], 'the jar, restocked');
    assert.deepEqual([it.rice.state, it.tea.state], ['out', 'low'], 'an older trip\'s entry, or one not ticked off, restocked it');
    assert.deepEqual(await p.locator('section.on-list .t').allTextContents(), ['Rice', 'Tea']);
    assert.equal(puts, 2);
    await p.goto(base + '#cumin');
    await p.waitForSelector('.jar >> text=Write its sticker below, then set it on Pinch.');
    await p.reload();
    await p.waitForFunction(() => /^(Up to date|Saved)$/.test(document.querySelector('#sync').textContent));
    await p.waitForTimeout(500);
    assert.equal(puts, 2, 'opened again, it restocked them again');
    assert.equal(await p.locator('.toast.show').count(), 0, 'opened again, it said so again');
  } finally { await phone.close(); }
}

// Putting the shopping away with Google taking 3 s to answer: the sheet's answer for a restock shows on that item's
// page; answers that come once the page is left are a toast naming each item, those landing together in one toast.
async function lateAnswers({ ctx, base, assert }) {
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const listed = Date.now() - 86400000;
  const low = (id, name) => ({ id, kind: 'stock', name, state: 'low', stateAt: listed });
  const added = (id, item, text) => ({ id, item, text, why: 'low', at: listed, synced: true });   // the ledger's script has it
  const google = new DemoLedger({ 'larder.items': [low('coffee', 'Coffee beans'), low('oil', 'Olive oil'), low('flour', 'Flour'), { ...low('rice', 'Rice'), state: 'out' }],
    'larder.queue': [added('qc', 'coffee', 'Coffee beans'), added('qo', 'oil', 'Olive oil'), added('qf', 'flour', 'Flour'), { ...added('qr', 'rice', 'Rice'), synced: false }] });
  let wait = 0;
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  try {
    await phone.route('https://script.google.com/**', async route => {
      const body = JSON.parse(route.request().postData() || '{}');
      const answer = google.handle(body);
      if (wait && body.op === 'list') await new Promise(r => setTimeout(r, wait));
      try { await route.fulfill({ contentType: 'application/json', body: JSON.stringify(answer) }); } catch {}
    });
    await phone.addInitScript(() => { try { localStorage.getItem('larder.ledger') || localStorage.setItem('larder.ledger',
      JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) })); } catch {} });
    const p = await phone.newPage();
    await p.goto(base + '#coffee');
    await p.waitForFunction(() => window.__larder.ledger.synced('queue') && /^(Up to date|Connected)$/.test(document.querySelector('#sync').textContent));
    wait = 3000;
    // on its own page: the notice says it's asking, then the answer, in place
    await p.click('text=Restocked');
    await p.waitForSelector('.notice.ok >> text=Restocked. Checking the shopping list…');
    await p.waitForSelector(".notice.ok >> text=Restocked. It comes off your Groceries list within five minutes.", { timeout: 10000 });
    assert.deepEqual([google.store['larder.queue'].qc.bought > listed, google.store['larder.queue'].qc.at], [true, listed], 'the script isn\'t told to tick it off Groceries');
    // two more within a second or two, then on to rice: their answers land there, named, in one toast, rice not among them
    await p.evaluate(() => { location.hash = '#oil'; });
    await p.click('text=Restocked');
    await p.evaluate(() => { location.hash = '#flour'; });
    await p.click('text=Restocked');
    await p.evaluate(() => { location.hash = '#rice'; });
    await p.waitForSelector(".toast.show >> text=These come off your Groceries list within five minutes: Olive oil and Flour.", { timeout: 10000 });
    assert.doesNotMatch(await p.locator('#toast').textContent(), /Rice/, "another item's answer shown on rice's page");
    assert.equal(await p.locator('.notice.ok').count(), 0);
    // rice's own: taken back before the ledger's script had it, said on its page
    await p.click('text=Restocked');
    await p.waitForSelector('.notice.ok >> text=Restocked. Taken off the list before it reached Groceries.', { timeout: 10000 });
    await p.close();
  } finally { await phone.close(); }
}

// Restocked, then the tab closed a second later (swiped away) while Google takes 3 s to answer: the take-back went with
// the restock, so the ledger's script's next pull doesn't add it. And an entry an older phone left waiting from before a
// restock is taken back when Larder next opens.
async function restockLeave({ ctx, base, assert }) {
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const listed = Date.now() - 86400000;
  const google = new DemoLedger({ 'larder.items': [{ id: 'rice', kind: 'stock', name: 'Rice', state: 'out', stateAt: listed }],
    'larder.queue': [{ id: 'q3', item: 'rice', text: 'Rice', why: 'out', at: listed, synced: false }] });
  let wait = 0;
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  try {
    await phone.route('https://script.google.com/**', async route => {
      const body = JSON.parse(route.request().postData() || '{}');
      const answer = google.handle(body);                  // read and written when it arrives, answered later
      if (wait) await new Promise(r => setTimeout(r, wait));
      try { await route.fulfill({ contentType: 'application/json', body: JSON.stringify(answer) }); } catch {}   // the tab is gone
    });
    await phone.addInitScript(() => { try { localStorage.getItem('larder.ledger') || localStorage.setItem('larder.ledger',
      JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) })); } catch {} });
    let p = await phone.newPage();
    await p.goto(base + '#rice');
    await p.waitForSelector('.notice.warn >> text=Out.');
    await p.waitForFunction(() => /^(Up to date|Saved|Connected)$/.test(document.querySelector('#sync').textContent));
    wait = 3000;
    await p.click('text=Restocked');
    await p.waitForTimeout(1000);
    await p.close();
    assert.equal(google.store['larder.queue'].q3._deleted, true, 'restocked, the tab closed, and the script would still add it');
    assert.equal(google.store['larder.items'].rice.state, 'ok');
    // an older phone restocked tea and left its entry waiting: the next Larder to open takes it back
    wait = 0;
    google.handle({ op: 'put', app: 'larder', coll: 'items', id: 'tea', doc: { kind: 'stock', name: 'Tea', state: 'ok', stateAt: Date.now() - 60000 } });
    google.handle({ op: 'put', app: 'larder', coll: 'queue', id: 'qt9', doc: { item: 'tea', text: 'Tea', why: 'low', at: listed, synced: false } });
    p = await phone.newPage();
    await p.goto(base);
    await p.waitForFunction(() => window.__larder.ledger.gone('queue', 'qt9') && window.__larder.ledger.pending === 0, null, { timeout: 10000 }).catch(() => {});
    assert.equal(google.store['larder.queue'].qt9._deleted, true, 'an entry left waiting from before the restock still goes to the script');
    assert.equal(google.store['larder.items'].tea.state, 'ok');
    await p.close();
  } finally { await phone.close(); }
}

// A phone that synced earlier (so Make it shows at once from its copy) taps a sticker another device has just set up as
// a jar, while the ledger takes a second to answer. Make it a spice jar then opens that jar, and when the jar comes
// in while the sheet is open, Save keeps it instead of putting a blank jar over it.
async function stickerPage({ ctx, base, assert }) {
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const jar = { id: 'smoked-paprika', kind: 'jar', name: 'Smoked paprika', type: 'ground', place: 'Spice drawer', netG: 49.6, fullG: 247.6, bought: '2026-10-01', state: 'ok' };
  const google = new DemoLedger({ 'larder.items': [jar] });
  let hold = 1000;
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  const errors = [];
  phone.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  try {
    await phone.route('https://script.google.com/**', async route => {
      const body = JSON.parse(route.request().postData() || '{}');
      if (body.op === 'list') await new Promise(r => setTimeout(r, hold));
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(google.handle(body)) });
    });
    // each new tab starts from a copy that has heard from the ledger but hasn't got the jar
    await phone.addInitScript(() => { try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.clear();
      localStorage.setItem('larder.ledger', JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) }));
      localStorage.setItem('larder.m.items', JSON.stringify({ docs: {}, since: 0, listed: true })); } } catch {} });
    const unchanged = what => { const { _updated, ...now } = google.store['larder.items']['smoked-paprika']; assert.deepEqual(now, jar, what); };
    // the press asks the ledger first, and the jar is in its answer
    let p = await phone.newPage();
    await p.goto(base + '#smoked-paprika');
    await p.waitForSelector('text=Nothing called "smoked-paprika" yet.');
    await p.click('text=Make it a spice jar');
    await p.waitForSelector('dialog[open], .tape >> text=Smoked paprika');
    if (await p.locator('dialog[open]').count()) { await p.fill('#f-name', 'Paprika'); await p.click('dialog >> button[type=submit]'); }
    await p.waitForTimeout(1500);
    unchanged('Make it a spice jar replaced the jar another device made');
    assert.equal(await p.locator('.tape').textContent(), 'Smoked paprika');
    await p.close();
    // the jar comes in while the sheet is open
    hold = 3000;
    p = await phone.newPage();
    await p.goto(base + '#smoked-paprika');
    await p.waitForSelector('text=Nothing called "smoked-paprika" yet.');
    await p.evaluate(() => { window.__larder.ledger.listedAt = Date.now(); });   // asked a moment ago: no catch-up
    await p.click('text=Make it a spice jar');
    await p.waitForSelector('dialog[open]');
    await p.fill('#f-name', 'Paprika');
    await p.waitForFunction(() => !!window.__larder.ledger.doc('items', 'smoked-paprika'), null, { timeout: 8000 });
    await p.click('dialog >> button[type=submit]');
    await p.waitForSelector(".toast.show >> text=There's already Smoked paprika on this sticker.");
    await p.waitForTimeout(1000);
    unchanged('a jar that came in while the sheet was open was saved over');
    assert.deepEqual(errors, [], 'errors on the phone');
  } finally { await phone.close(); }
}

// The laptop, connected while Google takes 3 s to answer its first list (a cold start), with the phone's olive oil on
// the sheet: New shelf item and New spice jar wait for the list, and a new 'Olive oil' then gets an id of its own
// instead of replacing the phone's.
async function secondDevice({ ctx, base, assert }) {
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const oil = { id: 'olive-oil', kind: 'stock', name: 'Olive oil', place: 'Pantry, top shelf', buy: 'Olive oil, 1 L tin', state: 'ok', note: 'The green tin' };
  const google = new DemoLedger({ 'larder.items': [oil] });
  const laptop = await ctx.browser().newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const errors = [];
  laptop.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  try {
    await laptop.route('https://script.google.com/**', async route => {
      const body = JSON.parse(route.request().postData() || '{}');
      if (body.op === 'list') await new Promise(r => setTimeout(r, 3000));
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(google.handle(body)) });
    });
    await laptop.addInitScript(() => { try { localStorage.getItem('larder.ledger') || localStorage.setItem('larder.ledger',
      JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) })); } catch {} });
    const p = await laptop.newPage();
    await p.goto(base);
    await p.waitForSelector('.empty >> text=Loading…');
    const off = () => p.locator('#app > .btns button').evaluateAll(bs => bs.map(b => [b.textContent, b.disabled]));
    assert.deepEqual(await off(), [['New shelf item', true], ['New spice jar', true]], 'New offered before the ledger answered');
    await p.goto(base + '#olive');
    assert.equal(await p.locator('text=Make it a shelf item').count(), 0, 'Make it offered before the ledger answered');
    await p.goto(base);
    await p.waitForSelector('.row >> text=Olive oil', { timeout: 10000 });
    assert.deepEqual(await off(), [['New shelf item', false], ['New spice jar', false]]);
    await p.click('text=New shelf item');
    await p.fill('#f-name', 'Olive oil');
    await p.click('dialog >> button[type=submit]');
    await p.waitForURL(/#olive-oil-2$/);
    await p.waitForFunction(() => !/Saving/.test(document.querySelector('#sync').textContent));
    const { _updated, ...was } = google.store['larder.items']['olive-oil'];
    assert.deepEqual(was, oil, "the phone's olive oil was replaced");
    assert.equal(google.store['larder.items']['olive-oil-2'].name, 'Olive oil');
    // a sheet opened, then the copy forgotten before Save: it isn't saved from nothing
    await p.goto(base);
    await p.click('text=New spice jar');
    await p.waitForSelector('dialog[open]');
    await p.evaluate(() => { const m = window.__larder.ledger.m('items'); m.since = 0; m.listed = false; });
    await p.fill('#f-name', 'Cumin');
    await p.click('dialog >> button[type=submit]');
    await p.waitForSelector('dialog[open] .sheet-msg >> text=Still loading from the ledger. Try again in a moment.');
    assert.equal(await p.inputValue('dialog[open] #f-name'), 'Cumin', 'the refused Save lost what was typed');
    assert.equal(google.store['larder.items'].cumin, undefined, 'saved over the sheet before the ledger answered');
    assert.deepEqual(errors, [], 'errors on the laptop');
  } finally { await laptop.close(); }
}

// A jar another tab has just saved, read by a search typed before that tab's storage event has drawn the page again:
// the home page's rows were worked out without it, and the search still shows it, with its chip.
async function searchFreshJar({ ctx, base, assert }) {
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const google = new DemoLedger({ 'larder.items': [{ id: 'olive-oil', kind: 'stock', name: 'Olive oil', place: 'Pantry', state: 'ok' }] });
  const phone = await ctx.browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const errors = [];
  phone.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  try {
    await phone.route('https://script.google.com/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(google.handle(JSON.parse(route.request().postData() || '{}'))) }));
    await phone.addInitScript(() => { try { localStorage.getItem('larder.ledger') || localStorage.setItem('larder.ledger',
      JSON.stringify({ url: 'https://script.google.com/macros/s/AKfyTEST/exec', key: 'k'.repeat(40) })); } catch {} });
    const p = await phone.newPage();
    await p.goto(base);
    await p.waitForSelector('.row >> text=Olive oil', { timeout: 10000 });
    // the other tab's save, as it lands in this phone's storage (a page never gets a storage event for its own writes)
    await p.evaluate(() => {
      const m = JSON.parse(localStorage.getItem('larder.m.items')), now = Date.now();
      m.docs.cumin = { id: 'cumin', kind: 'jar', name: 'Cumin', type: 'ground', netG: 56, netUnit: 'oz', bought: new Date().toISOString().slice(0, 10), jarAt: now, state: 'ok', stateAt: now, _updated: now };
      localStorage.setItem('larder.m.items', JSON.stringify(m));
      localStorage.setItem('larder.rev', 'another-tab-' + now);
    });
    await p.fill('.search', 'cum');
    await p.waitForTimeout(300);
    assert.deepEqual(errors, [], 'the search broke on a jar the page hadn\'t drawn yet');
    assert.deepEqual(await p.locator('.list .row').evaluateAll(rs => rs.map(r => [r.querySelector('.t').textContent, r.querySelector('.chip:last-child')?.textContent])), [['Cumin', 'have']]);
  } finally { await phone.close(); }
}

// Two tabs of Larder on one phone (the installed app left open, and the tab a sticker tap opens), connected to a
// pretend ledger (the kit's own DemoLedger behind script.google.com). The route stays, refusing, once these are done.
async function ledgerChecks({ page, ctx, base, assert, problems }) {
  const from = problems.length;
  const { DemoLedger } = await import(new URL('../js/kit/ledger.js', import.meta.url));
  const listed = Date.now() - 86400000;
  const google = new DemoLedger({ 'larder.items': [{ id: 'coffee', kind: 'stock', name: 'Coffee beans', state: 'low', stateAt: listed }],
    'larder.queue': [{ id: 'qc1', item: 'coffee', text: 'Coffee beans', why: 'low', at: listed, synced: false }] });
  // slow: Google takes this long to answer a list (it reads the sheet when the request arrives, so a list sent just
  // before a batch reads the sheet as it was); late: it reads the sheet only when it answers
  let up = true, slow = 0, late = false;
  await ctx.route('https://script.google.com/**', async route => {
    if (!up) return route.abort('internetdisconnected');
    const body = JSON.parse(route.request().postData() || '{}');
    const read = late && body.op === 'list' ? null : google.handle(body);
    if (slow && body.op === 'list') await new Promise(r => setTimeout(r, slow));
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(read || google.handle(body)) });
  });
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
  assert.equal(google.store['larder.queue'].qc1._deleted, true, 'the entry the script hadn\'t fetched is still in the sheet');
  // the first tab shows it without a reload, and its next change doesn't put the old state back
  await page.waitForSelector('text=Opened the last one', { timeout: 5000 });
  await page.click('text=Edit');
  await page.fill('#f-note', 'The big bag');
  await page.click('dialog >> button[type=submit]');
  await page.waitForFunction(() => !/Saving/.test(document.querySelector('#sync').textContent));
  assert.equal(google.store['larder.items'].coffee.state, 'ok', 'the restock stays');
  assert.equal(google.store['larder.items'].coffee.note, 'The big bag');
  await tap.close();
  // the ledger's script fetches entries while this phone isn't looking, so its copy still has them waiting.
  const put = (coll, id, doc) => google.handle({ op: 'put', app: 'larder', coll, id, doc });
  const waitingHere = id => page.evaluate(id => window.__larder.ledger.docs('queue').filter(q => q.item === id && !q.synced).map(q => q.id), id);
  const synced = () => page.waitForFunction(() => /^(Up to date|Saved)$/.test(document.querySelector('#sync').textContent));
  put('items', 'oil', { kind: 'stock', name: 'Olive oil', state: 'low', stateAt: listed });
  put('queue', 'qo1', { item: 'oil', text: 'Olive oil', why: 'low', at: listed, synced: false });
  put('items', 'aa', { kind: 'stock', name: 'AA batteries', state: 'out', stateAt: listed });
  put('queue', 'qa1', { item: 'aa', text: 'AA batteries', why: 'out', at: listed, synced: false });
  await page.goto('about:blank'); await page.goto(base + '#oil');
  await synced();
  assert.deepEqual([await waitingHere('oil'), await waitingHere('aa')], [['qo1'], ['qa1']]);
  put('queue', 'qo1', { item: 'oil', text: 'Olive oil', why: 'low', at: listed, synced: true });     // the ledger's script's pull
  // the sticker's tapped, and Restocked pressed before Google has answered: the take-back goes at once (harmless: the
  // ledger's script has it), and the sheet, asked in the same moment, says it was added, so not 'taken off'
  slow = 1000;
  await page.goto('about:blank'); await page.goto(base + '#oil');
  await page.click('text=Restocked');
  await page.waitForSelector(".notice.ok >> text=Restocked. It comes off your Groceries list within five minutes.", { timeout: 10000 });
  await synced();
  assert.equal(google.store['larder.items'].oil.state, 'ok');
  assert.equal(google.store['larder.queue'].qo1._deleted, true, 'Restocked didn\'t take back the entry it had waiting in the same save');
  // the same, with the sheet read only after the take-back reached it: it can't say, so neither does the toast
  put('items', 'flour', { kind: 'stock', name: 'Flour', state: 'low', stateAt: listed });
  put('queue', 'qf1', { item: 'flour', text: 'Flour', why: 'low', at: listed, synced: false });
  slow = 0;
  await page.goto('about:blank'); await page.goto(base + '#flour');
  await synced();
  put('queue', 'qf1', { item: 'flour', text: 'Flour', why: 'low', at: listed, synced: true });     // the ledger's script's pull
  slow = 1000; late = true;
  await page.goto('about:blank'); await page.goto(base + '#flour');
  await page.click('text=Restocked');
  await page.waitForSelector(".notice.ok >> text=Restocked. If it's on your Groceries list, it comes off within five minutes.", { timeout: 10000 });
  late = false;
  await synced();
  // renamed before Google has answered: the entry the ledger's script has isn't sent to it again under the new name
  put('queue', 'qa1', { item: 'aa', text: 'AA batteries', why: 'out', at: listed, synced: true });
  await page.goto('about:blank'); await page.goto(base + '#aa');
  await page.click('text=Edit');
  await page.fill('#f-buy', 'AA batteries, 24 pack');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('text=On the list as: AA batteries, 24 pack');
  await page.waitForFunction(() => window.__larder.ledger.doc('queue', 'qa1')?.synced === true, null, { timeout: 8000 }).catch(() => {});
  await synced();
  assert.deepEqual([google.store['larder.queue'].qa1.synced, google.store['larder.queue'].qa1.text], [true, 'AA batteries'],
    'the script would add it again under the new name');
  // Restocked, then straight away Opened the last one (a double tap, or a mis-tap put right): it's on the list once
  put('items', 'rice', { kind: 'stock', name: 'Rice', state: 'ok', stateAt: listed });
  await page.goto('about:blank'); await page.goto(base + '#rice');
  await synced();
  await page.click('text=Opened the last one');
  await page.waitForSelector('.toast.show >> text=On the list.');
  await synced();
  await page.click('text=Restocked');
  await page.click('text=Opened the last one');
  await page.waitForSelector('.toast.show >> text=On the list. It reaches Groceries within five minutes.', { timeout: 10000 });
  await synced();
  const rice = Object.values(google.store['larder.queue']).filter(q => q.item === 'rice' && !q._deleted && !q.synced);
  assert.deepEqual([google.store['larder.items'].rice.state, rice.length], ['out', 1], 'out, but nothing waiting to go on the list');
  slow = 0;
  // no answer at all: Restocked can't tell whether the ledger's script has it, so it says what to do if it has
  put('items', 'tea', { kind: 'stock', name: 'Tea', state: 'low', stateAt: listed });
  put('queue', 'qt1', { item: 'tea', text: 'Tea', why: 'low', at: listed, synced: false });
  await page.goto('about:blank'); await page.goto(base + '#tea');
  await synced();
  up = false;
  await page.goto('about:blank'); await page.goto(base + '#tea');
  await page.click('text=Restocked');
  await page.waitForSelector(".notice.ok >> text=Restocked. If it's on your Groceries list, it comes off within five minutes.", { timeout: 12000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto(base);
  for (let i = problems.length - 1; i >= from; i--) if (/script\.google\.com|Failed to load resource: net::ERR_INTERNET_DISCONNECTED/.test(problems[i])) problems.splice(i, 1);
}

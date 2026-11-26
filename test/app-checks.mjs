// Larder's own checks, run by test/e2e.mjs on a phone-sized page.
const fakeNfc = () => { window.__nfc = { writes: [] }; window.NDEFReader = class { async write(m) { window.__nfc.writes.push(m.records[0].data); } async scan() {} }; };
export async function appChecks({ page, base, assert }) {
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
  await page.goto(base + '?demo#coffee');
  await page.click('text=Opened the last one');
  await page.waitForSelector('.toast.show >> text=On the list');
  await page.waitForSelector('.notice.warn >> text=Out.');
  assert.equal(await page.evaluate(() => window.__larder.ledger.docs('queue').filter(q => q.item === 'coffee').length), 1);
  await page.click('text=Restocked');
  await page.waitForSelector('text=Opened the last one');
  await page.click('text=Write sticker');
  await page.waitForFunction(() => window.__nfc.writes[0] === 'https://tag.junkdrawer.works/p/coffee');
  // a new jar from a sticker that isn't set up yet, then Pinch's weighing sets its full weight
  await page.goto(base + '?demo#garam');
  await page.click('text=Make it a spice jar');
  await page.fill('#f-name', 'Garam masala');
  await page.fill('#f-net', '1.5 oz');
  await page.click('dialog >> button[type=submit]');
  await page.waitForSelector('.tape >> text=Garam masala');
  await page.evaluate(() => { window.__larder.ledger.put('weighs', { id: 'w9', item: 'garam', gross: 230.5, at: Date.now() + 1000 }); window.__larder.render(); });
  await page.click('text=It was full: use 230.5 g');
  await page.waitForSelector('.jar .big >> text=100%');
}

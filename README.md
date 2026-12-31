# Larder

**Use it: [larder.junkdrawer.works](https://larder.junkdrawer.works/)** (writing stickers needs Chrome on an Android phone)

**A sticker where each thing lives: tap it when you open the last one and it goes on the shopping list. For spice jars, how much is left and how old the jar is.** Shelf items (filters, batteries, coffee, dog food) get a sticker on the shelf edge. Spice jars get one under the base, where a phone can tap it and a scale can read it. The list goes to Google Tasks.

<p align="center">
  <img src="docs/phone-home.png" width="250" alt="What's on the list at the top, then Do I have it? A search over every shelf and jar, with how much is left.">
  <img src="docs/phone-jar.png" width="250" alt="A spice jar: 19% left, three years old and fading.">
</p>

## How it works

- **One tap, one entry.** Opening the last one puts it on the list once; it won't go on again until you mark it restocked. What's on the list is at the top of the home page, each saying whether it's on Groceries yet.
- **Undo.** Running low (and Opened the last one, Empty, Replace it) and Delete say so with Undo beside it for a few seconds: the item goes back as it was, on the ledger too, and its new list entry is taken back while it hasn't reached Groceries. A change another phone or laptop made since is never undone.
- **Google Tasks.** `Groceries.gs`, a second script in the ledger's sheet ([switchboard/ledger](https://github.com/junkdrawerworks/switchboard/tree/main/ledger)), looks every five minutes. It puts each new entry on your Groceries list, unless the same words are on it already, so the list is on your phone anywhere. Ticking one off there restocks its item when Larder next opens (a spice jar as a new one from the store, waiting for its sticker), and Restocked in Larder ticks it off there. An entry taken back while it was being added comes off again. If nothing has moved for half an hour, a notice at the top of Larder says so.
- **Spices.** Each jar knows its label's net weight and the Best by printed on it, or when it was bought. Its newest weighing gives what's left. With a Best by it is fresh to the end of that month, fading for a year, then old; without one, its age against McCormick's guide (ground 2-4 years, whole 3-4, herbs and blends 1-3) gives the same three. A **Worth replacing** card on the home page names every fading or old jar, oldest first, and **Replace it: put it on the list** puts one on the shopping list before it runs out. Bought a new jar asks whether it's the same jar refilled or a new one from the store, which needs a sticker of its own under it.
- **Pinch.** The spice scale that reads the jar's sticker and weighs it. Its readings arrive in the ledger; Larder does the arithmetic.
- **Switchboard.** Records live in your Switchboard ledger (a Google Sheet you own), so they follow you between the phone and the laptop. Connect from [tag.junkdrawer.works](https://tag.junkdrawer.works/).

## Running it

It's a static site: plain HTML, CSS and JavaScript, with no build step.

```sh
npx http-server -p 8080 -c-1 .   # then open http://localhost:8080 (add ?demo for sample data)
npm test                         # unit tests, then the page in Chromium with a pretend NFC reader
node tools/make-icons.mjs        # PNG icons from icon.svg
```

GitHub Pages serves it from `main`, `/ (root)`, at its own address (`CNAME`).

### Files

- `js/app.js`: the app.
- `js/stock.js`: the arithmetic, unit-tested.
- `js/sample.js`: the made-up shelves and jars for the sample (`?demo`).
- `js/attention.js`: what Switchboard's front page says about Larder (Needs a look, Find anything, Check a tag's names), from stock.js's own rules. Switchboard imports it from this address, so keep its exports (COLLS, look, things, tags) and `test/attention.test.mjs` passing; it stays out of `sw.js` on purpose.
- `js/kit/`, `css/kit.css`: the tag apps' shared kit (ledger client, Web NFC, small UI helpers).
- `fonts/`: Barlow, Barlow Condensed and JetBrains Mono (SIL Open Font License), served from here so nothing loads from elsewhere.
- `test/e2e.mjs`, `test/app-checks.mjs`: the page in Chromium, offline included.


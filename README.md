# Larder

**Use it: [larder.junkdrawer.works](https://larder.junkdrawer.works/)** (writing stickers needs Chrome on an Android phone)

**A sticker where each thing lives: tap it when you open the last one and it goes on the shopping list. For spice jars, how much is left and how old the jar is.** Shelf items (filters, batteries, coffee, dog food) get a sticker on the shelf edge. Spice jars get one under the base, where a phone can tap it and a scale can read it. The list goes to Home Assistant's to-do list.

<p align="center">
  <img src="docs/phone-home.png" width="250" alt="What's on the list at the top, then Do I have it? A search over every shelf and jar, with how much is left.">
  <img src="docs/phone-jar.png" width="250" alt="A spice jar: 19% left, three years old and fading.">
</p>

## How it works

- **One tap, one entry.** Opening the last one puts it on the list once; it won't go on again until you mark it restocked. What's on the list is at the top of the home page, each saying whether Home Assistant has it yet.
- **Undo.** Running low (and Opened the last one, Empty, Replace it) and Delete say so with Undo beside it for a few seconds: the item goes back as it was, on the ledger too, and its new list entry is taken back while Home Assistant hasn't got it. A change another phone or laptop made since is never undone.
- **Home Assistant.** `ha/larder.yaml` asks the ledger for new entries every five minutes, marks them added there first (each only if Larder hasn't taken it back since, so a restock a moment earlier isn't added), then adds each to the to-do list unless it's already on it. It takes at most 25 a pull (the rest come at the next, five minutes later), and a notification names any the to-do list turned down. Ticking one off the to-do list marks it bought in the ledger at the next pull (a tick left there from an earlier trip doesn't count), and Larder marks the item restocked when it next opens (a spice jar as a new one from the store, waiting for its sticker).
- **Spices.** Each jar knows its label's net weight and when it was bought. Its newest weighing gives what's left; its age against McCormick's guide (ground 2-4 years, whole 3-4, herbs and blends 1-3) gives fresh, fading or old. A **Worth replacing** card on the home page names every fading or old jar, oldest first, and **Replace it: put it on the list** puts one on the shopping list before it runs out. Bought a new jar asks whether it's the same jar refilled or a new one from the store, which needs a sticker of its own under it.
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
- `ha/larder.yaml`: the Home Assistant package.
- `js/kit/`, `css/kit.css`: the tag apps' shared kit (ledger client, Web NFC, small UI helpers).
- `fonts/`: Barlow, Barlow Condensed and JetBrains Mono (SIL Open Font License), served from here so nothing loads from elsewhere.
- `test/e2e.mjs`, `test/app-checks.mjs`: the page in Chromium, offline included.


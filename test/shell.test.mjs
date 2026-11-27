// The offline copy (sw.js's SHELL) keeps only scripts a Larder page loads: it once downloaded a 56 KB QR library that
// no page here uses into every phone's copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('every script the offline copy keeps is one the page loads', () => {
  const shell = [...read('sw.js').match(/SHELL = \[([^\]]*)\]/)[1].matchAll(/'([^']*)'/g)].map(m => m[1]);
  const loaded = new Set(), todo = [...read('index.html').matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]);
  while (todo.length) {
    const f = todo.pop();
    if (loaded.has(f)) continue;
    loaded.add(f);
    for (const m of read(f).matchAll(/(?:\bfrom|\bimport)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) todo.push(new URL(m[1], 'http://x/' + f).pathname.slice(1));
  }
  assert.deepEqual(shell.filter(f => f.endsWith('.js') && !loaded.has(f)), [], 'kept for offline but never loaded');
  assert.deepEqual([...loaded].filter(f => !shell.includes(f)), [], 'loaded but not kept for offline');
});

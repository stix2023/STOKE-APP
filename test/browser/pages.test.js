// Every main page opens without an error, light and dark. The pictures are for looking at; nothing is compared.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { stoke, shots } from './helpers.js';

for (const theme of ['light', 'dark']) test(`the main pages open (${theme})`, async (t) => {
  const s = await stoke(t, { theme }); fs.mkdirSync(shots, { recursive: true });
  for (const [name, hash] of Object.entries({ home: '', study: `study/${s.did}`, browse: 'browse', add: 'add', stats: 'stats', settings: 'settings', quiz: `quiz/${s.did}`, match: `match/${s.did}` })) {
    await s.open(hash); await s.page.waitForTimeout(400); assert.equal(await s.page.getByText('That didn’t load').count(), 0, name);
    const over = await s.page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 1, `${name} is ${over}px too wide for a phone`);
    await s.page.screenshot({ path: `${shots}/${name}-${theme}.png` });
  }
  assert.deepEqual(s.errors, []);
});

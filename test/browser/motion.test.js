import test from 'node:test'; import assert from 'node:assert/strict';
import { stoke, drag, left, question, reveal, watch, seen } from './helpers.js';

test('a swiped card flies off before it goes, however fast the answer is', async (t) => {
  const s = await stoke(t); const { page } = s; await s.open(`study/${s.did}`); const q = await question(page); await reveal(page); await watch(page); await drag(page, 200); const l = await seen(page);
  const both = l.filter((f) => f.cards.length === 2); assert.ok(both.length > 2, 'the old card stays while the next one comes in'); const xs = both.map((f) => f.cards.find((c) => c.inert)).filter(Boolean); assert.ok(xs.every((c) => c.q === q)); assert.ok(Math.max(...xs.map((c) => c.x)) > 300, 'it gets most of the way off the screen');
  assert.equal(l.at(-1).cards.length, 1); assert.notEqual(l.at(-1).cards[0].q, q); assert.ok(l.every((f) => f.wide <= 0), 'the page never gets wider'); assert.deepEqual(s.errors, []);
});
test('a card let go too early springs back, and can be caught on the way', async (t) => {
  const s = await stoke(t); const { page } = s; await s.open(`study/${s.did}`); const q = await question(page); await reveal(page); await watch(page); await drag(page, 60, { steps: 14 }); const xs = (await seen(page)).map((f) => f.cards[0].x);
  assert.ok(Math.max(...xs) > 45); assert.ok(Math.min(...xs) < -1, 'it swings a little past the middle'); assert.equal(xs.at(-1), 0); assert.equal(await question(page), q); assert.equal(await left(page), 12);
  await drag(page, 60, { steps: 14 }); await drag(page, 200); await page.waitForFunction((was) => { const c = document.querySelector('.card-host:not([inert])'); return c && !c.shadowRoot.textContent.includes(was); }, q); await page.waitForTimeout(400); assert.equal(await page.locator('.stage>.card-host').count(), 1);
});
test('if the answer can’t be saved, the card comes back', async (t) => {
  const s = await stoke(t); const { page } = s; await s.open(`study/${s.did}`); const q = await question(page); await reveal(page); await page.route('**/api/answer', (r) => r.abort()); await drag(page, 200); await page.waitForTimeout(700);
  assert.equal(await question(page), q); assert.deepEqual(await page.locator('.card-host').evaluate((c) => [c.inert, getComputedStyle(c).opacity, getComputedStyle(c).transform]), [false, '1', 'none']);
});
test('left and up swipes finish too, and the page is back to one card', async (t) => {
  const s = await stoke(t, { settings: { swipeLeft: 'easy', swipeUp: 'easy' } }); const { page } = s; await s.open(`study/${s.did}`);
  for (const [dx, dy] of [[-200, 0], [0, -200]]) { const q = await question(page); await reveal(page); await drag(page, dx, { dy }); await page.waitForFunction((was) => { const c = document.querySelector('.card-host:not([inert])'); return c && !c.shadowRoot.textContent.includes(was); }, q); await page.waitForTimeout(400); assert.equal(await page.locator('.stage>.card-host').count(), 1); }
  assert.equal(await left(page), 10); assert.deepEqual(s.errors, []);
});

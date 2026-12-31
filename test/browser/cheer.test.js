import test from 'node:test'; import assert from 'node:assert/strict';
import { stoke, drag, left, reveal, watch, seen } from './helpers.js';

test('more cards wait behind this one, until the last', async (t) => {
  const s = await stoke(t, { cards: 2 }); const { page } = s; await s.open(`study/${s.did}`); const more = () => page.locator('.stage').evaluate((e) => e.classList.contains('more')); assert.equal(await more(), true);
  await reveal(page); await page.locator('.ans.r4').click(); await page.waitForFunction(() => parseInt(document.querySelector('.prog b').textContent, 10) === 1); assert.equal(await more(), false);
});
test('Good and Easy are cheered equally', async (t) => {
  const s = await stoke(t); const { page } = s; await s.open(`study/${s.did}`); const bits = [];
  for (const r of [3, 4]) { await reveal(page); await page.locator(`.ans.r${r}`).click(); await page.locator('.burst').first().waitFor({ state: 'attached' }); bits.push(await page.locator('.burst i').count()); await page.waitForTimeout(1700); }
  assert.equal(bits[0], bits[1]);
});
test('the streak number rolls up to the new day', async (t) => {
  const s = await stoke(t, { settings: { goal: 1 } }); const { page } = s; await s.open(`study/${s.did}`); await reveal(page); await page.locator('.ans.r3').click(); await page.locator('.celebrate').waitFor(); assert.equal(await page.locator('.celebrate .big strong').textContent(), '0');
  await page.locator('.celebrate .roll .was').waitFor(); await page.waitForFunction(() => document.querySelector('.celebrate .big strong').textContent === '1'); await page.keyboard.press('Escape'); await page.locator('.celebrate').waitFor({ state: 'detached' });
});
test('with reduced motion nothing flies, springs or bursts', async (t) => {
  const s = await stoke(t, { reducedMotion: 'reduce' }); const { page } = s; await s.open(`study/${s.did}`); await reveal(page); await watch(page); await drag(page, 60); let l = await seen(page); assert.ok(l.every((f) => f.cards[0].x >= 0)); assert.equal(l.at(-1).cards[0].x, 0);
  await watch(page); await drag(page, 200); l = await seen(page); assert.ok(l.every((f) => f.cards.length === 1)); assert.equal(await page.locator('.burst').count(), 0); assert.equal(await left(page), 12);
});

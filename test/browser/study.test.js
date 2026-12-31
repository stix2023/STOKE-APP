import test from 'node:test'; import assert from 'node:assert/strict';
import { stoke, drag, left, question } from './helpers.js';

const next = (page, was) => page.waitForFunction((q) => { const c = document.querySelector('.card-host:not([inert])'); return c && !c.shadowRoot.textContent.includes('Answer') && !c.shadowRoot.textContent.includes(q); }, was);
const reveal = (page) => page.getByRole('button', { name: /Show answer/ }).click();

test('a card can be answered by button, keyboard and swipe, and undone', async (t) => {
  const s = await stoke(t); const { page } = s; await s.open(`study/${s.did}`); assert.equal(await left(page), 12);
  const q1 = await question(page); await reveal(page); await page.locator('.ans.r4').click(); await next(page, q1); assert.equal(await left(page), 11);
  const q2 = await question(page); await page.keyboard.press('Space'); await page.waitForTimeout(350); await page.keyboard.press('4'); await next(page, q2); assert.equal(await left(page), 10);
  await s.api('/settings', { swipeRight: 'easy' }, 'PUT'); await page.reload(); await page.locator('.card-host').waitFor();
  const q3 = await question(page); await reveal(page); await page.waitForTimeout(350); await drag(page, 200); await next(page, q3); assert.equal(await left(page), 9);
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click(); await page.waitForFunction(() => parseInt(document.querySelector('.prog b').textContent, 10) === 10); assert.equal(await question(page), q3);
  assert.deepEqual(s.errors, []);
});
test('replacing a note type’s only card template keeps the notes', async (t) => {
  const s = await stoke(t, { cards: 3 }); const nt = (await s.api('/notetypes')).find((n) => n.name === 'Basic'); const was = (await s.api('/browse')).total;
  await s.api(`/notetypes/${nt.id}`, { ...nt, fields: nt.fields.map((f, i) => ({ ...f, from: i })), templates: [{ name: 'New card', qfmt: '{{Back}}', afmt: '{{Front}}' }] }, 'PUT'); assert.equal((await s.api('/browse')).total, was);
});

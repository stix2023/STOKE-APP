import test, { beforeEach } from 'node:test'; import assert from 'node:assert/strict'; import * as D from '../server/db.js'; import * as Q from '../server/queue.js'; import * as M from '../server/samples.js'; import * as N from '../server/notes.js'; import { fresh, days } from './helpers.js';
beforeEach(() => fresh());
test('sample decks add once, can be undone, and share ids across devices', () => {
  for (const s of M.list()) { const r = M.add(s.key); assert.equal(r.added, s.count); assert.equal(Q.next(r.did).counts.new, Math.min(20, s.count)); assert.deepEqual(M.add(s.key), { did: r.did, added: 0 }); } const guids = D.all('SELECT guid FROM notes ORDER BY guid').map((x) => x.guid); assert.ok(guids.includes('stoke-contract-0')); assert.equal(new Set(guids).size, guids.length);
  D.undo(); assert.equal(N.deckByName('Pacific capitals'), undefined); fresh(); for (const s of M.list()) M.add(s.key); assert.deepEqual(D.all('SELECT guid FROM notes ORDER BY guid').map((x) => x.guid), guids); assert.throws(() => M.add('nope'), { status: 404 }); assert.throws(() => M.add('constructor'), { status: 404 });
});
test('the end of a session knows what tomorrow holds, and cards carry a plain label', () => {
  const { did } = M.add('contract'); let n = Q.next(did); assert.match(n.card.label, /^What are the main elements/); while (n.card) { assert.doesNotMatch(n.card.label, /</); Q.answer(n.card.id, 4, 1000); n = Q.next(did); } assert.equal(n.finished.dueTomorrow, 0); const at = D.get('SELECT min(due) d FROM cards').d; days(at - D.today() - 1); assert.ok(Q.next(did).finished.dueTomorrow > 0);
});

import test, { beforeEach } from 'node:test'; import assert from 'node:assert/strict'; import * as D from '../server/db.js'; import * as Q from '../server/queue.js'; import * as N from '../server/notes.js'; import { fresh, days, nt } from './helpers.js';
beforeEach(() => fresh());
test('the end of a session knows what tomorrow holds, and cards carry a plain label', () => {
  const did = N.ensureDeck('Contract'); for (const q of ['What are the <i>main</i> elements of a contract?', 'What is an offer?', 'What is consideration?']) N.addNote({ ntid: nt('Basic'), did, fields: { Front: q, Back: 'x' } }); let n = Q.next(did); assert.match(n.card.label, /^What are the main elements/); while (n.card) { assert.doesNotMatch(n.card.label, /</); Q.answer(n.card.id, 4, 1000); n = Q.next(did); } assert.equal(n.finished.dueTomorrow, 0); const at = D.get('SELECT min(due) d FROM cards').d; days(at - D.today() - 1); assert.ok(Q.next(did).finished.dueTomorrow > 0);
});

// Fixtures were produced by the official Anki library in both of its package formats.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import * as D from '../server/db.js'; import * as A from '../server/anki.js'; import * as Q from '../server/queue.js'; import { fresh } from './helpers.js'; import { clock } from '../server/time.js';
const load = (n) => fs.readFileSync(path.join(import.meta.dirname, 'fixtures', `${n}.apkg`));
const shape = () => D.all('SELECT n.first f,n.tags,c.ord,c.state,c.ivl,c.due,c.suspended,round(c.stability,2) s,round(c.difficulty,2) d,c.reps,k.name deck,t.name nt FROM cards c JOIN notes n ON n.id=c.nid JOIN decks k ON k.id=c.did JOIN notetypes t ON t.id=n.ntid ORDER BY c.id');
const real = Date.now;
for (const f of ['modern', 'legacy']) test(`imports a ${f} Anki package and round-trips it`, () => {
  fresh(); clock.now = real; const r = A.importApkg(load(f)); assert.equal(r.added, 4); assert.equal(r.cards, 6); assert.equal(r.reviews, 4); assert.ok(r.media >= 1); assert.ok(fs.existsSync(path.join(D.mediaDir(), 'pic.png')));
  const s = shape(); assert.ok(s.every((c) => c.deck === 'Law::Contract')); assert.equal(s.filter((c) => c.state === 2).length, 3); assert.ok(s.some((c) => c.suspended)); assert.ok(s.filter((c) => c.state === 2).every((c) => c.s > 1 && c.ivl > 1)); assert.equal(D.all('SELECT * FROM notetypes').length, 6); // matched the built-in ones
  assert.equal(Q.streakInfo().current, 0); // imported history doesn't grant a streak
  const again = A.importApkg(load(f)); assert.equal(again.added, 0); assert.equal(again.cards, 0);
  const out = A.exportApkg({}); fresh(); clock.now = real; A.importApkg(out); assert.deepEqual(shape().map((c) => ({ ...c })), s.map((c) => ({ ...c }))); for (const c of D.all('SELECT id FROM cards')) Q.cardView(c.id);
});
test('scheduling can be left out, and junk is rejected', () => { fresh(); clock.now = real; A.importApkg(load('modern'), { scheduling: false }); assert.ok(shape().every((c) => c.state === 0 && !c.suspended)); assert.throws(() => A.importApkg(Buffer.from('nope')), { status: 400 }); });

import test, { beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import * as D from '../server/db.js'; import * as N from '../server/notes.js'; import * as Q from '../server/queue.js'; import * as A from '../server/anki.js';
import { findCards } from '../server/search.js'; import { fresh, nt, days, mins } from './helpers.js'; import { tick, sender } from '../server/notify.js'; import { clock } from '../server/time.js'; import { stats } from '../server/stats.js';
beforeEach(() => fresh());
const add = (f, b, o = {}) => N.addNote({ ntid: nt(o.type || 'Basic'), did: o.did || 1, fields: o.fields || { Front: f, Back: b }, tags: o.tags });
const cards = () => D.all('SELECT * FROM cards ORDER BY id');

test('a card goes from new to learned, and undo restores everything', () => {
  add('a', 'b'); const before = JSON.stringify(cards()); let n = Q.next(1); assert.equal(n.counts.new, 1); assert.equal(n.card.intervals[1], '1m');
  const r = Q.answer(n.card.id, 3, 3000); assert.equal(r.streak.current, 1); assert.equal(Q.next(1).counts.learn, 1); D.undo(); assert.equal(JSON.stringify(cards()), before); assert.equal(Q.streakInfo().current, 0); assert.equal(D.get('SELECT count(*) c FROM revlog').c, 0);
  Q.answer(n.card.id, 3, 1); mins(11); n = Q.next(1); Q.answer(n.card.id, 3, 1); assert.equal(cards()[0].state, 2); assert.equal(Q.next(1).card, null); days(cards()[0].ivl); assert.equal(Q.next(1).counts.review, 1);
});
test('daily limits cap decks and parents', () => {
  const p = N.ensureDeck('P::A'); const q = N.ensureDeck('P::B'); for (let i = 0; i < 15; i++) { add(`a${i}`, 'x', { did: p }); add(`b${i}`, 'x', { did: q }); }
  const parent = N.deckByName('P').id; assert.equal(Q.next(parent).counts.new, 20); assert.equal(Q.next(p).counts.new, 15);
  for (let i = 0; i < 20; i++) Q.answer(Q.next(parent).card.id, 4, 1); assert.equal(Q.next(parent).card, null); assert.equal(Q.next(parent).finished.moreNew, 10); assert.equal(Q.next(q).counts.new > 0, true);
  Q.customStudy(parent, { kind: 'moreNew', amount: 5 }); assert.equal(Q.next(parent).counts.new, 5); assert.ok(Q.next(parent).card);
});
test('goal above one card, and finishing everything counts', () => {
  D.setRaw('app', { tz: 'UTC', goal: 10 }); add('a', 'b'); add('c', 'd'); assert.equal(Q.answer(Q.next(1).card.id, 4, 1).streak, null); assert.equal(Q.answer(Q.next(1).card.id, 4, 1).streak.current, 1);
});
test('bury, suspend, leech, sibling burying', () => {
  add('a', 'b', { type: 'Basic (and reversed card)' }); assert.equal(cards().length, 2); const [x, y] = cards(); N.cardOp([x.id], 'bury'); assert.equal(Q.next(1).card.id, y.id); days(1); assert.equal(Q.next(1).counts.new, 2);
  N.cardOp([x.id], 'suspend'); assert.equal(Q.next(1).counts.new, 1); N.cardOp([x.id], 'unsuspend'); D.run('UPDATE presets SET config=?', JSON.stringify({ buryNew: true, leechThreshold: 2 })); Q.answer(x.id, 4, 1); assert.equal(Q.next(1).card, null);
  let l; for (let i = 0; i < 2; i++) { D.run('UPDATE cards SET state=2,due=? WHERE id=?', D.today(), x.id); l = Q.answer(x.id, 1, 1).leech; } assert.equal(l, true); assert.equal(D.get('SELECT suspended s FROM cards WHERE id=?', x.id).s, 1); assert.equal(findCards('tag:leech').length, 2);
});
test('custom study: preview leaves scheduling alone, review ahead reschedules', () => {
  add('a', 'b'); const f = Q.customStudy(1, { kind: 'cram', amount: 10 }); let n = Q.next(f.id); assert.equal(n.card.preview, true); Q.answer(n.card.id, 1, 1); assert.ok(Q.next(f.id).card); Q.answer(n.card.id, 3, 1); assert.equal(Q.next(f.id).card, null); assert.equal(cards()[0].state, 0); assert.equal(cards()[0].did, 1); assert.equal(Q.streakInfo().current, 1);
  Q.answer(n.card.id, 4, 1); days(1); const a = Q.customStudy(1, { kind: 'ahead', amount: 30 }); assert.equal(a.count, 1); const old = cards()[0]; Q.answer(old.id, 3, 1); assert.equal(cards()[0].did, 1); assert.notEqual(cards()[0].due, old.due);
  Q.customStudy(1, { kind: 'cram', amount: 10 }); N.deleteDeck(f.id); assert.equal(cards()[0].did, 1);
});
test('search', () => {
  const d = N.ensureDeck('Law::Contract'); add('offer and <b>acceptance</b>', 'agreement 100%', { did: d, tags: 'week1::a hard' }); add('tort', 'wrong', { tags: 'week2' }); const c = (q) => findCards(q).length;
  for (const [q, n] of [['', 2], ['accept*', 1], ['"offer and"', 1], ['offer tort', 0], ['offer or tort', 2], ['-tort', 1], ['deck:Law', 1], ['deck:"Law::Contract"', 1], ['tag:week1', 1], ['tag:week*', 2], ['-(tag:hard or tag:week2)', 0], ['is:new', 2], ['is:due', 0], ['front:tort', 1], ['front:to', 0], ['front:t*', 1], ['100%', 1], ['re:^tor', 1], ['w:tort', 1], ['added:1', 2], ['prop:reps=0', 2], ['card:1', 2], ['note:Basic', 2], ['card:"Card 1"', 2], ['flag:red', 0], ['acceptance is:new', 1], ['tag:none', 0]]) assert.equal(c(q), n, q);
  for (const q of ['is:foo', '(a', '"a', 'zzz:1', 'prop:x=1', 'a or', "'; DROP TABLE cards"]) { try { c(q); } catch (e) { assert.equal(e.status, 400, q); } } assert.equal(cards().length, 2);
});
test('editing note types keeps content attached and is undoable', () => {
  add('a', 'b', { type: 'Basic (and reversed card)' }); const id = nt('Basic (and reversed card)'); const t = N.notetype(id); const flds = () => D.get('SELECT flds f FROM notes').f;
  N.updateNotetype(id, { ...t, fields: [{ name: 'Reply', from: 1 }, { name: 'Front', from: 0 }, { name: 'Extra' }], templates: [{ ...t.templates[1], from: 1 }] }); assert.equal(flds(), 'b\x1fa\x1f'); assert.equal(cards().length, 1); assert.equal(cards()[0].ord, 0); assert.equal(N.notetype(id).templates[0].qfmt, '{{Reply}}');
  D.undo(); assert.equal(flds(), 'a\x1fb'); assert.equal(cards().length, 2); assert.equal(N.notetype(id).fields.length, 2);
});
test('cloze and empty-note checks; deck delete and undo; rename moves children', () => {
  add(0, 0, { type: 'Cloze', fields: { Text: '{{c1::x}} {{c3::y}}' } }); assert.deepEqual(cards().map((c) => c.ord), [0, 2]); assert.throws(() => add('', 'x')); assert.throws(() => add(0, 0, { type: 'Cloze', fields: { Text: 'x' } })); assert.equal(D.get('SELECT count(*) c FROM notes').c, 1);
  const d = N.ensureDeck('A::B'); add('q', 'r', { did: d }); N.renameDeck(N.deckByName('A').id, 'Z::A'); assert.ok(N.deckByName('Z::A::B')); N.deleteDeck(N.deckByName('Z').id); assert.equal(cards().length, 2); D.undo(); assert.equal(cards().length, 3); assert.ok(N.deckByName('Z::A::B'));
});
test('find and replace, tags, set due', () => {
  const n = add('colour', 'x', { tags: 'a' }); assert.equal(N.findReplace([n], { find: 'colour', replace: 'color$&' }), 1); assert.match(D.get('SELECT flds f FROM notes').f, /^color\$&/); const id = cards()[0].id; N.cardOp([id], 'addTags', 'b c'); N.cardOp([id], 'removeTags', 'a'); assert.equal(D.get('SELECT tags t FROM notes').t, ' b c '); N.cardOp([id], 'setDue', '3'); assert.equal(cards()[0].due, D.today() + 3); assert.equal(findCards('prop:due=3').length, 1); N.cardOp([id], 'forget'); assert.equal(cards()[0].state, 0);
});
test('text import: headers, quoting, updating, export round trip', () => {
  const o = { ntid: nt('Basic'), did: 1, map: { Front: 0, Back: 1 } }; assert.deepEqual(A.importText('a,"b, ""q"""\nc,<i>d</i>', o), { added: 2, updated: 0, skipped: 0 }); assert.equal(D.get("SELECT flds f FROM notes WHERE first='a'").f, 'a\x1fb, "q"'); assert.match(D.get("SELECT flds f FROM notes WHERE first='c'").f, /&lt;i&gt;/);
  assert.equal(A.importText('a,new', o).updated, 1); const t = A.exportText(null); fresh(); const p = A.parseText(t); const r = A.importText(t, { ...p, html: true, ntid: nt('Basic'), did: 1 }); assert.equal(r.added, 2); assert.equal(D.get("SELECT flds f FROM notes WHERE first='a'").f, 'a\x1fnew');
});
test('reminder is sent once, retried after failure, and dropped devices are forgotten', async () => {
  add('a', 'b'); D.run("INSERT INTO push_subs VALUES('e','{}','x',0)"); const got = []; let fail = true; const orig = sender.send; sender.send = async (s, b) => { if (fail) throw new Error('offline'); got.push(JSON.parse(b)); };
  try { clock.t += 6 * 3600000; await tick(); fail = false; await tick(); await tick(); assert.equal(got.length, 1); assert.equal(got[0].title, 'Your first spark is waiting'); Q.answer(Q.next(1).card.id, 3, 1); days(1); await tick(); assert.match(got[1].title + got[1].body, /1-day|day 2/i); clock.t += 3 * 3600000; await tick(); assert.match(got[2].title + got[2].body, /1-day|1 days|day 2/i); sender.send = async () => { throw Object.assign(new Error('gone'), { statusCode: 410 }); }; days(1); clock.t -= 2 * 3600000; await tick(); assert.equal(D.all('SELECT * FROM push_subs').length, 0); } finally { sender.send = orig; }
});
test('stats add up', () => { add('a', 'b'); Q.answer(Q.next(1).card.id, 4, 5000); const s = stats(null, 30); assert.equal(s.reviewedToday, 1); assert.equal(s.msToday, 5000); assert.equal(s.states.young, 1); assert.equal(s.known, 1); });

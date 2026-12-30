// Bugs found in a review of the whole app. Each test is one that used to fail.
import test, { beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import * as D from '../server/db.js'; import * as N from '../server/notes.js'; import * as Q from '../server/queue.js'; import * as A from '../server/anki.js'; import * as L from '../server/link.js'; import * as F from '../server/search.js'; import { createApp } from '../server/app.js';
import { clock } from '../server/time.js'; import { fresh, nt, mins, T0 } from './helpers.js'; import { google, URL_ } from './google.js';
let g; const at = {};
beforeEach(() => { clock.t = T0; clock.now = () => clock.t; g = google(); L.net.fetch = (...a) => g.fetch(...a); });
const add = (Front, did = 1, Back = 'b') => N.addNote({ ntid: nt('Basic'), did, fields: { Front, Back } });
const count = (t) => D.get(`SELECT count(*) c FROM ${t}`).c; const homes = () => D.all('SELECT d.name FROM cards c JOIN decks d ON d.id=c.did ORDER BY c.id').map((r) => r.name);
const use = (n) => { D.close(); D.open(at[n]); }; const values = (id) => { const n = D.get('SELECT * FROM notes WHERE id=?', id); return { ...N.fieldMap(N.notetype(n.ntid), n.flds) }; };
const sync = async (...l) => { for (const x of l) { use(x); mins(1); await L.sync(); } };
async function pair() { at.a = fresh(); const id = add('question', 1, 'answer'); await L.connect(URL_); const code = L.code(); at.b = fresh({}, 65432); clock.now = () => clock.t; mins(1); await L.connect(code); await sync('a', 'b', 'a'); return id; }
const swap = () => { const b = N.notetype(nt('Basic')); N.updateNotetype(b.id, { ...b, fields: [{ ...b.fields[1], from: 1 }, { ...b.fields[0], from: 0 }] }); };

/* ---- Note types ---- */
test('replacing the only card template keeps the notes, in their decks', () => {
  fresh(); add('one', N.ensureDeck('Law')); const b = N.notetype(nt('Basic')); N.updateNotetype(b.id, { ...b, templates: [{ ...b.templates[0], name: 'Card 2' }] });
  assert.equal(count('notes'), 1); assert.deepEqual(homes(), ['Law']);
});
test('a note the new template can’t show still keeps its text', () => {
  fresh(); add('one', N.ensureDeck('Law'), ''); const b = N.notetype(nt('Basic')); N.updateNotetype(b.id, { ...b, templates: [{ name: 'Card 2', qfmt: '{{Back}}', afmt: '{{Front}}' }] });
  assert.equal(count('notes'), 1); assert.deepEqual(homes(), ['Law']); assert.equal(N.emptyCards().length, 1);
});
test('changing a note’s type leaves it in its deck', () => {
  fresh(); const id = N.addNote({ ntid: nt('Cloze'), did: N.ensureDeck('Law::Torts'), fields: { Text: 'x {{c2::y}}' } }); N.changeNotetype([id], nt('Basic'), [0, 1], null); assert.deepEqual(homes(), ['Law::Torts']);
});
test('field names Anki allows are allowed here', () => {
  fresh(); const make = (name) => N.createNotetype({ name: 'X', fields: [{ name }], templates: [{ name: 'c', qfmt: `{{${name}}}`, afmt: '' }] });
  for (const n of ['Singular/Plural', 'Card #', 'x^2']) { const id = make(n); assert.ok(N.addNote({ ntid: id, did: 1, fields: { [n]: 'hi' } })); assert.match(Q.cardView(D.get('SELECT max(id) id FROM cards').id).question, /hi/); }
  for (const n of ['#x', '/x', '^x', 'a:b', 'a{b']) assert.throws(() => make(n), /Field names/);
});

/* ---- Text and media ---- */
test('text import: only a line that really starts with # is a comment', () => {
  assert.deepEqual(A.parseText('# note, to "self"\n"#1 rule",answer\nplain,b\n#end', 'comma').rows, [['#1 rule', 'answer'], ['plain', 'b']]);
  fresh(); add('x'); D.run("UPDATE notes SET guid='#abc'"); const p = A.parseText(A.exportText(null)); assert.equal(p.rows.length, 1); assert.equal(p.rows[0][0], '#abc');
});
test('pictures added while editing HTML count as used', () => {
  fresh(); const id = add('<img src="/media/my%20photo.jpg"> <img src=\'/media/b.png\'>'); assert.equal(values(id).Front, '<img src="my photo.jpg"> <img src=\'b.png\'>');
  assert.ok(A.mediaRefs('<img src="/media/my%20photo.jpg">').has('my photo.jpg')); // notes saved before the fix
});

/* ---- Decks ---- */
test('a custom study deck never takes over a normal deck', () => {
  fresh(); const law = N.ensureDeck('Law'); add('one', law); const r = Q.createFiltered(' Law ', { search: '' }); assert.notEqual(r.id, law); assert.equal(D.get('SELECT filtered f FROM decks WHERE id=?', law).f, null); assert.equal(D.get('SELECT name n FROM decks WHERE id=?', r.id).n, 'Law 2');
});
test('decks can’t be moved into a custom study deck', () => {
  fresh(); add('one'); Q.createFiltered('Cram', { search: '' }); const d = N.ensureDeck('Law'); N.ensureDeck('Law::Torts');
  for (const n of ['Cram::Law', 'Cram::x::Law']) assert.throws(() => N.renameDeck(d, n), /custom study deck/); assert.ok(N.deckByName('Law::Torts'));
});
test('custom study stays in its own deck when names look alike', () => {
  fresh(); const names = ['Week_1', 'Week*', 'a\\b', '50%', 'A: B']; const ids = names.map((n, i) => { const d = N.ensureDeck(n); add(`card ${i}`, d); return d; }); add('other', N.ensureDeck('Week 1')); add('other 2', N.ensureDeck('50 x'));
  names.forEach((n, i) => { assert.equal(F.findCards(F.deckQuery(n)).length, 1, n); const r = Q.customStudy(ids[i], { kind: 'cram', amount: 50 }); assert.equal(r.count, 1, n); assert.equal(D.get('SELECT odid o FROM cards WHERE did=?', r.id).o, ids[i], n); N.emptyFiltered(r.id); });
});

/* ---- Streak ---- */
test('clearing away the last card due counts the day, and undo takes it back', () => {
  for (const f of [(id) => N.cardOp([id], 'suspend'), (id) => N.cardOp([id], 'bury'), (id) => N.deleteCards([id])]) {
    fresh({ goal: 10 }); add('one'); add('two'); const [a, b] = D.all('SELECT id FROM cards ORDER BY id').map((r) => r.id); assert.equal(Q.answer(a, 4, 1000).streak, null); assert.equal(count('streak_days'), 0); f(b); assert.equal(count('streak_days'), 1); D.undo(); assert.equal(count('streak_days'), 0);
  }
});
test('without a review, suspending cards doesn’t count', () => { fresh(); add('one'); N.cardOp([D.get('SELECT id FROM cards').id], 'suspend'); assert.equal(count('streak_days'), 0); });

/* ---- Sync ---- */
test('an upload cut short is sent again after a restart', async () => {
  await pair(); use('a'); mins(5); add('late'); let cut; const started = new Promise((r) => { g.pause = async (x) => { if (x === 'push') { g.pause = null; r(); await new Promise((_, no) => { cut = no; }); } }; });
  const running = L.sync().catch(() => {}); await started; use('a'); const again = D.isDirty(); cut(new Error('stopped')); await running; assert.equal(again, true);
});
test('reordering fields on one device and editing on another keeps text in its field', async () => {
  const id = await pair(); use('a'); mins(5); swap(); await L.sync(); use('b'); mins(5); N.updateNote(id, { fields: { Back: 'edited' } }); await sync('b', 'a'); for (const x of ['a', 'b']) { use(x); assert.deepEqual(values(id), { Back: 'edited', Front: 'question' }, x); }
  assert.equal(D.get('SELECT first f FROM notes WHERE id=?', id).f, 'edited');
});
test('the same when the reordering device is the one that merges', async () => {
  const id = await pair(); use('b'); mins(5); N.updateNote(id, { fields: { Back: 'edited' } }); use('a'); mins(-3); swap(); mins(6); await sync('b', 'a', 'b'); for (const x of ['a', 'b']) { use(x); assert.deepEqual(values(id), { Back: 'edited', Front: 'question' }, x); }
});
test('fields renamed, added and removed elsewhere keep offline edits', async () => {
  const id = await pair(); use('a'); mins(5); const b = N.notetype(nt('Basic')); N.updateNotetype(b.id, { ...b, fields: [{ name: 'Extra' }, { ...b.fields[0], from: 0 }, { ...b.fields[1], from: 1 }] }); await L.sync();
  use('b'); mins(5); N.updateNote(id, { fields: { Back: 'edited' } }); await sync('b', 'a'); assert.deepEqual(values(id), { Extra: '', Front: 'question', Back: 'edited' });
  const c = N.notetype(nt('Basic')); mins(5); N.updateNotetype(c.id, { ...c, fields: [{ name: 'Prompt', from: 1 }, { ...c.fields[2], from: 2 }].map((f, i) => ({ ...f, from: i + 1 })) }); await L.sync();
  use('b'); mins(5); N.updateNote(id, { fields: { Front: 'q2' } }); await sync('b', 'a'); assert.deepEqual(values(id), { Prompt: 'q2', Back: 'edited' });
});
test('a deck already stuck inside a custom study deck no longer stops sync', async () => {
  await pair(); use('a'); mins(5); add('mine', N.ensureDeck('Law')); Q.createFiltered('Cram', { search: 'question' }); N.ensureDeck('Law::Torts'); D.run("UPDATE decks SET name='Cram::'||name WHERE name LIKE 'Law%'"); await L.sync(); use('b'); mins(5); add('b note'); await sync('b', 'a', 'b');
  for (const x of ['a', 'b']) { use(x); assert.ok(N.deckByName('Cram::Law::Torts'), x); assert.equal(N.deckByName('Cram').filtered, null, x); assert.equal(D.get('SELECT count(*) c FROM decks WHERE filtered IS NOT NULL').c, 1, x); assert.equal(count('notes'), 3, x); }
});

/* ---- Signing in ---- */
test('wrong passwords from elsewhere don’t lock the owner out', async () => {
  fresh(); const s = createApp().listen(0); await new Promise((r) => s.once('listening', r));
  const login = (ip) => fetch(`http://127.0.0.1:${s.address().port}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: '{"password":"no"}' }).then((r) => r.status);
  try { for (let i = 0; i < 15; i++) assert.equal(await login('10.0.0.1'), 401); assert.equal(await login('10.0.0.1'), 429); assert.equal(await login('10.0.0.2'), 401); } finally { s.close(); s.closeAllConnections(); }
});

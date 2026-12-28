import test, { beforeEach } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import * as D from '../server/db.js'; import * as L from '../server/link.js'; import * as N from '../server/notes.js'; import * as Q from '../server/queue.js'; import * as A from '../server/anki.js'; import '../server/app.js';
import { fresh, nt, mins, days, T0 } from './helpers.js'; import { clock } from '../server/time.js'; import { google, URL_ } from './google.js';
let g, code; const at = {}; const use = (n) => { D.close(); D.open(at[n]); }; const add = (f, did = 1, b = 'x') => N.addNote({ ntid: nt('Basic'), did, fields: { Front: f, Back: b } }); const names = () => D.all('SELECT sfld s FROM notes ORDER BY sfld').map((r) => r.s); const rate = (nid, r = 3) => Q.answer(D.get('SELECT id FROM cards WHERE nid=?', nid).id, r, 5000); const hub = async (...l) => { for (const x of l) { use(x); mins(1); await L.sync(); } };
const same = async () => { const dump = () => JSON.stringify(Object.entries(D.SYNC_TABLES).map(([t, k]) => D.all(`SELECT * FROM ${t} ORDER BY ${k}`))) + JSON.stringify(D.settings()); await hub('a', 'b', 'a', 'b'); use('a'); const x = dump(); use('b'); assert.equal(dump(), x); };
async function pair() { at.a = fresh(); add('one'); await L.connect(URL_); code = L.code(); at.b = fresh({ goal: 9 }, 65432); mins(1); await L.connect(code); }
beforeEach(() => { clock.t = T0; g = google(); L.net.fetch = (...a) => g.fetch(...a); });
const quiet = () => { clock.now = () => clock.t; };

test('a second device gets everything, and keeps the first one’s settings', async () => {
  await pair(); quiet(); assert.deepEqual(names(), ['one']); assert.equal(D.settings().goal, 1); assert.equal(D.get("SELECT count(*) c FROM notetypes WHERE name LIKE 'Basic%'").c, 4); assert.equal(D.get('SELECT count(*) c FROM decks').c, 1); await same();
});
test('changes on both devices are combined', async () => {
  await pair(); use('a'); const n1 = D.get('SELECT id FROM notes').id; mins(5); const da = N.ensureDeck('Law::Tort'); add('from a', da); rate(n1);
  use('b'); mins(5); const dbb = N.ensureDeck('law::tort'); add('from b', dbb); N.updateNote(n1, { fields: { Back: 'better' } }); await hub('a', 'b', 'a');
  assert.deepEqual(names(), ['from a', 'from b', 'one']); assert.equal(D.get("SELECT count(*) c FROM decks WHERE name LIKE 'law%'").c, 2); assert.match(D.get('SELECT flds f FROM notes WHERE id=?', n1).f, /better/); assert.equal(D.get('SELECT reps r FROM cards WHERE nid=?', n1).r, 1); assert.equal(Q.streakInfo().current, 1); await same();
});
test('deleting, undoing, and clashes between deleting and using', async () => {
  await pair(); use('a'); const x = add('x'), y = add('y'); await hub('a', 'b'); assert.equal(names().length, 3);
  use('b'); mins(1); N.deleteNotes([x]); await L.sync(); mins(1); D.undo(); assert.equal(names().length, 3); await L.sync(); use('a'); await L.sync(); assert.deepEqual(names(), ['one', 'x', 'y']); use('b'); mins(1); N.deleteNotes([x]); await hub('b', 'a'); assert.deepEqual(names(), ['one', 'y']); use('b'); mins(1); add('x');  await hub('b', 'a'); assert.deepEqual(names(), ['one', 'x', 'y']);
  mins(1); const d = N.ensureDeck('Shared'); await hub('a', 'b'); use('a'); mins(1); N.deleteDeck(d); use('b'); mins(1); add('late', d); N.deleteNotes([y]); await hub('a', 'b', 'a'); assert.ok(names().includes('late')); assert.ok(!names().includes('y')); assert.equal(D.get('SELECT count(*) c FROM cards WHERE did NOT IN (SELECT id FROM decks)').c, 0); await same();
});
test('streaks add up across devices, and reviews split between them count', async () => {
  await pair(); use('a'); D.setRaw('app', { ...D.settings(), goal: 4 }); for (let i = 0; i < 8; i++) add(`c${i}`); await hub('a', 'b'); const ns = D.all('SELECT id FROM notes').map((r) => r.id);
  use('a'); rate(ns[0]); mins(1); rate(ns[1]); use('b'); mins(1); rate(ns[2]); mins(1); rate(ns[3]); assert.equal(Q.streakInfo().doneToday, false); await hub('a', 'b', 'a'); assert.equal(Q.streakInfo().doneToday, true); assert.equal(Q.streakInfo().todayCount, 4); await same();
});
test('two copies that already had cards are joined without duplicates', async () => {
  at.a = fresh(); add('one'); const d = N.ensureDeck('French'); add('bonjour', d); const guid = D.get("SELECT guid g FROM notes WHERE sfld='bonjour'").g; await L.connect(URL_); code = L.code();
  at.b = fresh({}, 65432); mins(3); N.ensureDeck('Zzz'); mins(1); const d2 = N.ensureDeck('French'); const z = add('bonjour', d2); D.run('UPDATE notes SET guid=? WHERE id=?', guid, z); rate(z); mins(12); rate(z); add('two', d2); D.run("UPDATE notetypes SET fields=? WHERE name='Cloze'", JSON.stringify([{ name: 'Text' }, { name: 'Other' }])); await L.connect(code);
  assert.deepEqual(names(), ['bonjour', 'one', 'two']); assert.equal(D.get("SELECT count(*) c FROM decks WHERE name='French'").c, 1); assert.equal(D.get("SELECT reps r FROM cards c JOIN notes n ON n.id=c.nid WHERE sfld='bonjour'").r, 2); assert.equal(D.get('SELECT count(*) c FROM revlog WHERE cid IN (SELECT id FROM cards)').c, 2); assert.equal(D.get("SELECT count(*) c FROM notetypes WHERE name LIKE 'Cloze%'").c, 2); assert.ok(fs.readdirSync(path.join(at.b, 'backups')).some((f) => f.startsWith('before-'))); await same();
});
test('deck renames that swap names merge cleanly', async () => {
  await pair(); use('a'); const p = N.ensureDeck('P'); mins(1); const q = N.ensureDeck('Q'); await hub('a', 'b'); use('b'); mins(1); N.renameDeck(p, 'tmp'); N.renameDeck(q, 'P'); N.renameDeck(p, 'Q'); await hub('b', 'a'); assert.equal(D.get('SELECT name n FROM decks WHERE id=?', p).n, 'Q'); assert.equal(D.get('SELECT name n FROM decks WHERE id=?', q).n, 'P'); await same();
});
test('two devices pushing at once: the slower one merges and tries again', async () => {
  await pair(); use('a'); await L.sync(); use('b'); mins(1); add('bbb'); let hit = 0; g.pause = async (a) => { if (a === 'push' && !hit++) g.props.rev = String(+g.props.rev + 1); }; await L.sync(); assert.equal(g.calls.filter((c) => c === 'push').length >= 2, true); assert.equal(D.isDirty(), false); assert.ok(names().includes('bbb'));
});
test('edits made while an upload is under way are not forgotten', async () => { await pair(); add('early'); g.pause = async (a) => { if (a === 'push') { g.pause = null; add('during'); } }; await L.sync(); assert.equal(D.isDirty(), true); await hub('b', 'a'); assert.ok(names().includes('during')); });
test('offline: nothing is lost, and the problem is shown', async () => { await pair(); add('off'); g.down = true; await assert.rejects(L.sync(), /reach Google/); assert.match(L.view().error, /reach Google/); assert.equal(D.isDirty(), true); assert.equal(L.due(), false); g.down = false; mins(11); assert.equal(L.due(), true); await L.sync(); assert.equal(L.view().error, null); });
test('damaged copies in Drive are refused', async () => { await pair(); use('a'); add('zz'); await L.sync(); for (const f of g.items.values()) if (/^data-/.test(f.name)) f.data = Buffer.from('AAAA'); use('b'); await assert.rejects(L.sync(), /damaged/); assert.deepEqual(names(), ['one']); });
test('photos and sound travel too, and daily backups are kept', async () => {
  await pair(); use('a'); const m = A.saveMedia('map.png', Buffer.from('picture')); add(`<img src="${m}">`); await hub('a', 'b'); assert.equal(fs.readFileSync(path.join(D.mediaDir(), 'map.png'), 'utf8'), 'picture');
  assert.equal((await L.backups()).length, 1); for (let i = 0; i < 20; i++) { days(1); await L.sync(); } const l = await L.backups(); assert.equal(l.length, 14); assert.match(l[0].name, /^Stoke backup 2026-01-30\.zip$/); assert.ok((await L.fetchBackup(l[0].id)).subarray(0, 2).equals(Buffer.from('PK')));
});
test('a restored backup becomes the truth on every device', async () => { await pair(); add('new on b'); await hub('b', 'a'); use('a'); D.run("DELETE FROM notes WHERE sfld='new on b'"); D.run('DELETE FROM cards WHERE nid NOT IN (SELECT id FROM notes)'); D.run('DELETE FROM sync_log'); L.restored(); await hub('a', 'b'); assert.deepEqual(names(), ['one']); await same(); });
test('emails: right time, once, not after studying, and still when this app is off', async () => {
  await pair(); use('a'); assert.deepEqual(g.triggers, ['sendReminders']); assert.equal(g.mail.length, 0); const id = D.get('SELECT id FROM notes').id; rate(id); await L.sync(); const tick = (h) => { const end = clock.t + h * 36e5; while (clock.t < end) { mins(15); g.run('sendReminders'); } };
  tick(16); assert.equal(g.mail.length, 0); tick(24); assert.equal(g.mail.length, 2); assert.equal(g.mail[0].to, 'me@example.com'); assert.match(g.mail[1].subject + g.mail[1].body, /1-day|tonight|tomorrow|day 2/i); tick(24 * 40); const n = g.mail.length; assert.ok(n > 6 && n <= 14, String(n)); assert.match(g.mail.at(-1).subject, /don’t seem to be helping/); tick(24 * 10); assert.equal(g.mail.length, n);
});
test('switching emails off reaches Google', async () => { await pair(); use('a'); D.setRaw('app', { ...D.settings(), emailReminder: false, emailWarn: false }); assert.equal(D.isDirty(), true); await L.sync(); for (let i = 0; i < 200; i++) { mins(15); g.run('sendReminders'); } assert.equal(g.mail.length, 0); });
test('access: only the first device can claim the script; others need the code', async () => {
  await pair(); fresh(); await assert.rejects(L.connect(URL_), { status: 409 }); assert.equal(L.linked(), false); for (const u of ['http://script.google.com/macros/s/x/exec', 'https://evil.example/macros/s/x/exec', 'https://script.google.com@evil.example/macros/s/x/exec', 'stoke1.zzz', '']) await assert.rejects(L.connect(u), { status: 400 });
  use('a'); await L.disconnect(); assert.equal(L.linked(), false); await L.connect(URL_); assert.equal(L.view().email, 'me@example.com');
});
test('private things never reach Drive', async () => {
  await pair(); D.setRaw('ai', { key: 'SECRETKEY123' }); D.setRaw('password', 'PWHASH123'); add('pp'); await L.sync(); const { gunzipSync } = await import('node:zlib'); const { unzipSync } = await import('fflate'); let seen = 0;
  for (const f of g.items.values()) { if (/^data-/.test(f.name || '')) { const s = gunzipSync(Buffer.from(f.data.toString(), 'base64')).toString('latin1'); assert.ok(!/SECRETKEY123|PWHASH123/.test(s)); seen++; } if (/zip$/.test(f.name || '')) { const s = Buffer.from(unzipSync(f.data)['stoke.db']).toString('latin1'); assert.ok(!/SECRETKEY123|PWHASH123|script\.google/.test(s)); seen++; } } assert.ok(seen >= 2);
});
test('big libraries: 8 MB pieces are put back together', async () => { await pair(); D.tx(() => { const c = Buffer.alloc(900000); for (let i = 0; i < 12; i++) { for (let j = 0; j < c.length; j++) c[j] = Math.random() * 256; add(`big${i}`, 1, c.toString('hex')); } }); await L.sync(); assert.ok([...g.items.values()].some((f) => /^data-.-1$/.test(f.name || ''))); use('a'); await L.sync(); assert.equal(names().length, 13); });

import test, { beforeEach } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import * as D from '../server/db.js'; import * as L from '../server/link.js'; import * as G from '../server/gdrive.js'; import * as N from '../server/notes.js'; import * as Q from '../server/queue.js'; import * as A from '../server/anki.js'; import { backupZip } from '../server/app.js'; import { fresh, nt, mins, days, T0 } from './helpers.js'; import { clock } from '../server/time.js'; import { drive, CLIENT } from './gdrive.js';
let g, code; const at = {}; const use = (n) => { D.close(); D.open(at[n]); }; const add = (f, did = 1) => N.addNote({ ntid: nt('Basic'), did, fields: { Front: f, Back: 'x' } }); const names = () => D.all('SELECT sfld s FROM notes ORDER BY sfld').map((r) => r.s); const hub = async (...l) => { for (const x of l) { use(x); mins(1); await L.sync(); } }; const copies = () => g.named(/^copy-/);
const dump = () => JSON.stringify(Object.entries(D.SYNC_TABLES).map(([t, k]) => D.all(`SELECT * FROM ${t} ORDER BY ${k}`))) + JSON.stringify(D.settings()); const same = async () => { await hub('a', 'b', 'a', 'b'); use('a'); const x = dump(); use('b'); assert.equal(dump(), x); };
beforeEach(() => { clock.t = T0; g = drive(); G.forget(); G.cancel(); G.net.fetch = (...a) => g.fetch(...a); G.net.wait = async (ms) => { clock.t += ms; }; });
const signIn = async () => { await G.setClient(CLIENT); g.polls = ['authorization_pending', 'slow_down', 'authorization_pending', 'ok']; const p = await L.signIn(); assert.deepEqual([p.state, p.code, p.url], ['waiting', 'ABCD-EFGH', 'https://www.google.com/device']); await G.finished(); return G.progress(); };
async function pair() { at.a = fresh(); add('one'); assert.equal((await signIn()).state, 'done'); code = L.code(); at.b = fresh({ goal: 9 }, 65432); mins(1); await L.connect(code); clock.now = () => clock.t; }

test('signing in connects, and a second device joins with the code', async () => {
  await pair(); assert.match(code, /^stoke2\./); assert.deepEqual(names(), ['one']); assert.equal(D.settings().goal, 1); const v = L.view(); assert.equal(v.email, 'me@example.com'); assert.equal(v.emails, false); assert.ok(!JSON.stringify(v).includes('RT') && !JSON.stringify(v).includes(CLIENT.secret)); assert.equal(g.named(/^Stoke$/).length, 1); await same();
});
test('sign-in problems are explained, and nothing is connected', async () => {
  fresh(); assert.equal(L.view().signIn, !!G.client()); await assert.rejects(G.setClient({ id: 'nope', secret: 'xxxxxxxxxxxx' }), /doesn’t look right/); await assert.rejects(G.setClient({ id: '9-z.apps.googleusercontent.com', secret: 'xxxxxxxxxxxx' }), /doesn’t accept/); await assert.rejects(G.setClient({ ...CLIENT, secret: 'GOCSPX-wrong-one' }), /doesn’t match/); await G.setClient(CLIENT); assert.equal(L.view().signIn, true);
  for (const [poll, re] of [['access_denied', /cancelled/], ['expired_token', /expired/]]) { g.polls = [poll]; await L.signIn(); await G.finished(); assert.equal(G.progress().state, 'error'); assert.match(G.progress().error, re); assert.equal(L.linked(), false); }
  g.scope = 'openid'; g.polls = ['ok']; await L.signIn(); await G.finished(); assert.match(G.progress().error, /tick that box/); assert.equal(L.linked(), false); g.polls = []; await L.signIn(); await G.finished(); assert.match(G.progress().error, /expired/);
});
test('changes on both devices are combined, and old copies are cleared away', async () => {
  await pair(); for (let i = 0; i < 5; i++) { use('a'); mins(1); add(`a${i}`); use('b'); mins(1); add(`b${i}`); await hub('a', 'b'); } await same(); assert.equal(names().length, 11); assert.ok(copies().length <= 3, `${copies().length} copies`);
});
test('two devices saving at the same moment lose nothing', async () => {
  await pair(); await hub('a', 'b', 'a'); add('mine'); let once = 0;
  // The other device's copy lands just before ours finishes.
  g.pause = async (k, u, o) => { if (k === 'POST /upload/drive/v3/files' && /copy-/.test(o.body.toString('latin1', 0, 400)) && !once++) { const top = copies().sort((x, y) => y.appProperties.rev - x.appProperties.rev)[0]; g.files.set('id0000', { ...top, id: 'id0000', name: 'copy-x', createdTime: new Date(clock.t - 1).toISOString(), appProperties: { ...top.appProperties, rev: String(+top.appProperties.rev + 1) } }); } };
  await L.sync(); g.pause = null; assert.equal(once, 1 + 1); assert.equal(D.isDirty(), false); use('b'); mins(1); await L.sync(); assert.ok(names().includes('mine')); await same();
});
test('even if Google lists files late, the overlooked copy is sent again', async () => {
  await pair(); await hub('a', 'b', 'a'); add('from a'); g.hide = (f) => f.id === 'id0000'; const top = copies().sort((x, y) => y.appProperties.rev - x.appProperties.rev)[0]; g.files.set('id0000', { ...top, id: 'id0000', createdTime: new Date(clock.t - 1).toISOString(), appProperties: { ...top.appProperties, rev: String(+top.appProperties.rev + 1) } });
  await L.sync(); g.hide = null; use('b'); mins(1); await L.sync(); assert.ok(!names().includes('from a')); use('a'); mins(1); await L.sync(); use('b'); mins(1); await L.sync(); assert.ok(names().includes('from a')); await same();
});
test('busy, offline, full, expired and signed-out are all handled', async () => {
  await pair(); add('x'); let n = 0; g.fail = () => (n++ < 3 ? [503, 'backendError'] : null); await L.sync(); g.fail = (k) => (/upload/.test(k) ? [403, 'storageQuotaExceeded'] : null); add('y'); await assert.rejects(L.sync(), /Drive is full/); assert.equal(D.isDirty(), true); g.fail = null; g.access.clear(); await L.sync(); assert.equal(D.isDirty(), false);
  add('z'); g.down = true; await assert.rejects(L.sync(), /reach Google/); g.down = false; g.damage = true; await assert.rejects(L.sync(), /damaged on the way/); await L.sync(); g.revoked = true; g.access.clear(); G.forget(); await assert.rejects(L.sync(), /signed Stoke out/); assert.match(L.view().error, /signed Stoke out/); assert.ok(names().includes('z')); await L.disconnect(); assert.equal(L.linked(), false); assert.equal(names().length, 4);
});
test('a damaged copy is refused; deleted folders are made again', async () => {
  await pair(); use('a'); add('zz'); await L.sync(); for (const f of copies()) f.data = Buffer.from('junk'); use('b'); await assert.rejects(L.sync(), /damaged/); assert.deepEqual(names(), ['one']);
  g.wipe(g.named(/^Stoke$/)[0].id); assert.equal(g.files.size, 0); use('a'); mins(1); add('after'); await L.sync(); use('b'); mins(1); await L.sync(); assert.deepEqual(names(), ['after', 'one', 'zz']); await same();
});
test('pictures, large files, daily backups and restoring', async () => {
  L.hooks.zip = () => backupZip({ media: false }); await pair(); use('a'); const big = crypto.randomBytes(5e6); const pic = A.saveMedia('it’s a pic.jpg', big); N.addNote({ ntid: nt('Basic'), did: 1, fields: { Front: `<img src="${pic}">`, Back: 'b' } }); mins(1); await L.sync(); use('b'); mins(1); await L.sync(); assert.ok(fs.readFileSync(path.join(at.b, 'media', pic)).equals(big));
  use('a'); g.page = 3; for (let i = 0; i < 17; i++) { days(1); await L.sync(); } const l = await L.backups(); assert.equal(l.length, 14); assert.ok(l[0].at > l[13].at); assert.match(l[0].name, /^Stoke backup \d{4}-\d\d-\d\d\.zip$/); assert.equal((await L.fetchBackup(l[0].id)).subarray(0, 2).toString(), 'PK'); await assert.rejects(L.fetchBackup(copies()[0].id), /no longer/);
  N.deleteNotes(D.all('SELECT id FROM notes').map((x) => x.id)); add('only'); L.restored(); mins(1); await L.sync(); use('b'); mins(1); await L.sync(); assert.deepEqual(names(), ['only']); await same();
});
test('random edits, syncs and collisions on two devices always end the same', async () => {
  await pair(); await hub('a', 'b'); let s = 12345; const r = (n) => (s = (Math.imul(s, 1103515245) + 12345) >>> 0, (s >>> 8) % n); let total = 0;
  for (let i = 0; i < 120; i++) { use(r(2) ? 'a' : 'b'); mins(1 + r(3)); const ids = D.all('SELECT id FROM notes').map((x) => x.id); const k = r(10); if (k < 3) { add(`n${i}`); total++; } else if (k < 4 && ids.length > 3) N.deleteNotes([ids[r(ids.length)]]); else if (k < 6 && ids.length) N.updateNote(ids[r(ids.length)], { fields: { Back: `e${i}` } }); else if (k < 8 && ids.length) { const c = D.get('SELECT id FROM cards WHERE nid=?', ids[r(ids.length)]); if (c) Q.answer(c.id, 1 + r(4), 1000); } else { if (r(4) === 0) { let hit = 0; g.fail = () => (hit++ === r(6) ? [500, 'backendError'] : null); } await L.sync().catch(() => {}); g.fail = null; } }
  assert.ok(total > 20); await same(); assert.equal(D.all('PRAGMA integrity_check')[0].integrity_check, 'ok');
});
test('only Stoke’s cards go to Drive: no passwords, keys or sign-ins', async () => { await pair(); D.setRaw('ai', { key: 'AIKEY123' }); D.setRaw('password', 'PWHASH'); add('q'); mins(1); await L.sync(); const { gunzipSync } = await import('node:zlib'); for (const f of copies()) { const raw = gunzipSync(f.data).toString('latin1'); for (const x of ['AIKEY123', 'PWHASH', CLIENT.secret, '"RT"']) assert.ok(!raw.includes(x), x); } });

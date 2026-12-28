import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import { fresh, land, job } from './helpers.js'; import * as D from '../server/db.js'; import { createApp, initPassword, seedSamples } from '../server/app.js';

async function site(opts = {}) {
  const dir = fresh(); process.env.ADMIN_PASSWORD = 'correct horse'; initPassword(); const s = createApp(opts).listen(0); await new Promise((r) => s.once('listening', r)); const base = `http://localhost:${s.address().port}`; let cookie = '';
  const call = async (method, url, body, headers = {}) => { const raw = Buffer.isBuffer(body); const r = await fetch(base + url, { method, headers: { ...(body && !raw ? { 'content-type': 'application/json' } : {}), cookie, ...headers }, body: raw ? body : body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; const text = await r.text(); let json; try { json = JSON.parse(text); } catch { /* not JSON */ } return { status: r.status, text, json, headers: r.headers }; };
  return { dir, call, stop: () => { s.close(); s.closeAllConnections(); }, signIn: () => call('POST', '/api/login', { password: 'correct horse' }) };
}
const search = async (s, b) => { const r = await s.call('POST', '/api/search', b); return { ...r, lines: r.text.trim().split('\n').map((l) => JSON.parse(l)) }; };
const SIT = 'My client Zebediah was dismissed without notice after complaining about wages.';

test('a search streams its result and leaves no trace of the situation', async () => {
  const s = await site(); D.addCase(land); D.addCase(job); const logs = []; const orig = [console.log, console.error]; console.log = console.error = (...a) => logs.push(a.join(' '));
  const r = await search(s, { situation: SIT }); [console.log, console.error] = orig;
  assert.equal(r.lines.at(-1).result.matches[0].name, 'Test v Employer'); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.ok(!logs.join().includes('Zebediah'));
  for (const f of fs.readdirSync(s.dir)) assert.ok(!fs.readFileSync(path.join(s.dir, f)).includes('Zebediah'), f); s.stop();
});
test('short, huge and odd searches get plain answers', async () => { const s = await site(); for (const b of [{ situation: 'hi' }, {}, { situation: 'x'.repeat(30001) }, { situation: SIT, filters: { from: 'abc' } }, { situation: SIT, filters: { from: 2020, to: 2010 } }]) { const r = await search(s, b); assert.equal(r.status, 400); assert.ok(r.lines[0].error); } s.stop(); });
test('an AI failure is reported as a failure, not as no results', async () => { const s = await site({ ai: { understand: async () => { throw new Error('internal detail'); } } }); D.addCase(land); const r = await search(s, { situation: SIT }); const l = r.lines.at(-1); assert.ok(l.error); assert.ok(!l.error.includes('internal')); assert.equal(l.result, undefined); s.stop(); });
test('searches are limited per visitor and per day', async () => { let s = await site({ perHour: 2 }); await search(s, { situation: SIT }); await search(s, { situation: SIT }); assert.equal((await search(s, { situation: SIT })).status, 429); s.stop(); s = await site({ perDay: 1 }); await search(s, { situation: SIT }); assert.match((await search(s, { situation: SIT })).lines[0].error, /today/); s.stop(); });
test('the collection can only be changed after signing in', async () => {
  const s = await site(); const id = D.addCase(land);
  for (const [m, u, b] of [['GET', '/api/admin/cases'], ['POST', '/api/admin/cases', job], ['DELETE', `/api/admin/cases/${id}`], ['POST', '/api/admin/read?name=a.txt', Buffer.from('x')]]) assert.equal((await s.call(m, u, b)).status, 401, u);
  assert.equal((await s.call('POST', '/api/login', { password: 'no' })).status, 401); assert.equal((await s.signIn()).status, 200);
  const add = await s.call('POST', '/api/admin/cases', job); assert.equal(add.status, 200); assert.equal((await s.call('POST', '/api/admin/cases', job)).status, 409); assert.equal((await s.call('GET', '/api/admin/cases')).json.cases.length, 2);
  assert.equal((await s.call('GET', `/api/cases/${add.json.id}`)).json.passages.length, 2); assert.equal((await s.call('DELETE', `/api/admin/cases/${id}`)).status, 200); assert.equal((await s.call('GET', `/api/cases/${id}`)).status, 404);
  await s.call('POST', '/api/logout'); assert.equal((await s.call('GET', '/api/admin/cases')).status, 401); s.stop();
});
test('an uploaded file comes back as text with suggested details, and still does if the AI fails', async () => {
  let s = await site({ ai: { details: async () => ({ name: 'A v B', citation: '[2020] X 1', court: 'High Court', date: 'last May', topics: 'land' }) } }); await s.signIn(); const file = Buffer.from('1. This is a judgment about land and it is long enough to read.');
  let r = await s.call('POST', '/api/admin/read?name=a.txt', file); assert.equal(r.json.draft.name, 'A v B'); assert.equal(r.json.draft.date, ''); assert.match(r.json.text, /about land/); s.stop();
  s = await site({ ai: { details: async () => { throw new Error('x'); } } }); await s.signIn(); r = await s.call('POST', '/api/admin/read?name=a.txt', file); assert.equal(r.status, 200); assert.equal(r.json.draft.name, ''); s.stop();
});
test('repeated wrong passwords are slowed down', async () => { const s = await site(); for (let i = 0; i < 10; i++) await s.call('POST', '/api/login', { password: 'no' }); assert.equal((await s.signIn()).status, 429); s.stop(); });
test('other websites can’t submit to this one', async () => { const s = await site(); assert.equal((await s.call('POST', '/api/search', { situation: SIT }, { origin: 'https://evil.example' })).status, 403); s.stop(); });
test('samples load once, are marked, and don’t come back after being removed', async () => { const s = await site(); seedSamples(); const all = D.listCases(); assert.ok(all.length >= 5); assert.ok(all.every((c) => c.sample && /^SAMPLE/.test(c.citation))); all.forEach((c) => D.deleteCase(c.id)); seedSamples(); assert.equal(D.listCases().length, 0); s.stop(); });
test('an upload with no paragraph numbers says so', async () => { const s = await site(); await s.signIn(); assert.match((await s.call('POST', '/api/admin/read?name=a.txt', Buffer.from('The claim about the land is dismissed with costs to the defendant.'))).json.note, /No paragraph numbers/); assert.equal((await s.call('POST', '/api/admin/read?name=a.txt', Buffer.from('1. The claim about the land is dismissed with costs to the defendant.'))).json.note, ''); s.stop(); });

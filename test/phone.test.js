import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
const wait = async (f, ms = 8000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 40)); } };
test('running inside the Android app', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stoke-phone-')); const port = 20000 + Math.floor(Math.random() * 20000); const U = `http://127.0.0.1:${port}`; const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, APP_PASSWORD: '', DATA_DIR: dir, HOST: '127.0.0.1', PORT: port, STOKE_APP: 'secret-token' } });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); const exit = new Promise((r) => p.on('exit', r)); const said = () => [...out.matchAll(/^@stoke (.*)$/gm)].map((m) => JSON.parse(m[1])); const tell = (o) => p.stdin.write(`${JSON.stringify(o)}\n`);
  const call = async (u, body, method = body ? 'POST' : 'GET', c = 'stokeapp=secret-token') => { const r = await fetch(`${U}/api${u}`, { method, headers: { cookie: c, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, d: await r.json() }; }; const items = () => JSON.parse(fs.readFileSync(path.join(dir, 'alarms.json')));
  try {
    await wait(() => said().some((x) => x.ready)); assert.doesNotMatch(out, /password|secret-token/i);
    assert.equal((await call('/home', null, 'GET', 'stokeapp=secret-tokeN')).status, 401); assert.equal((await call('/home', null, 'GET', '')).status, 401); assert.equal((await call('/login', { password: 'x' }, 'POST', '')).status, 401); assert.equal((await call('/home')).status, 200);
    const far = new Date(Date.now() + 2 * 3600000).toISOString().slice(11, 16); const s = await call('/settings', { tz: 'UTC', reminderTime: far, warnOn: false, quietFrom: '00:00', quietTo: '00:00' }, 'PUT'); assert.equal(s.status, 200, JSON.stringify(s.d));
    await wait(() => items().length); const it = items()[0]; assert.equal(it.tag, 'streak'); assert.ok(it.at > Date.now()); assert.ok(it.title && it.body); assert.equal((await call(`/phone/due?key=${encodeURIComponent(it.key)}`)).d.show, null, 'not due for hours');
    await call('/settings', { reminderTime: new Date(Date.now() - 60000).toISOString().slice(11, 16) }, 'PUT'); assert.equal((await call(`/phone/due?key=${encodeURIComponent(it.key)}`)).d.show.tag, 'streak');
    assert.equal((await call('/push/test', {})).status, 400, 'not allowed yet'); assert.equal((await call('/phone/notify', { on: true })).d.on, false); assert.ok(said().some((x) => x.ask === 'notifications')); tell({ allowed: true }); await wait(async () => (await call('/phone')).d.on);
    assert.equal((await call('/push/test', {})).status, 200); assert.ok(said().some((x) => x.notify?.tag === 'test'));
    await call('/timer/start', {}); await wait(() => items().some((x) => x.tag === 'focus')); await call('/timer/pause', {}); await wait(() => !items().some((x) => x.tag === 'focus'));
    await call('/phone/notify', { on: false }); assert.deepEqual(items(), []); p.stdin.end(); assert.equal(await exit, 0, 'stops when the app goes away');
  } finally { p.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

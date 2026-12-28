import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import * as D from '../server/db.js'; import * as C from '../server/core.js';
import { createApp, initPassword } from '../server/app.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'supply-')); D.open(dir); initPassword('test-password');
const server = await new Promise((r) => { const s = createApp().listen(0, '127.0.0.1', () => r(s)); });
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.closeAllConnections(); server.close(); D.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const call = async (url, { body, headers = {} } = {}) => { const r = await fetch(base + url, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], data: await r.json().catch(() => null) }; };
const as = (id) => ({ authorization: `Bearer ${C.shop(id).code}` });
const a = C.saveShop({ name: 'A', place: 'Auki' }); const b = C.saveShop({ name: 'B', place: 'Gizo' });
let cookie;

test('operator pages need the password', async () => {
  assert.equal((await call('/api/staff/board')).status, 401); assert.equal((await call('/api/staff/board', { headers: as(a) })).status, 401);
  assert.equal((await call('/api/staff/login', { body: { password: 'no' } })).status, 401);
  ({ cookie } = await call('/api/staff/login', { body: { password: 'test-password' } }));
  assert.equal((await call('/api/staff/board', { headers: { cookie } })).status, 200);
  assert.equal((await call('/api/staff/logout', { body: {}, headers: { cookie, origin: 'https://evil.example' } })).status, 403);
});
test('a shop only reaches its own orders, and never sees costs or private notes', async () => {
  const o = (await call('/api/shop/orders', { body: { client_id: '1', items: [{ name: 'Rice', qty: 2 }] }, headers: as(a) })).data;
  C.saveShop({ name: 'A', place: 'Auki', notes: 'PRIVATE' }, a);
  C.quote(o.id, { items: [{ ...o.items[0], price: 100 }], freight: 0, fee: 10 });
  for (const p of ['accept', 'receive', 'cancel']) assert.equal((await call(`/api/shop/orders/${o.id}/${p}`, { body: { version: 1 }, headers: as(b) })).status, 404);
  assert.equal((await call('/api/shop/home', { headers: as(b) })).data.orders.length, 0);
  assert.equal((await call(`/api/shop/orders/${o.id}/accept`, { body: { version: 1 }, headers: as(a) })).data.status, 'accepted');
  C.pay(o.id, { amount: 210, method: 'Cash' }); C.buy(o.id, [{ id: C.order(o.id).items[0].id, got: 2, cost: 77 }]);
  const seen = JSON.stringify((await call('/api/shop/home', { headers: as(a) })).data); assert.doesNotMatch(seen, /PRIVATE|"cost"|"code"/);
});
test('replacing a code locks out the old one; typed codes are forgiving', async () => {
  const old = as(a); C.replaceCode(a); assert.equal((await call('/api/shop/home', { headers: old })).status, 401);
  const c = C.shop(a).code.toLowerCase(); assert.equal((await call('/api/shop/home', { headers: { authorization: `Bearer ${c.slice(0, 4)}-${c.slice(4)}` } })).status, 200);
});
test('unreadable requests get a plain error', async () => {
  const r = await fetch(`${base}/api/shop/orders`, { method: 'POST', headers: { ...as(a), 'content-type': 'application/json' }, body: '{' }); assert.equal(r.status, 400);
});

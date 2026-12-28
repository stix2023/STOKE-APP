import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import * as D from '../server/db.js';
import * as C from '../server/core.js';

const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'supply-')); D.open(d); process.on('exit', () => fs.rmSync(d, { recursive: true, force: true })); };
const addShop = (name = 'Shop A') => C.saveShop({ name, place: 'Auki', province: 'Malaita' });
const items = [{ name: 'Rice', unit: 'bag', qty: 5 }, { name: 'Soap', unit: 'carton', qty: 2 }];
// goods 5×$200 + 2×$50 = $1,100; freight $100; fee $110; total $1,310
function quoted(shop) {
  const id = C.createOrder(shop, { items }); const o = C.order(id);
  C.quote(id, { items: o.items.map((i, n) => ({ ...i, price: [20000, 5000][n] })), freight: 10000, fee: 11000 }); return id;
}
function paid(shop) { const id = quoted(shop); C.accept(id, 1, 'shop'); C.pay(id, { amount: 131000, method: 'Cash' }); return id; }
function bought(shop, got = [5, 2], cost = [95000, 9000]) { const id = paid(shop); C.buy(id, C.order(id).items.map((i, n) => ({ id: i.id, got: got[n], cost: cost[n] }))); return id; }
const boat = () => C.saveShipment({ mode: 'Ship', carrier: 'Test boat', destination: 'Auki', departs: '2027-01-05', cost: 8000 });
const all = (id, n) => ({ items: C.order(id).items.map((i, k) => ({ id: i.id, received: n?.[k] ?? i.got })) });
const status = (id) => C.order(id).status;

test('an order goes all the way through and the money adds up', () => {
  fresh(); const id = bought(addShop()); assert.equal(status(id), 'bought');
  const s = boat(); C.load(id, s); C.depart(s); assert.equal(status(id), 'shipped');
  C.arriveAll(s); assert.equal(status(id), 'arrived'); assert.equal(C.shipment(s).status, 'arrived');
  C.receive(id, all(id), 'shop'); assert.equal(status(id), 'collected');
  const m = C.money(); assert.equal(m.due + m.owed + m.held, 0);
  // fee 110 + goods 1100-1040 + freight 100-80 = 190
  assert.equal(m.months.reduce((n, x) => n + x.kept, 0), 19000); assert.equal(C.board().length, 0);
});
test('nothing can be bought before full payment', () => {
  fresh(); const id = quoted(addShop()); const line = [{ id: C.order(id).items[0].id, got: 1, cost: 1 }];
  assert.throws(() => C.pay(id, { amount: 131000, method: 'Cash' }), /accept/);
  C.accept(id, 1, 'shop'); C.pay(id, { amount: 130999, method: 'Cash' });
  assert.equal(status(id), 'accepted'); assert.throws(() => C.buy(id, line), /paid in full/);
  C.pay(id, { amount: 1, method: 'Cash' }); assert.equal(status(id), 'paid');
});
test('an order sent twice is one order', () => {
  fresh(); const a = addShop(); const b = addShop('B');
  assert.equal(C.createOrder(a, { items, client_id: 'x' }), C.createOrder(a, { items, client_id: 'x' }));
  assert.notEqual(C.createOrder(a, { items, client_id: 'x' }), C.createOrder(b, { items, client_id: 'x' }));
});
test('a changed quote must be accepted again', () => {
  fresh(); const id = quoted(addShop()); C.accept(id, 1, 'shop'); C.accept(id, 1, 'shop');
  C.quote(id, { items: C.order(id).items, freight: 20000, fee: 0 }); assert.equal(status(id), 'quoted');
  assert.throws(() => C.accept(id, 1, 'shop'), /changed/); C.accept(id, 2, 'shop'); assert.equal(status(id), 'accepted');
});
test('items that can’t be found are owed back, and refunds are capped', () => {
  fresh(); const id = bought(addShop(), [5, 0], [95000, 0]); const o = C.order(id);
  assert.equal(o.owed, 10000); assert.throws(() => C.pay(id, { refund: true, amount: 10001, method: 'Cash' }), /Only/);
  C.pay(id, { refund: true, amount: 10000, method: 'Cash' }); assert.equal(C.order(id).owed, 0);
});
test('credit moves to another order of the same shop only', () => {
  fresh(); const a = addShop(); const from = bought(a, [0, 2], [0, 9000]); const to = quoted(a); C.accept(to, 1, 'shop');
  const other = quoted(addShop('B')); C.accept(other, 1, 'shop'); assert.throws(() => C.useCredit(other), /no credit/);
  C.useCredit(to); assert.equal(C.order(from).owed, 0); assert.equal(C.order(to).due, 31000);
});
test('buying can be saved a few lines at a time, and buying nothing is refused', () => {
  fresh(); const id = paid(addShop()); const [a, b] = C.order(id).items;
  C.buy(id, [{ id: a.id, got: 5, cost: 100 }]); assert.equal(status(id), 'paid'); assert.equal(C.shoppingList().length, 1);
  C.buy(id, [{ id: b.id, got: 2, cost: 100 }]); assert.equal(status(id), 'bought');
  const no = paid(addShop('B')); assert.throws(() => C.buy(no, C.order(no).items.map((i) => ({ id: i.id, got: 0 }))), /Nothing/);
  assert.equal(C.order(no).items[0].got, null);
});
test('missing goods stay flagged until settled', () => {
  fresh(); const id = bought(addShop()); const s = boat(); C.load(id, s); C.depart(s);
  assert.throws(() => C.receive(id, { items: [{ id: C.order(id).items[0].id, received: 5 }] }, 'shop'), /Soap/);
  C.receive(id, all(id, [4, 2]), 'shop'); C.receive(id, all(id), 'shop');
  assert.equal(C.order(id).items[0].received, 4); assert.equal(C.board()[0].problem_open, 1); assert.equal(C.shipment(s).status, 'arrived');
  C.resolve(id, { credit: 20000 }); const o = C.order(id); assert.equal(o.problem_open, 0); assert.equal(o.owed, 20000);
});
test('cancelling owes everything back; shops can’t cancel once under way', () => {
  fresh(); const id = paid(addShop()); assert.throws(() => C.cancel(id, '', 'shop'), /under way/);
  C.cancel(id, 'x', 'you'); assert.equal(C.order(id).owed, 131000); assert.equal(C.money().held, 0);
});
test('removing a mistaken payment sends the order back to waiting', () => {
  fresh(); const id = paid(addShop()); C.removePayment(id, C.orderDetail(id).payments[0].id);
  assert.equal(status(id), 'accepted'); assert.equal(C.order(id).due, 131000);
});
test('departure can be undone, but not after something arrives', () => {
  fresh(); const a = addShop(); const x = bought(a); const y = bought(a); const s = boat(); C.load(x, s); C.load(y, s);
  C.depart(s); C.undoDepart(s); assert.equal(status(x), 'bought'); C.depart(s); C.arrive(x); assert.throws(() => C.undoDepart(s), /arrived/);
  assert.equal(C.shipment(s).status, 'departed'); assert.throws(() => C.cancel(y, '', 'you'), /left Honiara/);
});
test('bad amounts and quantities are refused', () => {
  fresh(); const a = addShop(); for (const qty of [0, -1, 1.5, '3', 10000, null]) assert.throws(() => C.createOrder(a, { items: [{ name: 'x', qty }] }));
  const id = C.createOrder(a, { items }); for (const price of [-1, 1.5, NaN, null]) assert.throws(() => C.quote(id, { items: [{ name: 'x', qty: 1, price }], freight: 0, fee: 0 }));
});

// The rules: what may happen to an order, and what everyone owes. All money is whole SBD cents.
import crypto from 'node:crypto';
import { all, get, run, tx, setting, setSetting } from './db.js';

export function bad(message, status = 400) { return Object.assign(new Error(message), { status, expected: true }); }

const FLOW = ['new', 'quoted', 'accepted', 'paid', 'bought', 'shipped', 'arrived', 'collected'];
const reached = (o, stage) => FLOW.indexOf(o.status) >= FLOW.indexOf(stage);
export const PROVINCES = ['Central', 'Choiseul', 'Guadalcanal', 'Isabel', 'Makira-Ulawa', 'Malaita', 'Rennell and Bellona', 'Temotu', 'Western'];
export const MODES = ['Ship', 'Plane', 'Truck', 'Canoe'];
const METHODS = ['Cash', 'Bank transfer', 'Mobile money', 'Other'];

/* ---- Checking input ---- */
function text(v, label, { max = 200, need = false } = {}) {
  const s = v == null ? '' : typeof v === 'string' ? v.trim() : null;
  if (s === null) throw bad(`${label} isn’t valid`);
  if (need && !s) throw bad(`${label} is needed`);
  if (s.length > max) throw bad(`${label} is too long`);
  return s;
}
function cents(v, label) {
  if (!Number.isSafeInteger(v) || v < 0 || v > 1e9) throw bad(`${label} must be an amount in dollars, like 250 or 99.50`);
  return v;
}
function count(v, label, min, max) {
  if (!Number.isSafeInteger(v) || v < min || v > max) throw bad(`${label} must be a whole number from ${min} to ${max}`);
  return v;
}
function list(v, max = 200) {
  if (!Array.isArray(v) || !v.length) throw bad('Add at least one item');
  if (v.length > max) throw bad(`An order can have up to ${max} different items`);
  return v;
}
const oneOf = (v, options, label) => { if (!options.includes(v)) throw bad(`Choose a ${label}`); return v; };
export const dollars = (c) => `$${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* ---- Settings ---- */
const DEFAULTS = { business: 'Honiara Supply', phone: '', payInfo: '', feePct: 10, feeMin: 0 };
export const settings = () => ({ ...DEFAULTS, ...setting('app') });
export function saveSettings(b) {
  if (typeof b.feePct !== 'number' || !(b.feePct >= 0 && b.feePct <= 100)) throw bad('Fee must be from 0 to 100 percent');
  setSetting('app', {
    business: text(b.business, 'Business name', { need: true, max: 60 }), phone: text(b.phone, 'Phone', { max: 40 }),
    payInfo: text(b.payInfo, 'How to pay', { max: 1000 }), feePct: b.feePct, feeMin: cents(b.feeMin, 'Smallest fee'),
  });
}

/* ---- Shops ---- */
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // nothing that looks like something else when read aloud
const newCode = () => Array.from({ length: 12 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
export const shopByCode = (code) => get('SELECT * FROM shops WHERE code=? AND active=1', cleanCode(code));

export function shop(id) { const s = get('SELECT * FROM shops WHERE id=?', id); if (!s) throw bad('No such shop', 404); return s; }
export function saveShop(b, id = null) {
  const v = [
    text(b.name, 'Shop name', { need: true, max: 80 }), text(b.contact, 'Contact person', { max: 80 }), text(b.phone, 'Phone', { max: 40 }),
    b.province ? oneOf(b.province, PROVINCES, 'province') : '', text(b.place, 'Village or town', { need: true, max: 80 }),
    text(b.landing, 'Wharf or airstrip', { max: 80 }), text(b.notes, 'Notes', { max: 1000 }), b.active === false ? 0 : 1,
  ];
  if (id) { shop(id); run('UPDATE shops SET name=?,contact=?,phone=?,province=?,place=?,landing=?,notes=?,active=? WHERE id=?', ...v, id); return id; }
  return Number(run('INSERT INTO shops(name,contact,phone,province,place,landing,notes,active,code,created) VALUES(?,?,?,?,?,?,?,?,?,?)', ...v, newCode(), Date.now()).lastInsertRowid);
}
export function replaceCode(id) { shop(id); run('UPDATE shops SET code=? WHERE id=?', newCode(), id); return shop(id); }

/* ---- Products ---- */
export const products = (activeOnly) => all(`SELECT * FROM products ${activeOnly ? 'WHERE active=1' : ''} ORDER BY category,name,unit`);
export function saveProduct(b, id = null) {
  const v = [text(b.name, 'Product name', { need: true, max: 100 }), text(b.unit, 'Unit', { max: 40 }), text(b.category, 'Group', { max: 40 }) || 'Other',
    b.price == null ? null : cents(b.price, 'Price'), b.active === false ? 0 : 1];
  if (id) { if (!run('UPDATE products SET name=?,unit=?,category=?,price=?,active=? WHERE id=?', ...v, id).changes) throw bad('No such product', 404); return id; }
  return Number(run('INSERT INTO products(name,unit,category,price,active) VALUES(?,?,?,?,?)', ...v).lastInsertRowid);
}

/* ---- Reading orders ---- */
/** goods/total are null until quoted. due: shop still owes this. owed: the operator owes the shop this. */
function sums(o, items, paid) {
  if (o.status === 'cancelled') return { goods: 0, total: 0, paid, due: 0, owed: Math.max(0, paid) };
  if (o.version === 0) return { goods: null, total: null, paid, due: 0, owed: 0 };
  const goods = items.reduce((n, i) => n + (i.got ?? i.qty) * i.price, 0);
  const total = goods + o.freight + o.fee - o.credit;
  const on = reached(o, 'accepted');
  return { goods, total, paid, due: on ? Math.max(0, total - paid) : 0, owed: on ? Math.max(0, paid - total) : 0 };
}
function fill(o) {
  const items = all('SELECT * FROM items WHERE order_id=? ORDER BY id', o.id);
  const paid = get('SELECT COALESCE(SUM(amount),0) n FROM payments WHERE order_id=?', o.id).n;
  const s = get('SELECT name,contact,phone,province,place,landing,code FROM shops WHERE id=?', o.shop_id);
  return { ...o, no: o.id + 1000, items, ...sums(o, items, paid), shop: s, shipment: o.shipment_id ? get('SELECT * FROM shipments WHERE id=?', o.shipment_id) : null };
}
export function order(id) { const o = get('SELECT * FROM orders WHERE id=?', id); if (!o) throw bad('No such order', 404); return fill(o); }
export function orderDetail(id) {
  const o = order(id);
  return {
    ...o, payments: all('SELECT * FROM payments WHERE order_id=? ORDER BY id', id), events: all('SELECT * FROM events WHERE order_id=? ORDER BY id DESC', id),
    shopCredit: creditElsewhere(o).reduce((n, x) => n + x.owed, 0),
  };
}
export const orders = (where = '1', ...p) => all(`SELECT * FROM orders WHERE ${where} ORDER BY id DESC`, ...p).map(fill);
/** Everything unfinished: moving, disputed, or with money still to settle. */
export const board = () => orders().filter((o) => !['collected', 'cancelled'].includes(o.status) || o.problem_open || o.due || o.owed);

/** What a shop may see: never the operator's costs or private notes. */
export function shopView(o) {
  const s = o.shipment;
  return {
    id: o.id, no: o.no, client_id: o.client_id, status: o.status, note: o.note, created: o.created, version: o.version, quote_note: o.quote_note,
    goods: o.goods, freight: o.freight, fee: o.fee, credit: o.credit, total: o.total, paid: o.paid, due: o.due, owed: o.owed,
    problem: o.problem, problem_open: o.problem_open, reason: o.reason,
    items: o.items.map(({ id, name, unit, qty, price, got, received }) => ({ id, name, unit, qty, price, got, received })),
    shipment: s && { mode: s.mode, carrier: s.carrier, destination: s.destination, departs: s.departs, departed_at: s.departed_at, status: s.status },
  };
}

/* ---- Moving orders along ---- */
const log = (id, who, what) => run('INSERT INTO events(order_id,at,who,text) VALUES(?,?,?,?)', id, Date.now(), who, what);
const need = (o, stages, message) => { if (!stages.includes(o.status)) throw bad(message, 409); };
const setStatus = (id, s) => run('UPDATE orders SET status=? WHERE id=?', s, id);

function readItem(i) {
  const p = i.product_id ? get('SELECT * FROM products WHERE id=?', i.product_id) : null;
  return { product_id: p?.id ?? null, name: p?.name ?? text(i.name, 'Item name', { need: true, max: 100 }), unit: p?.unit ?? text(i.unit, 'Unit', { max: 40 }), qty: count(i.qty, 'Quantity', 1, 9999) };
}

/** client_id is made on the phone, so an order re-sent after a dropped signal is recognised, not repeated. */
export function createOrder(shopId, b, who = 'shop') {
  return tx(() => {
    shop(shopId);
    const cid = text(b.client_id, 'Order id', { max: 60 }) || null;
    const seen = cid && get('SELECT id FROM orders WHERE shop_id=? AND client_id=?', shopId, cid);
    if (seen) return seen.id;
    const items = list(b.items).map(readItem);
    const id = Number(run('INSERT INTO orders(shop_id,client_id,note,created) VALUES(?,?,?,?)', shopId, cid, text(b.note, 'Note', { max: 1000 }), Date.now()).lastInsertRowid);
    for (const i of items) run('INSERT INTO items(order_id,product_id,name,unit,qty) VALUES(?,?,?,?,?)', id, i.product_id, i.name, i.unit, i.qty);
    log(id, who, who === 'shop' ? 'Order sent' : 'Order taken by phone or message');
    return id;
  });
}

export function quote(id, b) {
  return tx(() => {
    const o = order(id);
    need(o, ['new', 'quoted', 'accepted'], 'This order is past the quote stage');
    if (o.paid) throw bad('Money has been paid on this order, so its quote can’t change. Cancel it and start a new one instead.', 409);
    const items = list(b.items).map((i) => ({
      product_id: o.items.find((x) => x.id === i.id)?.product_id ?? null, name: text(i.name, 'Item name', { need: true, max: 100 }),
      unit: text(i.unit, 'Unit', { max: 40 }), qty: count(i.qty, 'Quantity', 1, 9999), price: cents(i.price, `Price for ${i.name}`),
    }));
    const freight = cents(b.freight, 'Freight'); const fee = cents(b.fee, 'Your fee');
    const total = items.reduce((n, i) => n + i.qty * i.price, freight + fee);
    if (!total) throw bad('The quote adds up to nothing');
    run('DELETE FROM items WHERE order_id=?', id);
    for (const i of items) run('INSERT INTO items(order_id,product_id,name,unit,qty,price) VALUES(?,?,?,?,?,?)', id, i.product_id, i.name, i.unit, i.qty, i.price);
    run("UPDATE orders SET status='quoted',version=version+1,freight=?,fee=?,quote_note=?,accepted_at=NULL WHERE id=?", freight, fee, text(b.note, 'Note', { max: 1000 }), id);
    log(id, 'you', `Quoted ${dollars(total)}`);
  });
}

export function accept(id, version, who) {
  return tx(() => {
    const o = order(id);
    if (o.version === version && o.accepted_at) return; // the same acceptance, sent again
    need(o, ['quoted'], 'There’s no quote waiting to be accepted');
    if (o.version !== version) throw bad('The quote has changed. Check the new total before accepting.', 409);
    run("UPDATE orders SET status='accepted',accepted_at=? WHERE id=?", Date.now(), id);
    log(id, who, who === 'shop' ? 'Accepted the quote' : 'Shop accepted the quote by phone or message');
  });
}

/** Paid only once the whole total is covered; falls back if a payment is taken off before buying starts. */
function recheckPaid(id) {
  const o = order(id);
  if (o.status === 'accepted' && o.due === 0) { run("UPDATE orders SET status='paid',paid_at=? WHERE id=?", Date.now(), id); log(id, 'you', 'Fully paid'); }
  if (o.status === 'paid' && o.due > 0) { run("UPDATE orders SET status='accepted',paid_at=NULL WHERE id=?", id); }
}

export function pay(id, b) {
  return tx(() => {
    const o = order(id);
    const amount = cents(b.amount, 'Amount'); if (!amount) throw bad('Enter an amount');
    const method = oneOf(b.method, METHODS, 'payment method'); const ref = text(b.ref, 'Reference', { max: 100 });
    if (b.refund) {
      if (amount > o.owed) throw bad(o.owed ? `Only ${dollars(o.owed)} is owed back on this order` : 'Nothing is owed back on this order');
    } else if (!reached(o, 'accepted')) throw bad(o.status === 'cancelled' ? 'This order is cancelled' : 'The shop needs to accept the quote before paying', 409);
    run('INSERT INTO payments(order_id,amount,method,ref,at) VALUES(?,?,?,?,?)', id, b.refund ? -amount : amount, method, ref, Date.now());
    log(id, 'you', `${b.refund ? 'Refunded' : 'Received'} ${dollars(amount)} (${method.toLowerCase()}${ref ? `, ${ref}` : ''})`);
    recheckPaid(id);
  });
}
export function removePayment(id, paymentId) {
  return tx(() => {
    const p = get('SELECT * FROM payments WHERE id=? AND order_id=?', paymentId, id); if (!p) throw bad('No such payment', 404);
    if (p.method === 'Credit') throw bad('Credit moved between orders can’t be removed', 409);
    if (p.amount > 0) {
      const o = order(id);
      if (o.paid - p.amount < 0) throw bad('Some of this money has already been refunded or moved', 409);
      if (reached(o, 'bought') === false && o.items.some((i) => i.got !== null)) throw bad('Buying has started on this order, so its payments can’t be removed', 409);
    }
    run('DELETE FROM payments WHERE id=?', paymentId);
    log(id, 'you', `Removed a mistaken entry of ${dollars(Math.abs(p.amount))}`);
    recheckPaid(id);
  });
}
const creditElsewhere = (o) => orders('shop_id=? AND id<>?', o.shop_id, o.id).filter((x) => x.owed > 0);
/** Uses money owed to the shop on other orders to pay for this one. */
export function useCredit(id) {
  return tx(() => {
    const o = order(id); let left = o.due;
    if (!left) throw bad('Nothing is due on this order');
    for (const from of creditElsewhere(o)) {
      const n = Math.min(left, from.owed); if (!n) break;
      run("INSERT INTO payments(order_id,amount,method,ref,at) VALUES(?,?,'Credit',?,?)", from.id, -n, `to #${o.no}`, Date.now());
      run("INSERT INTO payments(order_id,amount,method,ref,at) VALUES(?,?,'Credit',?,?)", id, n, `from #${from.no}`, Date.now());
      log(from.id, 'you', `Moved ${dollars(n)} credit to #${o.no}`); log(id, 'you', `Used ${dollars(n)} credit from #${from.no}`);
      left -= n;
    }
    if (left === o.due) throw bad('This shop has no credit');
    recheckPaid(id);
  });
}

/** Lines can be saved a few at a time; the order is Bought once every line is settled. got 0 = couldn't get it. */
export function buy(id, lines) {
  return tx(() => {
    const o = order(id);
    need(o, ['paid', 'bought'], 'Buy only after the shop has paid in full');
    for (const l of list(lines)) {
      const i = o.items.find((x) => x.id === l.id); if (!i) throw bad('That item isn’t on this order');
      const got = count(l.got, `Number bought of ${i.name}`, 0, i.qty);
      run('UPDATE items SET got=?,cost=? WHERE id=?', got, got ? cents(l.cost, `What you paid for ${i.name}`) : 0, i.id);
    }
    const now = order(id);
    if (now.items.every((i) => i.got === 0)) throw bad('Nothing was bought. Cancel the order instead, and refund the shop.');
    if (o.status === 'paid' && now.items.every((i) => i.got !== null)) {
      run("UPDATE orders SET status='bought',bought_at=? WHERE id=?", Date.now(), id);
      const short = now.items.filter((i) => i.got < i.qty).map((i) => i.name);
      log(id, 'you', short.length ? `Bought. Couldn’t get all of: ${short.join(', ')}` : 'Everything bought');
    }
  });
}

export function cancel(id, reason, who) {
  return tx(() => {
    const o = order(id);
    if (o.status === 'cancelled') return;
    if (who === 'shop') need(o, ['new', 'quoted'], 'This order is already under way. Call us to change it.');
    else need(o, ['new', 'quoted', 'accepted', 'paid', 'bought'], 'This order has already left Honiara');
    run("UPDATE orders SET status='cancelled',reason=?,shipment_id=NULL WHERE id=?", text(reason, 'Reason', { max: 300 }), id);
    log(id, who, 'Cancelled');
  });
}

/* ---- Shipments ---- */
export function shipment(id) {
  const s = get('SELECT * FROM shipments WHERE id=?', id); if (!s) throw bad('No such shipment', 404);
  return { ...s, orders: orders('shipment_id=?', id).reverse() };
}
export const shipments = () => all("SELECT s.*,(SELECT COUNT(*) FROM orders o WHERE o.shipment_id=s.id) count FROM shipments s ORDER BY s.status='arrived', s.departs DESC, s.id DESC");
export function saveShipment(b, id = null) {
  const departs = text(b.departs, 'Departure date', { need: true });
  if (!/^\d{4}-\d\d-\d\d$/.test(departs) || Number.isNaN(Date.parse(departs))) throw bad('Choose a departure date');
  const v = [oneOf(b.mode, MODES, 'way to send it'), text(b.carrier, 'Name of the ship or carrier', { need: true, max: 80 }), text(b.destination, 'Destination', { need: true, max: 80 }),
    departs, text(b.contact, 'Contact', { max: 80 }), cents(b.cost ?? 0, 'Freight cost'), text(b.note, 'Note', { max: 1000 })];
  if (id) { shipment(id); run('UPDATE shipments SET mode=?,carrier=?,destination=?,departs=?,contact=?,cost=?,note=? WHERE id=?', ...v, id); return id; }
  return Number(run('INSERT INTO shipments(mode,carrier,destination,departs,contact,cost,note) VALUES(?,?,?,?,?,?,?)', ...v).lastInsertRowid);
}
export function load(orderId, shipmentId) {
  return tx(() => {
    need(order(orderId), ['bought'], 'Only bought orders that haven’t left can be loaded or unloaded');
    if (shipmentId != null && shipment(shipmentId).status !== 'planned') throw bad('That shipment has already left', 409);
    run('UPDATE orders SET shipment_id=? WHERE id=?', shipmentId ?? null, orderId);
  });
}
export function depart(id) {
  return tx(() => {
    const s = shipment(id);
    if (s.status !== 'planned') throw bad('This shipment has already left', 409);
    if (!s.orders.length) throw bad('Put at least one order on this shipment first');
    run("UPDATE shipments SET status='departed',departed_at=? WHERE id=?", Date.now(), id);
    for (const o of s.orders) { setStatus(o.id, 'shipped'); log(o.id, 'you', `Left Honiara on ${s.carrier}`); }
  });
}
export function undoDepart(id) {
  return tx(() => {
    const s = shipment(id);
    if (s.status !== 'departed' || s.orders.some((o) => o.status !== 'shipped')) throw bad('Some of this shipment has already arrived', 409);
    run("UPDATE shipments SET status='planned',departed_at=NULL WHERE id=?", id);
    for (const o of s.orders) { setStatus(o.id, 'bought'); log(o.id, 'you', 'Departure undone'); }
  });
}
function recheckShipment(id) {
  if (id && shipment(id).orders.every((o) => reached(o, 'arrived'))) run("UPDATE shipments SET status='arrived' WHERE id=?", id);
}
export function arrive(orderId) {
  return tx(() => {
    const o = order(orderId); need(o, ['shipped'], 'This order isn’t on the way');
    setStatus(orderId, 'arrived'); log(orderId, 'you', `Arrived at ${o.shop.landing || o.shop.place}`); recheckShipment(o.shipment_id);
  });
}
export function arriveAll(id) {
  return tx(() => {
    const s = shipment(id); if (s.status !== 'departed') throw bad('This shipment isn’t on the way', 409);
    for (const o of s.orders) if (o.status === 'shipped') arrive(o.id);
  });
}

/* ---- Receiving ---- */
export function receive(id, b, who) {
  return tx(() => {
    const o = order(id);
    if (o.status === 'collected') return; // the same receipt, sent again
    need(o, ['shipped', 'arrived'], 'This order hasn’t been sent yet');
    const lines = list(b.items); const short = [];
    for (const i of o.items) {
      if (i.got === 0) continue;
      const l = lines.find((x) => x.id === i.id); if (!l) throw bad(`Say how many ${i.name} arrived`);
      const n = count(l.received, `Number of ${i.name}`, 0, i.got);
      run('UPDATE items SET received=? WHERE id=?', n, i.id);
      if (n < i.got) short.push(`${i.name}: ${n} of ${i.got} in good order`);
    }
    const said = text(b.note, 'Note', { max: 1000 }); const problem = [...short, said].filter(Boolean).join('. ') || null;
    run("UPDATE orders SET status='collected',collected_at=?,problem=?,problem_open=? WHERE id=?", Date.now(), problem, short.length ? 1 : 0, id);
    log(id, who, short.length ? 'Collected, with a problem' : 'Collected'); recheckShipment(o.shipment_id);
  });
}
export function resolve(id, b) {
  return tx(() => {
    const o = order(id); if (!o.problem_open) throw bad('There’s no open problem on this order', 409);
    const credit = cents(b.credit ?? 0, 'Credit'); if (credit > o.total) throw bad(`The credit can’t be more than the order’s total of ${dollars(o.total)}`);
    const note = text(b.note, 'Note', { max: 300 });
    run('UPDATE orders SET problem_open=0,credit=credit+? WHERE id=?', credit, id);
    log(id, 'you', `Problem settled${credit ? ` with ${dollars(credit)} credit` : ''}${note ? `: ${note}` : ''}`);
  });
}

/* ---- What to buy, and money ---- */
export function shoppingList() {
  const lines = new Map();
  for (const o of orders("status='paid'").reverse()) for (const i of o.items) if (i.got === null) {
    const key = `${i.name.toLowerCase()}|${i.unit.toLowerCase()}`;
    if (!lines.has(key)) lines.set(key, { name: i.name, unit: i.unit, qty: 0, budget: 0, orders: [] });
    const l = lines.get(key); l.qty += i.qty; l.budget += i.qty * i.price; l.orders.push({ id: o.id, no: o.no, shop: o.shop.name, qty: i.qty });
  }
  return [...lines.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function money() {
  const months = new Map(); // Honiara is UTC+11 all year
  const at = (ms) => { const k = new Date(ms + 11 * 36e5).toISOString().slice(0, 7); if (!months.has(k)) months.set(k, { month: k, fees: 0, goods: 0, freight: 0, credits: 0 }); return months.get(k); };
  const shops = new Map(); let held = 0;
  for (const o of orders()) {
    if (o.due || o.owed) { const s = shops.get(o.shop_id) ?? { id: o.shop_id, name: o.shop.name, due: 0, owed: 0 }; s.due += o.due; s.owed += o.owed; shops.set(o.shop_id, s); }
    // Paid for but not bought yet: this is the shops' money, to be spent on their goods.
    if (o.status === 'paid') held += o.items.filter((i) => i.got === null).reduce((n, i) => n + i.qty * i.price, 0);
    if (o.status === 'accepted') held += o.paid;
    // Goods bought for an order that was then cancelled are still money spent.
    if (o.status === 'cancelled') { const spent = o.items.reduce((n, i) => n + (i.cost ?? 0), 0); if (spent) at(o.bought_at ?? o.paid_at ?? o.created).goods -= spent; continue; }
    if (o.paid_at) at(o.paid_at).fees += o.fee;
    for (const i of o.items) if (i.got !== null) at(o.bought_at ?? o.paid_at).goods += i.got * i.price - i.cost;
    if (o.shipment?.departed_at) at(o.shipment.departed_at).freight += o.freight;
    if (o.credit) at(o.collected_at).credits -= o.credit;
  }
  for (const s of all('SELECT cost,departed_at FROM shipments WHERE departed_at IS NOT NULL')) at(s.departed_at).freight -= s.cost;
  const rows = [...months.values()].map((m) => ({ ...m, kept: m.fees + m.goods + m.freight + m.credits })).sort((a, b) => b.month.localeCompare(a.month));
  const list = [...shops.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { held, due: list.reduce((n, s) => n + s.due, 0), owed: list.reduce((n, s) => n + s.owed, 0), shops: list, months: rows };
}

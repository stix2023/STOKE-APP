// Made-up shops, prices and orders for trying the app. Kept apart from real data and rebuilt each time.
import fs from 'node:fs';
import path from 'node:path';
import * as D from './db.js';
import * as C from './core.js';
import { createApp, initPassword } from './app.js';

const dir = path.resolve('demo-data'); fs.rmSync(dir, { recursive: true, force: true }); D.open(dir); initPassword('demo-password');
C.saveSettings({ business: 'Demo Supply', phone: '7000000', payInfo: 'Example only: put your bank or mobile money details here.', feePct: 10, feeMin: 5000 });
const P = [['Rice', '20 kg bag', 26000], ['Sugar', '25 kg bag', 31000], ['Instant noodles', 'carton', 9500], ['Tinned tuna', 'carton', 28000], ['Laundry soap', 'carton', 14500], ['Exercise books', 'pack', 4200]];
for (const [n, u, c] of P) D.run('UPDATE products SET price=? WHERE name=? AND unit=?', c, n, u);
const shop = (name, contact, place, province, landing, phone) => C.saveShop({ name, contact, place, province, landing, phone });
const shops = [shop('Sample Canteen', 'Mary (sample)', 'Auki', 'Malaita', 'Auki wharf', '7000001'), shop('Example Store', 'John (sample)', 'Gizo', 'Western', 'Gizo wharf', '7000002'), shop('Demo School Shop', 'Ruth (sample)', 'Kirakira', 'Makira-Ulawa', 'Kirakira wharf', '7000003')];
const make = (s, picks) => C.createOrder(shops[s], { items: picks.map(([n, qty]) => { const p = D.get('SELECT * FROM products WHERE name=? AND price IS NOT NULL', n); return p ? { product_id: p.id, qty } : { name: n, qty }; }) });
const quote = (id, freight) => { const o = C.order(id); const items = o.items.map((i) => ({ ...i, price: D.get('SELECT price FROM products WHERE id=?', i.product_id)?.price ?? 7500 })); const g = items.reduce((n, i) => n + i.qty * i.price, 0); C.quote(id, { items, freight, fee: Math.max(5000, Math.round(g / 10)) }); };
const pay = (id) => { C.accept(id, 1, 'shop'); C.pay(id, { amount: C.order(id).total, method: 'Bank transfer', ref: 'Sample' }); };
const buy = (id, miss) => C.buy(id, C.order(id).items.map((i, n) => (n === miss ? { id: i.id, got: 0 } : { id: i.id, got: i.qty, cost: Math.round(i.qty * i.price * 0.96) })));
const boat = (carrier, destination, departs) => C.saveShipment({ mode: 'Ship', carrier, destination, departs, cost: 25000 });
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const done = make(0, [['Rice', 6], ['Sugar', 2]]); quote(done, 24000); pay(done); buy(done);
const b1 = boat('Sample Ferry', 'Auki', day(-6)); C.load(done, b1); C.depart(b1); C.arriveAll(b1); C.receive(done, { items: C.order(done).items.map((i, n) => ({ id: i.id, received: i.got - n })) }, 'shop');
const way = make(0, [['Rice', 10], ['Instant noodles', 8], ['Laundry soap', 3]]); quote(way, 32000); pay(way); buy(way);
const b2 = boat('Sample Ferry', 'Auki', day(0)); C.load(way, b2); C.depart(b2);
const packed = make(1, [['Tinned tuna', 5], ['Sugar', 3]]); quote(packed, 28000); pay(packed); buy(packed, 1); boat('Example Shipping', 'Gizo', day(3));
const p1 = make(2, [['Exercise books', 20], ['Rice', 4]]); quote(p1, 21000); pay(p1);
const p2 = make(1, [['Rice', 12]]); quote(p2, 30000); pay(p2);
const wait = make(2, [['Laundry soap', 4]]); quote(wait, 9000); C.accept(wait, 1, 'shop');
const q = make(0, [['Tinned tuna', 4], ['Rice', 5]]); quote(q, 18000);
make(1, [['Rice', 8], ['Fishing line, 50 lb', 6], ['Sugar', 1]]);

const port = Number(process.env.PORT) || 3000;
const server = createApp().listen(port, (e) => {
  if (e) { console.error(`Couldn’t start: ${e.message}`); process.exit(1); }
  console.log(`Demo with made-up data.\nYou:   http://localhost:${port}/staff   password: demo-password`);
  for (const s of shops) { const x = C.shop(s); console.log(`Shop:  http://localhost:${port}/#${x.code}   ${x.name}`); }
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.closeAllConnections(); D.close(); process.exit(0); });

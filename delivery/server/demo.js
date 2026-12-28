// A made-up business that has been trading for four months, for trying the app and showing it to people.
// Kept apart from real data. Changes are kept between runs; `npm run demo -- --reset` starts it over.
import fs from 'node:fs';
import path from 'node:path';
import * as D from './db.js';
import * as C from './core.js';
import { createApp, initPassword } from './app.js';

const HOUR = 36e5; const DAY = 24 * HOUR;

function seed() {
  const realNow = Date.now; const start = realNow(); let clock = start;
  let r = 7; const rand = () => { r = (r * 48271) % 2147483647; return r / 2147483647; }; // the same business every time
  const between = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const at = (t) => { clock = Math.min(t, start - 60000); };
  const iso = (t) => new Date(t + 11 * HOUR).toISOString().slice(0, 10);
  Date.now = () => clock;
  try {
    D.tx(() => {
      at(start - 125 * DAY);
      C.saveSettings({ business: 'Honiara Rural Supply', phone: '000 0100', payInfo: 'Bank transfer or mobile money. Call us for the account details.', feePct: 10, feeMin: 5000 });
      const prices = { 'Rice|20 kg bag': 260, 'Rice|10 kg bag': 135, 'Flour|25 kg bag': 290, 'Sugar|25 kg bag': 310, 'Instant noodles|carton': 95, 'Tinned tuna|carton': 280, 'Biscuits|carton': 120, 'Cooking oil|carton': 340, 'Salt|carton': 85, 'Tea|carton': 150, 'Milk powder|carton': 420, 'Laundry soap|carton': 145, 'Bath soap|carton': 160, 'Matches|carton': 110, 'Toilet paper|bale': 130, 'Batteries|box': 90, 'Solar light|each': 180, 'Nails|5 kg box': 125, 'Roofing iron|sheet': 165, 'Cement|40 kg bag': 115, 'Exercise books|pack': 42, 'Pens|box': 35 };
      const products = D.all('SELECT * FROM products');
      for (const p of products) { p.price = prices[`${p.name}|${p.unit}`] * 100; D.run('UPDATE products SET price=? WHERE id=?', p.price, p.id); }

      let n = 0; // numbers that can't be dialled, so nobody gets a stray message
      const shop = (name, contact, place, province, landing) => C.saveShop({ name, contact, place, province, landing, phone: `000 0${++n + 100}` });
      const routes = [
        { carrier: 'MV Coral Trader', to: 'Auki', shops: [shop('Sunrise Canteen', 'Mary T.', 'Auki', 'Malaita', 'Auki wharf'), shop('Hilltop Store', 'Peter K.', 'Malu’u', 'Malaita', 'Malu’u wharf')] },
        { carrier: 'MV Lagoon Runner', to: 'Gizo', shops: [shop('Blue Reef Trading', 'John S.', 'Gizo', 'Western', 'Gizo wharf'), shop('Mama Ruth’s Shop', 'Ruth P.', 'Munda', 'Western', 'Munda wharf')] },
        { carrier: 'MV Coral Trader', to: 'Kirakira', shops: [shop('Riverside Store', 'Ben W.', 'Kirakira', 'Makira-Ulawa', 'Kirakira wharf')] },
        { carrier: 'MV Lagoon Runner', to: 'Buala', shops: [shop('Mango Tree Canteen', 'Grace L.', 'Buala', 'Isabel', 'Buala wharf'), shop('Village School Shop', 'Teacher Anna', 'Tatamba', 'Isabel', 'Tatamba')] },
      ];
      const make = (shopId, t, extra) => {
        at(t); const pick = [...products].sort(() => rand() - 0.5).slice(0, between(2, 5));
        return C.createOrder(shopId, { items: [...pick.map((p) => ({ product_id: p.id, qty: between(2, 12) })), ...(extra ? [extra] : [])] }, rand() < 0.25 ? 'you' : 'shop');
      };
      const quote = (id, t) => {
        at(t); const items = C.order(id).items.map((i) => ({ ...i, price: products.find((p) => p.id === i.product_id)?.price ?? 7500 }));
        const goods = items.reduce((s, i) => s + i.qty * i.price, 0); C.quote(id, { items, freight: Math.max(8000, Math.round(goods * 0.12 / 1000) * 1000), fee: Math.max(5000, Math.round(goods / 10)) });
      };
      const accept = (id, t) => { at(t); C.accept(id, 1, 'shop'); };
      const pay = (id, t) => { at(t); C.pay(id, { amount: C.order(id).total, method: ['Bank transfer', 'Mobile money', 'Cash'][between(0, 2)] }); };
      const buy = (id, t, miss) => { at(t); C.buy(id, C.order(id).items.map((i, k) => (miss && k === 0 ? { id: i.id, got: 0 } : { id: i.id, got: i.qty, cost: Math.round(i.qty * i.price * (0.93 + rand() * 0.06)) }))); };
      const refund = (id, t) => { at(t); const { owed } = C.order(id); if (owed) C.pay(id, { refund: true, amount: owed, method: 'Mobile money' }); };
      const boat = (route, ids, t) => { const s = C.saveShipment({ mode: 'Ship', carrier: route.carrier, destination: route.to, departs: iso(t), cost: Math.round(ids.reduce((sum, id) => sum + C.order(id).freight, 0) * 0.85) }); for (const id of ids) C.load(id, s); return s; };

      // Past weeks, all finished. Two routes go out each week.
      for (let w = 16; w >= 2; w--) for (const route of [routes[w % 4], routes[(w + 1) % 4]]) {
        const go = start - w * 7 * DAY; const miss = rand() < 0.15;
        const ids = route.shops.map((s) => { const t = go - 6 * DAY + between(0, 20) * HOUR; const id = make(s, t); quote(id, t + 3 * HOUR); accept(id, t + 9 * HOUR); pay(id, t + 30 * HOUR); return id; });
        ids.forEach((id, k) => buy(id, go - 2 * DAY, miss && !k));
        at(go - DAY); const ship = boat(route, ids, go); at(go); C.depart(ship);
        for (const id of ids) {
          at(go + 1.2 * DAY); C.arrive(id); at(go + 2 * DAY);
          const short = rand() < 0.1; C.receive(id, { items: C.order(id).items.map((i, k) => ({ id: i.id, received: short && !k && i.got ? i.got - 1 : i.got })) }, 'shop');
          if (C.order(id).problem_open) { at(go + 3 * DAY); C.resolve(id, { credit: C.order(id).items[0].price, note: 'One was damaged on the boat' }); }
          refund(id, go + 4 * DAY);
        }
      }

      // This week: something at every stage.
      const ago = (d) => start - d * DAY; const [malaita, western, makira, isabel] = routes;
      const ready = (s, d, bought = 0.6, miss) => { const id = make(s, ago(d)); quote(id, ago(d - 0.2)); accept(id, ago(d - 0.5)); pay(id, ago(d - 1)); if (bought) buy(id, ago(d - 1 - bought), miss); return id; };
      const a1 = ready(malaita.shops[0], 8); const a2 = ready(malaita.shops[1], 7.8);
      at(ago(5)); const s1 = boat(malaita, [a1, a2], ago(4)); at(ago(4)); C.depart(s1); at(ago(3)); C.arrive(a1); C.arrive(a2);
      at(ago(2)); C.receive(a2, { items: C.order(a2).items.map((i, k) => ({ id: i.id, received: k ? i.got : i.got - 1 })), note: 'One got wet' }, 'shop');
      const g = ready(western.shops[0], 5); at(ago(2)); const s2 = boat(western, [g], ago(1)); at(ago(1)); C.depart(s2);
      const m = ready(makira.shops[0], 3.5, 0.6, true); at(ago(0.5)); boat(makira, [m], start + 2 * DAY); ready(isabel.shops[0], 3);
      ready(western.shops[1], 2, 0); ready(isabel.shops[1], 1.8, 0);
      const w = make(malaita.shops[0], ago(1.2)); quote(w, ago(1)); accept(w, ago(0.6));
      quote(make(makira.shops[0], ago(0.7)), ago(0.4));
      make(western.shops[0], ago(0.2), { name: 'Fishing line, 50 lb', qty: 6 }); make(isabel.shops[0], ago(0.08));
      D.setSetting('demo', true);
    });
  } finally { Date.now = realNow; }
}

const port = Number(process.env.PORT) || 3000;
const dir = path.resolve(process.env.DEMO_DIR || 'demo-data');
if (process.argv.includes('--reset')) fs.rmSync(dir, { recursive: true, force: true });
D.open(dir);
if (!D.setting('demo')) seed();
initPassword('demo-password');
const server = createApp().listen(port, (e) => {
  if (e) { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. The app may already be running in another window.` : `Couldn’t start: ${e.message}`); process.exit(1); }
  console.log(`Running, with a made-up business.\nYou:   http://localhost:${port}/staff   password: demo-password`);
  for (const x of D.all('SELECT * FROM shops WHERE active=1')) console.log(`Shop:  http://localhost:${port}/#${x.code}   ${x.name}`);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.closeAllConnections(); D.close(); process.exit(0); });

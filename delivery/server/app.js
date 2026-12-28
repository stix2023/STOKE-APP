import express from 'express';
import compression from 'compression';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as D from './db.js';
import * as C from './core.js';

const { bad } = C;
const pub = path.resolve(import.meta.dirname, '../public');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const YEAR = 365 * 864e5;

/* ---- Operator password ---- */
function hash(pw) { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`; }
function matches(pw, stored) { const [salt, key] = stored.split(':'); return crypto.timingSafeEqual(crypto.scryptSync(String(pw ?? ''), salt, 32), Buffer.from(key, 'hex')); }
/** Uses APP_PASSWORD if set; otherwise makes one up on first start and returns it to be shown once. */
export function initPassword(given = process.env.APP_PASSWORD) {
  const now = D.setting('password');
  if (given) { if (!now || !matches(given, now)) { D.setSetting('password', hash(given)); D.run('DELETE FROM sessions'); } return null; }
  if (now) return null;
  const pw = crypto.randomBytes(9).toString('base64url'); D.setSetting('password', hash(pw)); return pw;
}

/** Slows down guessing: so many wrong tries per address every 15 minutes. */
function limiter(max) {
  const fails = new Map();
  setInterval(() => fails.clear(), 15 * 60000).unref();
  return {
    check(req) { if ((fails.get(req.ip) ?? 0) >= max) throw bad('Too many tries. Wait 15 minutes and try again.', 429); },
    fail(req) { fails.set(req.ip, (fails.get(req.ip) ?? 0) + 1); },
  };
}

/** The offline copy of the shop page is replaced as one set whenever any file in it changes. */
const SHELL = ['/', '/shop.js', '/lib.js', '/style.css', '/icon.svg', '/manifest.webmanifest'];
function serviceWorker() {
  const v = sha(SHELL.map((f) => fs.readFileSync(path.join(pub, f === '/' ? 'index.html' : f))).join('\n')).slice(0, 12);
  return fs.readFileSync(path.join(pub, 'sw.js'), 'utf8').replace("'%VERSION%'", `'${v}'`).replace("'%SHELL%'", JSON.stringify(SHELL));
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by'); app.set('trust proxy', 1);
  app.use(compression());
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    });
    next();
  });
  const worker = serviceWorker();
  app.get('/sw.js', (req, res) => res.set('Cache-Control', 'no-cache').type('js').send(worker));
  app.get('/staff', (req, res) => res.set('Cache-Control', 'no-cache').sendFile('staff.html', { root: pub }));
  app.use(express.static(pub, { setHeaders: (r) => r.set('Cache-Control', 'no-cache') }));
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, express.json({ limit: '1mb' }), (req, res, next) => { req.body ??= {}; next(); });

  /* ---- Shops: every request carries the shop's own code ---- */
  const shopTries = limiter(30);
  const shopApi = express.Router();
  shopApi.use((req, res, next) => {
    shopTries.check(req);
    req.shop = C.shopByCode((req.headers.authorization ?? '').replace(/^Bearer /, ''));
    if (!req.shop) { shopTries.fail(req); throw bad('That code isn’t right. Check it, or ask us for a new one.', 401); }
    next();
  });
  const mine = (req) => { const o = C.order(+req.params.id); if (o.shop_id !== req.shop.id) throw bad('No such order', 404); return o.id; };
  const myOrder = (id) => C.shopView(C.order(id));
  shopApi.get('/home', (req, res) => {
    const { business, phone, payInfo } = C.settings(); const { id, name, place } = req.shop;
    res.json({
      business, phone, payInfo, shop: { id, name, place }, orders: C.orders('shop_id=?', id).slice(0, 60).map(C.shopView),
      products: C.products(true).map((p) => ({ id: p.id, name: p.name, unit: p.unit, category: p.category, price: p.price })),
    });
  });
  shopApi.post('/orders', (req, res) => res.json(myOrder(C.createOrder(req.shop.id, req.body))));
  shopApi.post('/orders/:id/accept', (req, res) => { const id = mine(req); C.accept(id, req.body.version, 'shop'); res.json(myOrder(id)); });
  shopApi.post('/orders/:id/receive', (req, res) => { const id = mine(req); C.receive(id, req.body, 'shop'); res.json(myOrder(id)); });
  shopApi.post('/orders/:id/cancel', (req, res) => { const id = mine(req); C.cancel(id, 'Cancelled by the shop', 'shop'); res.json(myOrder(id)); });
  app.use('/api/shop', shopApi);

  /* ---- Operator ---- */
  const staff = express.Router(); const staffTries = limiter(10);
  staff.use((req, res, next) => { // only this site's own pages may change anything
    if (req.method === 'GET' || !req.headers.origin) return next();
    let host; try { host = new URL(req.headers.origin).host; } catch { host = null; }
    if (host !== req.headers.host && host !== req.headers['x-forwarded-host']) throw bad('Request came from another site', 403);
    next();
  });
  const signIn = (req, res) => {
    const t = crypto.randomBytes(32).toString('base64url');
    D.run('DELETE FROM sessions WHERE seen<?', Date.now() - 60 * 864e5); D.run('INSERT INTO sessions VALUES(?,?)', sha(t), Date.now());
    res.cookie('supply', t, { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: YEAR, path: '/api/staff' });
  };
  staff.post('/login', (req, res) => {
    staffTries.check(req);
    if (!matches(req.body.password, D.setting('password'))) { staffTries.fail(req); throw bad('That password isn’t right', 401); }
    signIn(req, res); res.json({ ok: true });
  });
  staff.use((req, res, next) => {
    const t = /(?:^|;\s*)supply=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    const s = t && D.get('SELECT * FROM sessions WHERE token=?', sha(t));
    if (!s || s.seen < Date.now() - 60 * 864e5) throw bad('Please sign in', 401);
    if (Date.now() - s.seen > 864e5) D.run('UPDATE sessions SET seen=? WHERE token=?', Date.now(), s.token);
    req.token = s.token; next();
  });
  staff.post('/logout', (req, res) => { D.run('DELETE FROM sessions WHERE token=?', req.token); res.json({ ok: true }); });
  staff.post('/password', (req, res) => {
    if (process.env.APP_PASSWORD) throw bad('The password is set by APP_PASSWORD on the server. Change it there.');
    if (!matches(req.body.old, D.setting('password'))) throw bad('Your current password isn’t right');
    if (typeof req.body.password !== 'string' || req.body.password.length < 10) throw bad('Use at least 10 characters');
    D.setSetting('password', hash(req.body.password)); D.run('DELETE FROM sessions'); signIn(req, res); res.json({ ok: true });
  });

  const id = (req) => +req.params.id;
  const change = (route, fn) => staff.post(route, (req, res) => { fn(id(req), req.body, req); res.json({ ok: true }); });
  staff.get('/board', (req, res) => res.json(C.board()));
  staff.get('/orders', (req, res) => res.json(C.orders()));
  staff.post('/orders', (req, res) => res.json({ id: C.createOrder(+req.body.shop_id, req.body, 'you') }));
  staff.get('/orders/:id', (req, res) => res.json({ ...C.orderDetail(id(req)), guide: C.products(false).map((p) => ({ id: p.id, price: p.price })) }));
  change('/orders/:id/quote', C.quote);
  change('/orders/:id/accept', (o, b) => C.accept(o, b.version, 'you'));
  change('/orders/:id/pay', C.pay);
  change('/orders/:id/credit', C.useCredit);
  change('/orders/:id/payments/:pid/remove', (o, b, req) => C.removePayment(o, +req.params.pid));
  change('/orders/:id/buy', (o, b) => C.buy(o, b.items));
  change('/orders/:id/load', (o, b) => C.load(o, b.shipment_id));
  change('/orders/:id/arrive', C.arrive);
  change('/orders/:id/receive', (o, b) => C.receive(o, b, 'you'));
  change('/orders/:id/resolve', C.resolve);
  change('/orders/:id/cancel', (o, b) => C.cancel(o, b.reason, 'you'));

  staff.get('/shops', (req, res) => res.json(D.all('SELECT * FROM shops ORDER BY active DESC,name')));
  staff.get('/shops/:id', (req, res) => res.json({ ...C.shop(id(req)), orders: C.orders('shop_id=?', id(req)) }));
  staff.post('/shops', (req, res) => res.json({ id: C.saveShop(req.body) }));
  change('/shops/:id', (s, b) => C.saveShop(b, s));
  change('/shops/:id/code', C.replaceCode);

  staff.get('/products', (req, res) => res.json(C.products(false)));
  staff.post('/products', (req, res) => res.json({ id: C.saveProduct(req.body) }));
  change('/products/:id', (p, b) => C.saveProduct(b, p));

  staff.get('/shipments', (req, res) => res.json(C.shipments()));
  staff.get('/shipments/:id', (req, res) => res.json({ ...C.shipment(id(req)), ready: C.orders("status='bought' AND shipment_id IS NULL") }));
  staff.post('/shipments', (req, res) => res.json({ id: C.saveShipment(req.body) }));
  change('/shipments/:id', (s, b) => C.saveShipment(b, s));
  change('/shipments/:id/depart', C.depart);
  change('/shipments/:id/undo', C.undoDepart);
  change('/shipments/:id/arrive', C.arriveAll);

  staff.get('/shopping', (req, res) => res.json(C.shoppingList()));
  staff.get('/money', (req, res) => res.json(C.money()));
  staff.get('/settings', (req, res) => res.json(C.settings()));
  staff.post('/settings', (req, res) => { C.saveSettings(req.body); res.json({ ok: true }); });
  staff.get('/backup', (req, res) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'supply-backup-')); const f = path.join(dir, 'copy.db');
    D.copyTo(f); res.download(f, `supply-${new Date().toISOString().slice(0, 10)}.db`, () => fs.rmSync(dir, { recursive: true, force: true }));
  });
  app.use('/api/staff', staff);

  app.use('/api', () => { throw bad('Not found', 404); });
  app.use((req, res) => res.redirect('/'));
  app.use((e, req, res, next) => {
    if (res.headersSent) return next(e);
    const status = e.expected ? e.status : e.type ? 400 : 500;
    if (status === 500) console.error(e);
    res.status(status).json({ error: e.expected ? e.message : status === 400 ? 'That request couldn’t be read' : 'Something went wrong on our side. Try again.' });
  });
  return app;
}

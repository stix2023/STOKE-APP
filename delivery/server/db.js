import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

let db;
let dir;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shops(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
  province TEXT NOT NULL DEFAULT '', place TEXT NOT NULL, landing TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'Other',
  price INTEGER, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS shipments(
  id INTEGER PRIMARY KEY, mode TEXT NOT NULL, carrier TEXT NOT NULL, destination TEXT NOT NULL, departs TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '', cost INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'planned', departed_at INTEGER);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL REFERENCES shops(id), client_id TEXT, status TEXT NOT NULL DEFAULT 'new',
  note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 0,
  freight INTEGER, fee INTEGER, quote_note TEXT NOT NULL DEFAULT '', credit INTEGER NOT NULL DEFAULT 0,
  shipment_id INTEGER REFERENCES shipments(id), problem TEXT, problem_open INTEGER NOT NULL DEFAULT 0, reason TEXT,
  accepted_at INTEGER, paid_at INTEGER, bought_at INTEGER, collected_at INTEGER, UNIQUE(shop_id, client_id));
CREATE TABLE IF NOT EXISTS items(
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER, name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '', qty INTEGER NOT NULL, price INTEGER, got INTEGER, cost INTEGER, received INTEGER);
CREATE INDEX IF NOT EXISTS items_order ON items(order_id);
CREATE TABLE IF NOT EXISTS payments(
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), amount INTEGER NOT NULL,
  method TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS payments_order ON payments(order_id);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), at INTEGER NOT NULL, who TEXT NOT NULL, text TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS events_order ON events(order_id);
`;

// Common canteen goods. Prices stay empty until the operator sets real ones.
const STARTER = [
  ['Food', 'Rice', '20 kg bag'], ['Food', 'Rice', '10 kg bag'], ['Food', 'Flour', '25 kg bag'], ['Food', 'Sugar', '25 kg bag'],
  ['Food', 'Instant noodles', 'carton'], ['Food', 'Tinned tuna', 'carton'], ['Food', 'Biscuits', 'carton'],
  ['Food', 'Cooking oil', 'carton'], ['Food', 'Salt', 'carton'], ['Food', 'Tea', 'carton'], ['Food', 'Milk powder', 'carton'],
  ['Household', 'Laundry soap', 'carton'], ['Household', 'Bath soap', 'carton'], ['Household', 'Matches', 'carton'],
  ['Household', 'Toilet paper', 'bale'], ['Household', 'Batteries', 'box'], ['Household', 'Solar light', 'each'],
  ['Hardware', 'Nails', '5 kg box'], ['Hardware', 'Roofing iron', 'sheet'], ['Hardware', 'Cement', '40 kg bag'],
  ['School', 'Exercise books', 'pack'], ['School', 'Pens', 'box'],
];

export function open(dataDir) {
  if (db) close();
  dir = dataDir;
  fs.mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(path.join(dir, 'supply.db'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  db.exec(SCHEMA);
  if (!setting('started')) {
    tx(() => {
      for (const [category, name, unit] of STARTER) run('INSERT INTO products(category,name,unit) VALUES(?,?,?)', category, name, unit);
      setSetting('started', Date.now());
    });
  }
}
export function close() { db?.close(); db = null; }

export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const get = (sql, ...p) => db.prepare(sql).get(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);

let depth = 0;
/** Everything inside happens, or none of it does. */
export function tx(fn) {
  if (depth) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth = 1;
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } finally { depth = 0; }
}

export function setting(key) { const r = get('SELECT value FROM settings WHERE key=?', key); return r ? JSON.parse(r.value) : null; }
export function setSetting(key, value) {
  run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));
}

/** Writes one complete copy per day and keeps the newest 14. */
export function backup() {
  const to = path.join(dir, 'backups');
  fs.mkdirSync(to, { recursive: true });
  const file = path.join(to, `supply-${new Date().toISOString().slice(0, 10)}.db`);
  if (!fs.existsSync(file)) copyTo(file);
  const old = fs.readdirSync(to).filter((f) => /^supply-.*\.db$/.test(f)).sort().slice(0, -14);
  for (const f of old) fs.rmSync(path.join(to, f));
}
export function copyTo(file) { db.prepare('VACUUM INTO ?').run(file); }

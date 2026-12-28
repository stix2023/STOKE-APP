import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { clock, studyDay } from './time.js';

let db; let cache = new Map(); let dataDir = null; let depth = 0; let settingsCache = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, created INTEGER, seen INTEGER);
CREATE TABLE IF NOT EXISTS presets(id INTEGER PRIMARY KEY, name TEXT NOT NULL, config TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS decks(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  preset INTEGER NOT NULL DEFAULT 1, filtered TEXT, extra TEXT, description TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS notetypes(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, cloze INTEGER NOT NULL DEFAULT 0,
  fields TEXT NOT NULL, templates TEXT NOT NULL, css TEXT NOT NULL, sortf INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, guid TEXT NOT NULL UNIQUE, ntid INTEGER NOT NULL, mod INTEGER NOT NULL,
  tags TEXT NOT NULL DEFAULT ' ', flds TEXT NOT NULL, sfld TEXT NOT NULL, first TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cards(id INTEGER PRIMARY KEY, nid INTEGER NOT NULL, did INTEGER NOT NULL, odid INTEGER NOT NULL DEFAULT 0,
  ord INTEGER NOT NULL, state INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT 0, ivl INTEGER NOT NULL DEFAULT 0,
  stability REAL, difficulty REAL, step INTEGER NOT NULL DEFAULT 0, reps INTEGER NOT NULL DEFAULT 0, lapses INTEGER NOT NULL DEFAULT 0,
  flag INTEGER NOT NULL DEFAULT 0, suspended INTEGER NOT NULL DEFAULT 0, buried INTEGER NOT NULL DEFAULT -1,
  fpos INTEGER NOT NULL DEFAULT 0, last_review INTEGER);
CREATE TABLE IF NOT EXISTS revlog(id INTEGER PRIMARY KEY, cid INTEGER NOT NULL, did INTEGER NOT NULL, rating INTEGER NOT NULL,
  prev INTEGER NOT NULL, kind INTEGER NOT NULL, ivl INTEGER NOT NULL, last_ivl INTEGER NOT NULL, stability REAL, difficulty REAL,
  time_ms INTEGER NOT NULL, day INTEGER NOT NULL, imported INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS streak_days(day INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS focus(id INTEGER PRIMARY KEY, did INTEGER, ms INTEGER NOT NULL, planned INTEGER NOT NULL, segs TEXT NOT NULL,
  completed INTEGER NOT NULL, day INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS push_subs(endpoint TEXT PRIMARY KEY, json TEXT NOT NULL, label TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS notif_log(day INTEGER NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(day, kind));
CREATE INDEX IF NOT EXISTS ix_cards_nid ON cards(nid);
CREATE INDEX IF NOT EXISTS ix_cards_q ON cards(did, state, due);
CREATE INDEX IF NOT EXISTS ix_notes_nt ON notes(ntid);
CREATE INDEX IF NOT EXISTS ix_notes_first ON notes(first);
CREATE INDEX IF NOT EXISTS ix_rev_cid ON revlog(cid);
CREATE INDEX IF NOT EXISTS ix_rev_day ON revlog(day);
`;
const UNDO_TABLES = ['presets', 'decks', 'notetypes', 'notes', 'cards', 'revlog', 'streak_days', 'focus'];

export const DEFAULT_PRESET = {
  newPerDay: 20, reviewsPerDay: 200, learnSteps: '1m 10m', relearnSteps: '10m',
  retention: 0.9, maxInterval: 36500, params: [], leechThreshold: 8, leechAction: 'suspend',
  buryNew: false, buryReview: false, newOrder: 'position', newMix: 'mix', reviewOrder: 'due',
  autoplay: true, showTimer: false, maxAnswerSecs: 60,
};
export const DEFAULT_SETTINGS = {
  tz: null, rollover: 4, learnAhead: 20, goal: 1, theme: 'auto',
  reminderOn: true, reminderTime: '18:00', warnOn: true, warnTime: '21:00', celebrateOn: true,
  quietFrom: '22:30', quietTo: '07:00',
  focusMin: 25, breakMin: 5, longMin: 15, longEvery: 4, autoBreak: true, autoFocus: false, focusSound: true, focusNotify: true,
};

function stmt(sql) {
  let s = cache.get(sql);
  if (!s) { s = db.prepare(sql); if (cache.size > 400) cache.clear(); cache.set(sql, s); }
  return s;
}
export const all = (sql, ...p) => stmt(sql).all(...p);
export const get = (sql, ...p) => stmt(sql).get(...p);
export const run = (sql, ...p) => stmt(sql).run(...p);
export const exec = (sql) => db.exec(sql);
export const dir = () => dataDir;
export const mediaDir = () => path.join(dataDir, 'media');

export const stripHtml = (s) => s.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(div|p|li)>/gi, ' ')
  .replace(/<img[^>]*?src=["']?([^"'> ]+)[^>]*>/gi, ' $1 ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();

export function open(directory) {
  dataDir = directory;
  fs.mkdirSync(path.join(directory, 'media'), { recursive: true });
  db = new DatabaseSync(path.join(directory, 'stoke.db'));
  cache = new Map(); depth = 0; settingsCache = null;
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;');
  db.exec(SCHEMA);
  db.function('strip_html', { deterministic: true }, (s) => stripHtml(String(s ?? '')));
  db.function('nth_field', { deterministic: true }, (f, i) => String(f).split('\x1f')[Number(i)] ?? '');
  db.function('re_match', { deterministic: true }, (p, s) => { try { return new RegExp(p, 'i').test(s) ? 1 : 0; } catch { return 0; } });
  // Deterministic shuffle key so "random" order is stable within a day.
  db.function('mix_hash', { deterministic: true }, (a, b) => hash(`${a}:${b}`));
  setupUndo();
  seed();
}
export function close() { db.close(); cache = new Map(); }
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}

export function tx(fn) {
  if (depth) return fn();
  db.exec('BEGIN IMMEDIATE'); depth++;
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); settingsCache = null; throw e; }
  finally { depth--; }
}

/* ---- Undo: triggers record inverse SQL for every change made inside undoable() ---- */
function setupUndo() {
  db.exec(`CREATE TEMP TABLE undo_state(active INTEGER); INSERT INTO undo_state VALUES(0);
    CREATE TEMP TABLE undo_log(seq INTEGER PRIMARY KEY, grp INTEGER, sql TEXT);
    CREATE TEMP TABLE undo_groups(id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT, meta TEXT);`);
  for (const t of UNDO_TABLES) {
    const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
    const vals = cols.map((c) => `quote(OLD.${c})`).join(`||','||`);
    const sets = cols.map((c) => `'${c}='||quote(OLD.${c})`).join(`||','||`);
    const ins = `INSERT INTO undo_log(grp,sql) SELECT active,`;
    const when = 'WHEN (SELECT active FROM undo_state)>0';
    db.exec(`
      CREATE TEMP TRIGGER u_${t}_i AFTER INSERT ON main.${t} ${when} BEGIN ${ins} 'DELETE FROM ${t} WHERE rowid='||NEW.rowid FROM undo_state; END;
      CREATE TEMP TRIGGER u_${t}_u AFTER UPDATE ON main.${t} ${when} BEGIN ${ins} 'UPDATE ${t} SET '||${sets}||' WHERE rowid='||NEW.rowid FROM undo_state; END;
      CREATE TEMP TRIGGER u_${t}_d AFTER DELETE ON main.${t} ${when} BEGIN ${ins} 'INSERT INTO ${t}(${cols.join(',')}) VALUES('||${vals}||')' FROM undo_state; END;`);
  }
}
export function undoable(label, fn, meta = null) {
  return tx(() => {
    if (get('SELECT active a FROM undo_state').a) return fn();
    const id = Number(run('INSERT INTO undo_groups(label,meta) VALUES(?,?)', label, meta && JSON.stringify(meta)).lastInsertRowid);
    run('UPDATE undo_state SET active=?', id);
    const r = fn();
    run('UPDATE undo_state SET active=0');
    if (!get('SELECT 1 x FROM undo_log WHERE grp=? LIMIT 1', id)) run('DELETE FROM undo_groups WHERE id=?', id);
    const old = get('SELECT id FROM undo_groups ORDER BY id DESC LIMIT 1 OFFSET 50');
    if (old) { run('DELETE FROM undo_log WHERE grp<=?', old.id); run('DELETE FROM undo_groups WHERE id<=?', old.id); }
    return r;
  });
}
export const undoLabel = () => get('SELECT label FROM undo_groups ORDER BY id DESC LIMIT 1')?.label ?? null;
export function undo() {
  return tx(() => {
    const g = get('SELECT * FROM undo_groups ORDER BY id DESC LIMIT 1');
    if (!g) return null;
    for (const r of all('SELECT sql FROM undo_log WHERE grp=? ORDER BY seq DESC', g.id)) db.exec(r.sql);
    run('DELETE FROM undo_log WHERE grp=?', g.id); run('DELETE FROM undo_groups WHERE id=?', g.id);
    return { label: g.label, meta: g.meta && JSON.parse(g.meta) };
  });
}
export function clearUndo() { run('DELETE FROM undo_log'); run('DELETE FROM undo_groups'); }

/* ---- Settings ---- */
export function getRaw(key) { const r = get('SELECT value FROM settings WHERE key=?', key); return r ? JSON.parse(r.value) : undefined; }
export function setRaw(key, v) { run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(v)); settingsCache = null; }
export function settings() { return (settingsCache ??= { ...DEFAULT_SETTINGS, ...(getRaw('app') || {}) }); }
export const tz = () => settings().tz || 'UTC';
export const dayOf = (ms) => studyDay(ms, tz(), settings().rollover);
export const today = () => dayOf(clock.now());

/** Timestamp-style unique id, as Anki uses. */
export function newId(table) {
  const m = get(`SELECT max(id) m FROM ${table}`).m || 0;
  return Math.max(clock.now(), m + 1);
}

/* ---- First-run content ---- */
const CSS = `.card {
  font-family: arial, sans-serif;
  font-size: 22px;
  line-height: 1.5;
  text-align: center;
}
`;
const CLOZE_CSS = `${CSS}.cloze { font-weight: bold; color: #1f7ae0; }\n.nightMode .cloze { color: #7db8ff; }\n`;
const hr = '{{FrontSide}}\n\n<hr id=answer>\n\n';
export const STOCK = [
  { name: 'Basic', fields: ['Front', 'Back'], templates: [{ name: 'Card 1', qfmt: '{{Front}}', afmt: `${hr}{{Back}}` }], css: CSS },
  { name: 'Basic (and reversed card)', fields: ['Front', 'Back'], templates: [{ name: 'Card 1', qfmt: '{{Front}}', afmt: `${hr}{{Back}}` }, { name: 'Card 2', qfmt: '{{Back}}', afmt: `${hr}{{Front}}` }], css: CSS },
  { name: 'Basic (optional reversed card)', fields: ['Front', 'Back', 'Add Reverse'], templates: [{ name: 'Card 1', qfmt: '{{Front}}', afmt: `${hr}{{Back}}` }, { name: 'Card 2', qfmt: '{{#Add Reverse}}{{Back}}{{/Add Reverse}}', afmt: `${hr}{{Front}}` }], css: CSS },
  { name: 'Basic (type in the answer)', fields: ['Front', 'Back'], templates: [{ name: 'Card 1', qfmt: '{{Front}}\n\n{{type:Back}}', afmt: '{{Front}}\n\n<hr id=answer>\n\n{{type:Back}}' }], css: CSS },
  { name: 'Cloze', cloze: 1, fields: ['Text', 'Back Extra'], templates: [{ name: 'Cloze', qfmt: '{{cloze:Text}}', afmt: '{{cloze:Text}}<br>\n{{Back Extra}}' }], css: CLOZE_CSS },
  { name: 'Image Occlusion', cloze: 1, fields: ['Occlusion', 'Image', 'Header', 'Back Extra', 'Comments'], sortf: 1, css: CSS, templates: [{ name: 'Image Occlusion',
    qfmt: '{{#Header}}<div>{{Header}}</div>{{/Header}}\n<div style="display: none">{{cloze:Occlusion}}</div>\n<div id="image-occlusion-container">{{Image}}</div>',
    afmt: '{{#Header}}<div>{{Header}}</div>{{/Header}}\n<div style="display: none">{{cloze:Occlusion}}</div>\n<div id="image-occlusion-container">{{Image}}</div>\n{{#Back Extra}}<div>{{Back Extra}}</div>{{/Back Extra}}' }] },
];
function seed() {
  if (get('SELECT 1 x FROM presets')) return;
  tx(() => {
    run('INSERT INTO presets VALUES(1,?,?)', 'Default', JSON.stringify(DEFAULT_PRESET));
    run('INSERT INTO decks(id,name) VALUES(1,?)', 'Default');
    for (const n of STOCK) {
      run('INSERT INTO notetypes(id,name,cloze,fields,templates,css,sortf) VALUES(?,?,?,?,?,?,?)', newId('notetypes'), n.name, n.cloze || 0,
        JSON.stringify(n.fields.map((name) => ({ name }))), JSON.stringify(n.templates), n.css, n.sortf || 0);
    }
  });
}
export function vacuumInto(file) { fs.rmSync(file, { force: true }); db.prepare('VACUUM INTO ?').run(file); }

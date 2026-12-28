// The collection: judgments, their passages, and the search index.
import fs from 'node:fs'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite';
import { toPassages, bad } from './text.js';

let db; const stmts = new Map();
const q = (sql) => { let s = stmts.get(sql); if (!s) stmts.set(sql, s = db.prepare(sql)); return s; };
export const all = (sql, ...p) => q(sql).all(...p); export const get = (sql, ...p) => q(sql).get(...p); export const run = (sql, ...p) => q(sql).run(...p);

export function open(dir) {
  close(); fs.mkdirSync(dir, { recursive: true }); db = new DatabaseSync(path.join(dir, 'cases.db'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY, name TEXT NOT NULL, citation TEXT NOT NULL UNIQUE COLLATE NOCASE, court TEXT NOT NULL, date TEXT NOT NULL, topics TEXT NOT NULL, source TEXT NOT NULL, sample INTEGER NOT NULL, added INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS passages(id INTEGER PRIMARY KEY, cid INTEGER NOT NULL REFERENCES cases(id) ON DELETE CASCADE, seq INTEGER NOT NULL, para INTEGER, text TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS passages_case ON passages(cid, seq);
    CREATE VIRTUAL TABLE IF NOT EXISTS pfts USING fts5(text, tokenize='porter unicode61');
    CREATE VIRTUAL TABLE IF NOT EXISTS cfts USING fts5(name, topics, tokenize='porter unicode61');
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, made INTEGER NOT NULL);`);
}
export function close() { stmts.clear(); db?.close(); db = null; }
export const meta = (k) => get('SELECT v FROM meta WHERE k=?', k)?.v; export const setMeta = (k, v) => run('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, v);
function tx(fn) { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }

export const validDate = (d) => /^\d{4}$/.test(d) || (/^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d));
export function addCase(c) {
  const f = {}; for (const k of ['name', 'citation', 'court', 'date', 'topics', 'source']) f[k] = String(c[k] ?? '').replace(/\s+/g, ' ').trim();
  if (!f.name) throw bad('Add the case name.'); if (!f.citation) throw bad('Add the citation or file number.'); if (!f.court) throw bad('Add the court.');
  if (!validDate(f.date)) throw bad('Write the date as YYYY-MM-DD, or just the year.');
  if (f.source && !/^https?:\/\/\S+$/i.test(f.source)) throw bad('The link must start with http:// or https://');
  const ps = toPassages(c.text ?? ''); if (!ps.length) throw bad('The judgment text is empty.');
  if (get('SELECT 1 x FROM cases WHERE citation=?', f.citation)) throw bad(`A judgment cited as ${f.citation} is already in the collection.`, 409);
  return tx(() => {
    const id = Number(run('INSERT INTO cases(name,citation,court,date,topics,source,sample,added) VALUES(?,?,?,?,?,?,?,?)', f.name, f.citation, f.court, f.date, f.topics, f.source, c.sample ? 1 : 0, Date.now()).lastInsertRowid);
    run('INSERT INTO cfts(rowid,name,topics) VALUES(?,?,?)', id, f.name, f.topics);
    ps.forEach((p, i) => { const r = run('INSERT INTO passages(cid,seq,para,text) VALUES(?,?,?,?)', id, i, p.para, p.text); run('INSERT INTO pfts(rowid,text) VALUES(?,?)', r.lastInsertRowid, p.text); });
    return id;
  });
}
export const deleteCase = (id) => tx(() => { run('DELETE FROM pfts WHERE rowid IN (SELECT id FROM passages WHERE cid=?)', id); run('DELETE FROM cfts WHERE rowid=?', id); return run('DELETE FROM cases WHERE id=?', id).changes > 0; });
export function getCase(id) { const c = get('SELECT * FROM cases WHERE id=?', id); return c ? { ...c, sample: !!c.sample, passages: all('SELECT seq,para,text FROM passages WHERE cid=? ORDER BY seq', id) } : null; }
export const listCases = () => all('SELECT id,name,citation,court,date,sample FROM cases ORDER BY sample, date DESC, name');

// Samples are only for trying the site: they stop counting once there is a real judgment.
const LIVE = 'c.sample=(SELECT min(sample) FROM cases)';
export function info() { const r = get(`SELECT count(*) n, max(sample) s, min(substr(date,1,4)) a, max(substr(date,1,4)) b FROM cases c WHERE ${LIVE}`); return { count: r.n, samples: !!r.s, from: r.a, to: r.b, courts: all(`SELECT DISTINCT court FROM cases c WHERE ${LIVE} ORDER BY court`).map((x) => x.court) }; }

const STOP = new Set('a an and are as at be been but by for from had has have he her his i if in into is it its me my no not of on or our she so that the their them there they this to us was we were what when which who will with would you your'.split(' '));
const match = (s) => [...new Set(String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])].filter((w) => w.length > 1 && !STOP.has(w)).slice(0, 60).map((w) => `"${w}"`).join(' OR ');

const WHERE = `${LIVE} AND (?='' OR c.court=?) AND CAST(substr(c.date,1,4) AS INTEGER) BETWEEN ? AND ?`;
export const caseIds = ({ court, from, to } = {}) => all(`SELECT id FROM cases c WHERE ${WHERE}`, court || '', court || '', from || 0, to || 9999).map((r) => r.id);

/** Ranks cases over several searches at once; a case that does well in many beats one lucky hit. */
export function retrieve(queries, { court, from, to } = {}) {
  const args = [court || '', court || '', from || 0, to || 9999]; const where = WHERE; const found = new Map();
  const add = (id, rank, seq) => { const f = found.get(id) || { id, score: 0, hits: new Map() }; found.set(id, f); f.score += 1 / (20 + rank); if (seq !== undefined) f.hits.set(seq, (f.hits.get(seq) || 0) + 1 / (20 + rank)); return f; };
  for (const m of queries.map(match).filter(Boolean)) {
    const seen = new Map();
    for (const r of all(`SELECT p.cid, p.seq FROM pfts JOIN passages p ON p.id=pfts.rowid JOIN cases c ON c.id=p.cid WHERE pfts MATCH ? AND ${where} ORDER BY bm25(pfts) LIMIT 80`, m, ...args)) {
      if (!seen.has(r.cid)) { seen.set(r.cid, seen.size); add(r.cid, seen.size - 1, r.seq); } else { const h = found.get(r.cid).hits; h.set(r.seq, (h.get(r.seq) || 0) + 0.01); }
    }
    all(`SELECT c.id FROM cfts JOIN cases c ON c.id=cfts.rowid WHERE cfts MATCH ? AND ${where} ORDER BY bm25(cfts) LIMIT 20`, m, ...args).forEach((r, i) => add(r.id, i));
  }
  return [...found.values()].sort((a, b) => b.score - a.score).map((f) => ({ id: f.id, hits: [...f.hits].sort((a, b) => b[1] - a[1]).map(([s]) => s) }));
}

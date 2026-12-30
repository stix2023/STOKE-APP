// Merges another device's copy of the database into this one. For anything changed on both, the later change wins.
// Things that exist only once by name (decks, note types, the same imported note) are joined together.
import * as D from './db.js';
import * as N from './notes.js';
import * as Q from './queue.js';
import { bad } from './notes.js';
const { all, get, run, prep, SYNC_TABLES } = D;

/** A copy made by an older version may lack newer tables; leave ours alone then. */
const shared = () => Object.entries(SYNC_TABLES).filter(([t]) => prep("SELECT 1 x FROM r.sqlite_master WHERE type='table' AND name=?").get(t));
const cols = (t) => { const theirs = new Set(prep(`PRAGMA r.table_info(${t})`).all().map((c) => c.name)); return prep(`PRAGMA main.table_info(${t})`).all().map((c) => c.name).filter((c) => theirs.has(c)); };
const at = (side, t, id) => `coalesce((SELECT at FROM ${side}.sync_log WHERE tbl='${t}' AND id=${id}),0)`;
const APP = "SELECT value v FROM %.settings WHERE key='app'"; const app = (side) => prep(APP.replace('%', side)).get()?.v;

/** `join`: first time this device meets the shared copy. `replace`: take the shared copy exactly as it is. Returns whether anything here changed. */
export function merge(file, { join = false, replace = false } = {}) {
  prep('ATTACH ? AS r').run(file);
  try { return D.tx(() => { D.tracking(false); const changed = replace ? takeAll() : combine(join); D.tracking(true); repair(); if (changed) D.clearUndo(); return changed; }); }
  finally { prep('DETACH r').run(); }
}
function takeAll() {
  for (const [t] of shared()) { const c = cols(t).join(','); run(`DELETE FROM main.${t}`); prep(`INSERT INTO main.${t}(${c}) SELECT ${c} FROM r.${t}`).run(); }
  run('DELETE FROM main.sync_log'); prep('INSERT INTO main.sync_log SELECT * FROM r.sync_log').run(); const a = app('r'); if (a) D.setRaw('app', JSON.parse(a)); return true;
}
function combine(join) {
  D.exec('CREATE TEMP TABLE IF NOT EXISTS win(tbl TEXT, id INTEGER, PRIMARY KEY(tbl,id)) WITHOUT ROWID; DELETE FROM win;'); let changed = 0; const keys = (x) => JSON.parse(x.fields).map(N.fieldKey); const fieldsWere = new Map(all('SELECT id,fields FROM notetypes').map((x) => [x.id, keys(x)])); const mine = app('main'), theirs = app('r');
  if (theirs && theirs !== mine && (join || prep(`SELECT ${at('r', 'settings', 0)}>=${at('main', 'settings', 0)} x`).get().x)) { D.setRaw('app', JSON.parse(theirs)); changed++; }
  for (const [t, k] of shared()) {
    const c = cols(t); const differs = c.map((x) => `m.${x} IS NOT x.${x}`).join(' OR ');
    prep(`INSERT INTO win SELECT '${t}', x.${k} FROM r.${t} x LEFT JOIN main.${t} m ON m.${k}=x.${k} WHERE (m.${k} IS NULL OR ${differs}) AND ${at('r', t, `x.${k}`)}>=${at('main', t, `x.${k}`)}`).run();
    changed += Number(prep(`DELETE FROM main.${t} WHERE ${k} IN (SELECT l.id FROM r.sync_log l WHERE l.tbl='${t}' AND l.del=1 AND l.at>=${at('main', t, 'l.id')})`).run().changes);
  }
  // Clear the way for renames, then deal with names that genuinely exist twice.
  for (const t of ['decks', 'notetypes']) prep(`UPDATE main.${t} SET name=char(1)||id WHERE id IN (SELECT id FROM win WHERE tbl='${t}')`).run();
  const twice = (t, c) => prep(`SELECT l.id l, x.id r FROM win w JOIN r.${t} x ON x.id=w.id JOIN main.${t} l ON l.${c}=x.${c} AND l.id<>x.id WHERE w.tbl='${t}'`).all(); const carry = [];
  D.tracking(true);
  const spare = (t, name) => { let i = 2; while (prep(`SELECT 1 x FROM main.${t} WHERE name=?`).get(`${name} ${i}`) || prep(`SELECT 1 x FROM r.${t} WHERE name=?`).get(`${name} ${i}`)) i++; return `${name} ${i}`; };
  for (const { l, r } of twice('decks', 'name')) {
    if (l === 1) { run('UPDATE decks SET name=? WHERE id=1', spare('decks', get('SELECT name n FROM decks WHERE id=1').n)); continue; } // deck 1 has to stay
    run('UPDATE cards SET did=? WHERE did=?', r, l); run('UPDATE cards SET odid=? WHERE odid=?', r, l); run('UPDATE revlog SET did=? WHERE did=?', r, l); run('UPDATE focus SET did=? WHERE did=?', r, l); run('DELETE FROM decks WHERE id=?', l);
  }
  for (const { l, r } of twice('notetypes', 'name')) {
    const a = get('SELECT * FROM main.notetypes WHERE id=?', l), b = prep('SELECT * FROM r.notetypes WHERE id=?').get(r); const f = (x) => JSON.stringify([x.cloze, JSON.parse(x.fields).map((y) => y.name), JSON.parse(x.templates).length]);
    if (f(a) === f(b)) { run('UPDATE notes SET ntid=? WHERE ntid=?', r, l); run('DELETE FROM notetypes WHERE id=?', l); } else run('UPDATE notetypes SET name=? WHERE id=?', spare('notetypes', a.name), l);
  }
  for (const { l, r } of twice('notes', 'guid')) {
    for (const c of all('SELECT * FROM cards WHERE nid=?', l)) {
      const o = prep('SELECT id,reps FROM r.cards WHERE nid=? AND ord=?').get(r, c.ord); if (!o) { run('UPDATE cards SET nid=? WHERE id=?', r, c.id); continue; }
      run('UPDATE revlog SET cid=? WHERE cid=?', o.id, c.id); if (c.reps > o.reps) carry.push([o.id, c]); run('DELETE FROM cards WHERE id=?', c.id);
    }
    run('DELETE FROM notes WHERE id=?', l);
  }
  D.tracking(false);
  for (const [t, k] of shared()) { const c = cols(t).join(','); changed += Number(prep(`INSERT OR REPLACE INTO main.${t}(${c}) SELECT ${c} FROM r.${t} WHERE ${k} IN (SELECT id FROM win WHERE tbl='${t}')`).run().changes); }
  prep('INSERT INTO main.sync_log SELECT * FROM r.sync_log WHERE true ON CONFLICT(tbl,id) DO UPDATE SET at=excluded.at,del=excluded.del WHERE excluded.at>=sync_log.at').run();
  D.tracking(true);
  // A note holds its fields by position, so notes from the side whose note type lost are put in the winner's field order.
  for (const x of prep('SELECT id,fields FROM r.notetypes').all()) {
    const mine = fieldsWere.get(x.id), theirs = keys(x); const now = get('SELECT sortf FROM notetypes WHERE id=?', x.id); if (!mine || !now || JSON.stringify(mine) === JSON.stringify(theirs)) continue;
    const won = get("SELECT 1 x FROM win WHERE tbl='notetypes' AND id=?", x.id); const [from, to] = won ? [mine, theirs] : [theirs, mine];
    const pos = to.map((k) => from.indexOf(k));
    const rows = won ? all('SELECT m.id,m.flds FROM main.notes m LEFT JOIN r.notes o ON o.id=m.id WHERE m.ntid=? AND (o.id IS NULL OR o.flds<>m.flds)', x.id) : all("SELECT id,flds FROM main.notes WHERE ntid=? AND id IN (SELECT id FROM win WHERE tbl='notes')", x.id);
    for (const n of rows) { const v = n.flds.split('\x1f'); N.saveFlds(n.id, pos.map((p) => v[p] ?? ''), now.sortf); }
  }
  for (const [id, c] of carry) run('UPDATE cards SET state=?,due=?,ivl=?,stability=?,difficulty=?,step=?,reps=?,lapses=?,last_review=? WHERE id=?', c.state, c.due, c.ivl, c.stability, c.difficulty, c.step, c.reps, c.lapses, c.last_review, id);
  return changed > 0;
}
/** One device may have deleted something the other was still using. Keep everything pointing somewhere real. */
function repair() {
  const c = cols('notetypes').join(','); prep(`INSERT OR IGNORE INTO main.notetypes(${c}) SELECT ${c} FROM r.notetypes WHERE id IN (SELECT ntid FROM main.notes) AND id NOT IN (SELECT id FROM main.notetypes)`).run();
  run('DELETE FROM notes WHERE ntid NOT IN (SELECT id FROM notetypes)'); run('DELETE FROM cards WHERE nid NOT IN (SELECT id FROM notes)');
  if (!get('SELECT 1 x FROM decks WHERE id=1')) run('INSERT INTO decks(id,name) VALUES(1,?)', get("SELECT 1 x FROM decks WHERE name='Default'") ? `Default ${Date.now()}` : 'Default');
  run('UPDATE decks SET preset=1 WHERE preset NOT IN (SELECT id FROM presets)');
  run('UPDATE cards SET did=odid,odid=0,fpos=0 WHERE odid<>0 AND did NOT IN (SELECT id FROM decks)'); run('UPDATE cards SET did=1 WHERE did NOT IN (SELECT id FROM decks)'); run('UPDATE cards SET odid=1 WHERE odid<>0 AND odid NOT IN (SELECT id FROM decks)');
  // A custom study deck can't hold other decks. If one does, it moves aside and a normal deck takes its place.
  for (const d of all('SELECT id,name FROM decks WHERE filtered IS NOT NULL')) if (N.subtree(d.id).length > 1) { let i = 2; while (N.deckByName(`${d.name} ${i}`)) i++; run('UPDATE decks SET name=? WHERE id=?', `${d.name} ${i}`, d.id); }
  for (const d of all("SELECT name FROM decks WHERE name LIKE '%::%'")) N.ensureDeck(d.name.split('::').slice(0, -1).join('::'));
  run('DELETE FROM docs WHERE id NOT IN (SELECT min(id) FROM docs GROUP BY file)');
  // The same card made separately on two devices: keep the one studied more.
  for (const g of all('SELECT nid,ord FROM cards GROUP BY nid,ord HAVING count(*)>1')) { const [keep, ...rest] = all('SELECT id FROM cards WHERE nid=? AND ord=? ORDER BY reps DESC,id', g.nid, g.ord); for (const x of rest) { run('UPDATE revlog SET cid=? WHERE cid=?', keep.id, x.id); run('DELETE FROM cards WHERE id=?', x.id); } }
  for (const n of all('SELECT id FROM notes WHERE id NOT IN (SELECT nid FROM cards)')) if (!N.generateCards(n.id, 1)) run('DELETE FROM notes WHERE id=?', n.id);
  // Reviews split across devices may add up to the goal.
  const t = D.today(); for (const d of all('SELECT day FROM revlog WHERE imported=0 AND day BETWEEN ? AND ? AND day NOT IN (SELECT day FROM streak_days) GROUP BY day HAVING count(*)>=?', t - 2, t, D.settings().goal)) run('INSERT INTO streak_days VALUES(?)', d.day);
  Q.updateToday();
}
export { bad };

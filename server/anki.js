// Import and export of Anki packages (.apkg / .colpkg), both the legacy and the current format.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { unzipSync, zipSync } from 'fflate';
import { all, get, run, tx, clearUndo, mediaDir, newId, today, dayOf, tz, settings, stripHtml, undoable } from './db.js';
import { color, bad, notetype, createNotetype, insertNote, generateCards, ensureDeck, subtree, chunk, inList, packTags } from './notes.js';
import { preset } from './queue.js';
import { replay, memoryFromSm2, parseSteps } from './sched.js';
import { clock, dayStart } from './time.js';

/* ---- Tiny protobuf reader: {fieldNumber: [values]} ---- */
export function proto(buf) {
  const o = {}; let i = 0;
  const varint = () => { let r = 0n, s = 0n, b; do { if (i >= buf.length) throw bad('This package is damaged'); b = buf[i++]; r |= BigInt(b & 127) << s; s += 7n; } while (b & 128); return r; };
  while (i < buf.length) {
    const key = Number(varint()); const f = key >> 3; let v;
    switch (key & 7) {
      case 0: v = Number(varint()); break;
      case 1: v = buf.readDoubleLE(i); i += 8; break;
      case 2: { const n = Number(varint()); v = buf.subarray(i, i + n); i += n; break; }
      case 5: v = buf.readFloatLE(i); i += 4; break;
      default: throw bad('This package is damaged');
    }
    (o[f] ??= []).push(v);
  }
  return o;
}
const str = (b) => (b ? Buffer.from(b).toString('utf8') : '');

/* ---- Media ---- */
export const safeName = (n) => path.basename(String(n).normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f\[\]]/g, '')).replace(/^\.+/, '').slice(-150) || 'file';
export function saveMedia(name, data) {
  let n = safeName(name); const file = path.join(mediaDir(), n);
  if (fs.existsSync(file)) {
    if (fs.readFileSync(file).equals(Buffer.from(data))) return n;
    const ext = path.extname(n); n = `${path.basename(n, ext)}-${crypto.createHash('sha1').update(data).digest('hex').slice(0, 10)}${ext}`;
  }
  fs.writeFileSync(path.join(mediaDir(), n), data); return n;
}
const unent = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
export function mediaRefs(text) {
  const out = new Set();
  for (const m of text.matchAll(/\[sound:(.+?)\]/g)) out.add(unent(m[1]));
  for (const m of text.matchAll(/<(?:img|audio|video|source|object)\b[^>]*?\b(?:src|data)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) { const s = unent(m[1] ?? m[2] ?? m[3]); out.add(s); try { out.add(decodeURIComponent(s)); out.add(decodeURIComponent(s.replace(/^\/media\//, ''))); } catch { /* not encoded */ } }
  for (const m of text.matchAll(/url\(\s*["']?([^"')]+)/gi)) out.add(m[1]);
  return out;
}

/* ---- Import ---- */
function readSource(files) {
  let bytes; let modern = false;
  if (files['collection.anki21b']) { bytes = zlib.zstdDecompressSync(files['collection.anki21b']); modern = true; } else bytes = files['collection.anki21'] || files['collection.anki2'];
  if (!bytes) throw bad('That file isn’t an Anki deck package');
  const tmp = path.join(os.tmpdir(), `stoke-${crypto.randomUUID()}.db`); fs.writeFileSync(tmp, bytes);
  try {
    if (modern) { // Anki's private "unicase" collation doesn't exist here; swap it in our temporary copy. Node 24 guards the schema by default.
      const fix = new DatabaseSync(tmp, { defensive: false }); fix.exec("PRAGMA writable_schema=ON; UPDATE sqlite_master SET sql=replace(sql,'COLLATE unicase','COLLATE NOCASE'); PRAGMA writable_schema=OFF;"); fix.close();
    }
    const s = new DatabaseSync(tmp); const a = (q) => s.prepare(q).all(); const nts = new Map(); const decks = new Map();
    const crt = s.prepare('SELECT crt FROM col').get().crt;
    if (a("SELECT name FROM sqlite_master WHERE name='notetypes'").length) {
      for (const r of a('SELECT id,name,config FROM notetypes')) { const c = proto(Buffer.from(r.config)); nts.set(r.id, { name: r.name, cloze: c[1]?.[0] === 1 ? 1 : 0, sortf: c[2]?.[0] || 0, css: str(c[3]?.[0]), fields: [], templates: [] }); }
      for (const r of a('SELECT ntid,ord,name FROM fields')) if (nts.has(r.ntid)) nts.get(r.ntid).fields[r.ord] = { name: r.name };
      for (const r of a('SELECT ntid,ord,name,config FROM templates')) { const c = proto(Buffer.from(r.config)); if (nts.has(r.ntid)) nts.get(r.ntid).templates[r.ord] = { name: r.name, qfmt: str(c[1]?.[0]), afmt: str(c[2]?.[0]) }; }
      for (const r of a('SELECT id,name FROM decks')) decks.set(r.id, r.name.replaceAll('\x1f', '::'));
    } else {
      const c = s.prepare('SELECT models,decks FROM col').get();
      for (const m of Object.values(JSON.parse(c.models))) nts.set(Number(m.id), { name: m.name, cloze: m.type === 1 ? 1 : 0, sortf: m.sortf || 0, css: m.css, fields: m.flds.sort((x, y) => x.ord - y.ord).map((f) => ({ name: f.name })), templates: m.tmpls.sort((x, y) => x.ord - y.ord).map((t) => ({ name: t.name, qfmt: t.qfmt, afmt: t.afmt })) });
      for (const d of Object.values(JSON.parse(c.decks))) decks.set(Number(d.id), d.name);
    }
    const out = { crt, nts, decks, modern, notes: a('SELECT id,guid,mid,mod,tags,flds FROM notes'), cards: a('SELECT * FROM cards'), revlog: a('SELECT * FROM revlog ORDER BY id') };
    s.close(); return out;
  } finally { fs.rmSync(tmp, { force: true }); }
}
function readMediaMap(files, modern) {
  const m = files.media; if (!m) return [];
  if (modern) return (proto(zlib.zstdDecompressSync(m))[1] || []).map((e, i) => { const p = proto(e); return [String(p[255]?.[0] ?? i), str(p[1]?.[0])]; });
  return Object.entries(JSON.parse(Buffer.from(m).toString('utf8')));
}
/** What to call cards that arrive without a real deck name. */
const titled = (name) => { const n = String(name || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s*\(\d+\)$/, '').replace(/::/g, ' ').trim().slice(0, 80); return n && !/^(default|flashcards?|download|untitled|stoke \d.*|collection.*)$/i.test(n) ? n : 'Imported cards'; };
export function importApkg(buffer, { scheduling = true, update = true, name = '' } = {}) {
  let files; try { files = unzipSync(buffer); } catch { throw bad('That file isn’t an Anki deck package'); }
  const src = readSource(files); const renamed = new Map(); let media = 0;
  for (const [entry, name] of readMediaMap(files, src.modern)) {
    if (!files[entry]) continue; let data = files[entry];
    if (src.modern && data.length > 3 && Buffer.from(data.subarray(0, 4)).readUInt32LE() === 0xfd2fb528) data = zlib.zstdDecompressSync(data);
    const saved = saveMedia(name, data); media++; if (saved !== name) renamed.set(name, saved);
  }
  const fixMedia = (s) => { if (renamed.size && /src|data|\[sound:/.test(s)) for (const [o, n] of renamed) if (s.includes(o)) s = s.replaceAll(`[sound:${o}]`, `[sound:${n}]`).replaceAll(`"${o}"`, `"${n}"`).replaceAll(`'${o}'`, `'${n}'`).replaceAll(`"${encodeURI(o)}"`, `"${encodeURI(n)}"`); return s; };
  const res = { added: 0, updated: 0, skipped: 0, cards: 0, reviews: 0, media };
  tx(() => {
    const ntMap = new Map(); const deckMap = new Map();
    const nt = (mid) => {
      if (!ntMap.has(mid)) {
        const s = src.nts.get(mid); if (!s) throw bad('This package refers to a missing note type');
        s.fields.forEach((f) => { f.name = f.name.replace(/[:"{}]/g, '').replace(/^[\s#^/]+/, '') || 'Field'; });
        const same = all('SELECT id FROM notetypes WHERE name=? OR name LIKE ?', s.name, `${s.name} %`).map((r) => notetype(r.id)).find((x) => x.cloze === s.cloze && x.templates.length === s.templates.length && x.fields.length === s.fields.length && x.fields.every((f, i) => f.name === s.fields[i].name));
        ntMap.set(mid, same ?? notetype(createNotetype(s)));
      } return ntMap.get(mid);
    };
    const deck = (id) => { if (!deckMap.has(id)) { let n = src.decks.get(id) || 'Default'; if (/^default$/i.test(n)) n = titled(name); const e = get('SELECT filtered f FROM decks WHERE name=?', n); if (e?.f) n += ' (imported)'; deckMap.set(id, ensureDeck(n)); } return deckMap.get(id); };
    const noteMap = new Map(); const newNotes = new Set();
    for (const n of src.notes) {
      const t = nt(n.mid); const e = get('SELECT * FROM notes WHERE guid=?', n.guid); const vals = n.flds.split('\x1f').map(fixMedia);
      if (e) {
        if (e.ntid !== t.id) { res.skipped++; continue; }
        noteMap.set(n.id, e.id);
        if (update && n.mod * 1000 > e.mod) { run('UPDATE notes SET flds=?,sfld=?,first=?,tags=?,mod=? WHERE id=?', vals.join('\x1f'), stripHtml(vals[t.sortf] ?? ''), stripHtml(vals[0]), packTags(n.tags), n.mod * 1000, e.id); res.updated++; } else res.skipped++;
      } else { const id = insertNote({ fields: vals, tags: n.tags, guid: n.guid, id: n.id, mod: n.mod * 1000 }, t); noteMap.set(n.id, id); newNotes.add(id); res.added++; }
    }
    const crtDay = dayOf(src.crt * 1000); const byCard = new Map();
    if (scheduling) for (const r of src.revlog) if (r.ease >= 1 && r.ease <= 4) { if (!byCard.has(r.cid)) byCard.set(r.cid, []); byCard.get(r.cid).push(r); }
    const have = new Set(all('SELECT nid,ord FROM cards').map((c) => `${c.nid}:${c.ord}`)); let pos = get('SELECT coalesce(max(due),0) m FROM cards WHERE state=0').m;
    const minNew = src.cards.reduce((m, c) => (c.type === 0 ? Math.min(m, c.odid ? c.odue : c.due) : m), Infinity);
    for (const c of src.cards) {
      const nid = noteMap.get(c.nid); if (!nid || have.has(`${nid}:${c.ord}`)) continue; have.add(`${nid}:${c.ord}`);
      const did = deck(c.odid || c.did); const cfg = preset(get('SELECT preset p FROM decks WHERE id=?', did).p).config; let due = c.odid ? c.odue : c.due; const id = get('SELECT 1 x FROM cards WHERE id=?', c.id) ? newId('cards') : c.id;
      const revs = byCard.get(c.id) || []; let data = {}; try { data = JSON.parse(c.data || '{}'); } catch { /* older versions */ }
      let v = { state: 0, due: 0, ivl: 0, s: null, d: null, step: 0, last: null };
      if (scheduling && c.type > 0) {
        const rows = revs.map((r) => ({ rating: r.ease, day: dayOf(r.id) })); const startsNew = revs[0]?.type === 0;
        let mem = data.s ? { stability: data.s, difficulty: data.d } : startsNew ? replay(rows, cfg) : null;
        mem ??= memoryFromSm2((c.factor || 2500) / 1000, c.ivl);
        const dueDay = crtDay + due; v.last = data.lrt ? data.lrt * 1000 : revs.at(-1)?.id ?? (c.type === 2 ? dayStart(dueDay - c.ivl, tz(), settings().rollover) : clock.now()); v.s = mem.stability; v.d = mem.difficulty; v.state = c.type; v.ivl = Math.max(0, c.ivl);
        if (c.type === 2) { v.due = dueDay; v.ivl = Math.max(1, c.ivl); } else { v.due = due > 1e9 ? due * 1000 : dayStart(dueDay, tz(), settings().rollover); const steps = parseSteps(c.type === 1 ? cfg.learnSteps : cfg.relearnSteps).length; v.step = Math.max(0, Math.min(steps - 1, steps - (c.left % 1000))); }
      } else v.due = c.type === 0 && Number.isFinite(minNew) ? pos + 1 + (due - minNew) : pos + 1;
      run('INSERT INTO cards(id,nid,did,ord,state,due,ivl,stability,difficulty,step,reps,lapses,flag,suspended,last_review) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id, nid, did, c.ord, v.state, Math.round(v.due), v.ivl, v.s, v.d, v.step, scheduling ? c.reps : 0, scheduling ? c.lapses : 0, scheduling ? c.flags & 7 : 0, scheduling && c.queue === -1 ? 1 : 0, v.last); res.cards++;
      revs.forEach((r, i) => { const prev = r.type === 0 ? (i === 0 ? 0 : 1) : r.type === 2 ? 3 : 2; res.reviews += Number(run('INSERT OR IGNORE INTO revlog(id,cid,did,rating,prev,kind,ivl,last_ivl,time_ms,day,imported) VALUES(?,?,?,?,?,?,?,?,?,?,1)', r.id, id, did, r.ease, prev, Math.min(3, r.type), r.ivl, r.lastIvl, r.time, dayOf(r.id)).changes); });
    }
    for (const id of newNotes) if (!get('SELECT 1 x FROM cards WHERE nid=?', id)) generateCards(id, [...deckMap.values()][0] ?? ensureDeck(titled(name)));
    dress(extras(files), newNotes);
    run('DELETE FROM notes WHERE id NOT IN (SELECT nid FROM cards)'); clearUndo();
  });
  return res;
}

/* ---- Export (legacy schema 11, readable by every Anki version) ---- */
/** A deck sent from Stoke is an ordinary Anki package with one more file, for its colours. */
const EXTRA = 'stoke.json';
function extras(files) { try { return files[EXTRA]?.length < 5e6 ? JSON.parse(Buffer.from(files[EXTRA]).toString()) : null; } catch { return null; } }
const tidy = (c) => { try { return color(c); } catch { return null; } };
function dress(x, fresh) {
  if (!x || typeof x !== 'object') return; for (const [name, l] of Object.entries(x.looks || {}).slice(0, 2000)) { const d = get('SELECT id,look FROM decks WHERE name=?', String(name)); const o = {}; for (const k of ['deck', 'card']) if (tidy(l?.[k])) o[k] = tidy(l[k]); if (d && !d.look && Object.keys(o).length) run('UPDATE decks SET look=? WHERE id=?', JSON.stringify(o), d.id); }
  for (const c of Array.isArray(x.colors) ? x.colors : []) { const n = Array.isArray(c) && tidy(c[2]) && get('SELECT id FROM notes WHERE guid=?', String(c[0])); if (n && fresh.has(n.id)) run('UPDATE cards SET color=? WHERE nid=? AND ord=?', tidy(c[2]), n.id, Number(c[1]) || 0); }
}
export function peek(buffer) { let f; try { f = unzipSync(buffer, { filter: (e) => (e.name === EXTRA && e.originalSize < 5e6) }); } catch { throw bad('That file isn’t a deck'); } const x = extras(f); return x ? { name: String(x.name || 'Shared deck').slice(0, 120), cards: Number(x.cards) || 0 } : { name: null, cards: 0 }; }
export const fileName = (name) => `${safeName(String(name).split('::').pop()).replace(/["%#?]/g, '').slice(0, 80).trim() || 'deck'}.apkg`;
export function exportApkg({ did = null, scheduling = true, media = true, share = false }) {
  const above = share && did ? get('SELECT name FROM decks WHERE id=?', did)?.name.split('::').slice(0, -1).join('::') : ''; const nameOf = (id) => { const n = get('SELECT name FROM decks WHERE id=?', id)?.name ?? 'Default'; return above && n.startsWith(`${above}::`) ? n.slice(above.length + 2) : n; };
  const dids = did ? subtree(did).map((d) => d.id) : all('SELECT id FROM decks').map((d) => d.id);
  const cards = all(`SELECT * FROM cards WHERE did IN (${inList(dids)}) OR odid IN (${inList(dids)})`);
  if (!cards.length) throw bad('There are no cards to export');
  const notes = chunk([...new Set(cards.map((c) => c.nid))]).flatMap((c) => all(`SELECT * FROM notes WHERE id IN (${inList(c)})`));
  const models = {}; const secs = Math.floor(clock.now() / 1000); const t = today(); const crt = Math.floor(dayStart(t, tz(), settings().rollover) / 1000);
  for (const id of new Set(notes.map((n) => n.ntid))) {
    const n = notetype(id);
    models[id] = { id, name: n.name, type: n.cloze, mod: secs, usn: -1, sortf: n.sortf, did: 1, css: n.css, latexPre: '\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n', latexPost: '\\end{document}', latexsvg: false, req: n.templates.map((_, i) => [i, 'any', [0]]), tags: [], vers: [],
      flds: n.fields.map((f, ord) => ({ name: f.name, ord, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] })), tmpls: n.templates.map((x, ord) => ({ ...x, ord, bqfmt: '', bafmt: '', did: null, bfont: '', bsize: 0 })) };
  }
  const deckRow = (id, name) => ({ id, name, mod: secs, usn: -1, lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0], collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1, extendNew: 0, extendRev: 0 });
  const decks = { 1: deckRow(1, get('SELECT name FROM decks WHERE id=1')?.name ?? 'Default') };
  for (const id of new Set(cards.map((c) => c.odid || c.did))) decks[id] = deckRow(id, nameOf(id));
  const tmp = path.join(os.tmpdir(), `stoke-${crypto.randomUUID()}.db`);
  try {
    const d = new DatabaseSync(tmp);
    d.exec(`CREATE TABLE col(id integer primary key,crt integer not null,mod integer not null,scm integer not null,ver integer not null,dty integer not null,usn integer not null,ls integer not null,conf text not null,models text not null,decks text not null,dconf text not null,tags text not null);
      CREATE TABLE notes(id integer primary key,guid text not null,mid integer not null,mod integer not null,usn integer not null,tags text not null,flds text not null,sfld integer not null,csum integer not null,flags integer not null,data text not null);
      CREATE TABLE cards(id integer primary key,nid integer not null,did integer not null,ord integer not null,mod integer not null,usn integer not null,type integer not null,queue integer not null,due integer not null,ivl integer not null,factor integer not null,reps integer not null,lapses integer not null,left integer not null,odue integer not null,odid integer not null,flags integer not null,data text not null);
      CREATE TABLE revlog(id integer primary key,cid integer not null,usn integer not null,ease integer not null,ivl integer not null,lastIvl integer not null,factor integer not null,time integer not null,type integer not null);
      CREATE TABLE graves(usn integer not null,oid integer not null,type integer not null);
      CREATE INDEX ix_notes_usn ON notes(usn);CREATE INDEX ix_cards_usn ON cards(usn);CREATE INDEX ix_revlog_usn ON revlog(usn);CREATE INDEX ix_cards_nid ON cards(nid);CREATE INDEX ix_cards_sched ON cards(did,queue,due);CREATE INDEX ix_revlog_cid ON revlog(cid);CREATE INDEX ix_notes_csum ON notes(csum);BEGIN`);
    const dconf = { 1: { id: 1, name: 'Default', mod: 0, usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true, dyn: false, new: { bury: false, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20 }, rev: { bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 }, lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 } } };
    d.prepare('INSERT INTO col VALUES(1,?,?,?,11,0,0,0,?,?,?,?,?)').run(crt, secs * 1000, secs * 1000, JSON.stringify({ nextPos: 1, schedVer: 2, sortType: 'noteFld', sortBackwards: false, addToCur: true, curDeck: 1, newSpread: 0, dueCounts: true, collapseTime: 1200, timeLim: 0, estTimes: true, activeDecks: [1] }), JSON.stringify(models), JSON.stringify(decks), JSON.stringify(dconf), '{}');
    const ni = d.prepare('INSERT INTO notes VALUES(?,?,?,?,-1,?,?,?,?,0,?)');
    for (const n of notes) ni.run(n.id, n.guid, n.ntid, Math.floor(n.mod / 1000), n.tags, n.flds, n.sfld, parseInt(crypto.createHash('sha1').update(n.first).digest('hex').slice(0, 8), 16), '');
    const ci = d.prepare('INSERT INTO cards VALUES(?,?,?,?,?,-1,?,?,?,?,?,?,?,?,0,0,?,?)'); let p = 1;
    for (const c of cards) {
      const s = scheduling ? c.state : 0; const learning = s === 1 || s === 3;
      const due = s === 0 ? (scheduling ? c.due : p++) : s === 2 ? c.due - t : Math.floor(c.due / 1000);
      ci.run(c.id, c.nid, c.odid || c.did, c.ord, secs, s, scheduling && c.suspended ? -1 : s === 3 ? 1 : s, due, s === 0 ? 0 : c.ivl, s >= 2 ? 2500 : 0, scheduling ? c.reps : 0, scheduling ? c.lapses : 0, learning ? 1001 : 0, scheduling ? c.flag : 0, s && c.stability ? JSON.stringify({ s: +c.stability.toFixed(4), d: +c.difficulty.toFixed(3), lrt: Math.floor((c.last_review || 0) / 1000) }) : '');
    }
    if (scheduling) { const ri = d.prepare('INSERT INTO revlog VALUES(?,?,-1,?,?,?,?,?,?)'); for (const ch of chunk(cards.map((c) => c.id))) for (const r of all(`SELECT * FROM revlog WHERE cid IN (${inList(ch)})`)) ri.run(r.id, r.cid, r.rating, r.ivl, r.last_ivl, r.prev === 2 ? 2500 : 0, r.time_ms, Math.min(3, r.kind)); }
    d.exec('COMMIT'); d.close();
    const zip = { 'collection.anki2': fs.readFileSync(tmp) }; const map = {}; let i = 0;
    if (media) {
      const refs = new Set(); for (const n of notes) mediaRefs(n.flds).forEach((r) => refs.add(r)); for (const m of Object.values(models)) mediaRefs(m.css + m.tmpls.map((x) => x.qfmt + x.afmt).join(' ')).forEach((r) => refs.add(r));
      for (const r of refs) { if (path.basename(r) !== r) continue; const f = path.join(mediaDir(), r); if (fs.existsSync(f)) { map[i] = r; zip[i++] = fs.readFileSync(f); } }
    }
    if (share) { const looks = {}; for (const id of dids) { const l = get('SELECT look FROM decks WHERE id=?', id)?.look; if (l) looks[nameOf(id)] = JSON.parse(l); } const guid = new Map(notes.map((n) => [n.id, n.guid])); zip[EXTRA] = Buffer.from(JSON.stringify({ v: 1, name: did ? nameOf(did) : 'Stoke decks', cards: cards.length, looks, colors: cards.filter((c) => c.color).map((c) => [guid.get(c.nid), c.ord, c.color]) })); }
    zip.media = Buffer.from(JSON.stringify(map)); return Buffer.from(zipSync(zip, { level: 1 }));
  } finally { fs.rmSync(tmp, { force: true }); }
}

/* ---- Text files ---- */
const SEPS = { tab: '\t', comma: ',', semicolon: ';', pipe: '|', colon: ':', space: ' ' };
function split(text, sep, most = Infinity) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i <= text.length && rows.length < most; i++) {
    if (!q && !row.length && cur === '' && text[i] === '#' && (!i || text[i - 1] === '\n')) { i = text.indexOf('\n', i); if (i < 0) break; continue; } // a comment, unless the # is in quotes
    const c = text[i];
    if (q) { if (c === undefined) q = false; else if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; continue; } else { cur += c; continue; } }
    if (c === '"' && cur === '') q = true; else if (c === sep) { row.push(cur); cur = ''; } else if (c === '\n' || c === undefined) { row.push(cur.replace(/\r$/, '')); cur = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; } else cur += c;
  }
  return rows;
}
/** The mark that splits most lines. One followed by a space is probably just punctuation. */
function guessSep(text) { let best = '\t'; let top = 0; for (const s of ['\t', ',', ';', '|']) { const l = split(text, s, 30); const n = l.reduce((a, r) => a + (r.length < 2 ? 0 : s !== '\t' && r[1].startsWith(' ') ? 0.4 : 1), 0) / (l.length || 1); if (n > top) { top = n; best = s; } } return best; }
export function parseText(text, sepName) {
  text = text.replace(/^\uFEFF/, ''); const head = {};
  let m; while ((m = /^#([a-z ]+):(.*?)\r?(?:\n|$)/i.exec(text))) { head[m[1].trim().toLowerCase()] = m[2]; text = text.slice(m[0].length); }
  let sep = SEPS[sepName]; if (!sep && head.separator) sep = SEPS[head.separator.trim().toLowerCase()] || head.separator[0];
  if (!sep) sep = guessSep(text); const rows = split(text, sep);
  const col = (k) => (head[`${k} column`] ? +head[`${k} column`] - 1 : null);
  return { rows, separator: Object.entries(SEPS).find(([, v]) => v === sep)?.[0] ?? sep, html: head.html === 'true', columns: rows.reduce((a, r) => Math.max(a, r.length), 0), tagsCol: col('tags'), deckCol: col('deck'), notetypeCol: col('notetype'), guidCol: col('guid'), deck: head.deck, notetype: head.notetype };
}
/** Flashcards downloaded from NotebookLM (now Gemini Notebook): a CSV with the question, then the answer. */
export function readNotebook(text) {
  text = String(text).replace(/^\uFEFF/, ''); if (!text.trim()) throw bad('That file is empty'); const p = parseText(text.replace(/^#/gm, '\u2060#'), text.split('\n')[0].includes('\t') ? 'tab' : 'comma'); let rows = p.rows.map((r) => r.map((x) => x.replace(/\u2060/g, '').trim()));
  if (rows.length && /^(front|question|term|prompt|card front|flashcard front)$/i.test(rows[0][0]) && /^(back|answer|definition|response|card back|flashcard back)$/i.test(rows[0][1] || '')) rows = rows.slice(1);
  const good = rows.filter((r) => r[0] && r[1]); if (!good.length) throw bad('No flashcards were found in that file. Each line needs a question and an answer.'); return { cards: good.map((r) => ({ front: r[0], back: r[1] })), left: rows.length - good.length };
}
const fancy = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\$\$([^$]+)\$\$/g, '\\[$1\\]').replace(/(^|[^\\$\w])\$([^$\n]*[\\^_{}=][^$\n]*)\$(?!\d)/g, '$1\\($2\\)').replace(/\r?\n/g, '<br>');
export function importNotebook(text, { deck, did, preview } = {}) {
  const { cards, left } = readNotebook(text); if (preview) return { count: cards.length, left, sample: cards.slice(0, 3) };
  const nt = all('SELECT id FROM notetypes ORDER BY id').map((x) => notetype(x.id)).find((x) => !x.cloze && x.fields.length >= 2 && x.templates.length === 1); if (!nt) throw bad('Stoke needs a note type with a front and a back'); const res = { added: 0, skipped: 0, left };
  return undoable('Import cards', () => { const to = did ? Number(did) : ensureDeck(String(deck || '').trim() || 'Imported cards'); const d = get('SELECT filtered FROM decks WHERE id=?', to); if (!d) throw bad('That deck no longer exists', 404); if (d.filtered) throw bad('You can’t add cards to a custom study deck');
    for (const c of cards) { const f = fancy(c.front); if (get('SELECT 1 x FROM notes n JOIN cards c ON c.nid=n.id WHERE n.ntid=? AND n.first=? AND c.did=?', nt.id, stripHtml(f), to)) { res.skipped++; continue; } const nid = insertNote({ ntid: nt.id, fields: { [nt.fields[0].name]: f, [nt.fields[1].name]: fancy(c.back) }, tags: [] }, nt); generateCards(nid, to, nt); res.added++; } return { ...res, did: to }; });
}
export function importText(text, { separator, html, ntid, did, map, tagsCol = null, deckCol = null, guidCol = null, notetypeCol = null, tags = '', dupes = 'update' }) {
  const p = parseText(text, separator); const res = { added: 0, updated: 0, skipped: 0 }; const cache = new Map(); const esc = (s) => (html ? s : s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')).replace(/\r?\n/g, '<br>');
  const at = (r, c) => (c == null || c < 0 ? '' : r[c] ?? '');
  tx(() => {
    for (const r of p.rows) {
      let id = ntid; if (notetypeCol != null) id = get('SELECT id FROM notetypes WHERE name=?', at(r, notetypeCol))?.id ?? ntid;
      if (!cache.has(id)) cache.set(id, notetype(id)); const nt = cache.get(id);
      const special = new Set([tagsCol, deckCol, guidCol, notetypeCol].filter((x) => x != null)); const free = r.map((_, i) => i).filter((i) => !special.has(i));
      const vals = nt.fields.map((f, i) => esc(at(r, id === ntid && map ? map[f.name] : free[i]))); const tg = `${at(r, tagsCol)} ${tags}`; const guid = at(r, guidCol) || null;
      if (!vals[0].trim()) { res.skipped++; continue; }
      const e = (guid && get('SELECT * FROM notes WHERE guid=?', guid)) || (dupes !== 'add' && get('SELECT * FROM notes WHERE ntid=? AND first=?', nt.id, stripHtml(vals[0])));
      if (e) {
        if (dupes !== 'update' || e.ntid !== nt.id) { res.skipped++; continue; }
        const old = e.flds.split('\x1f'); const nv = vals.map((v, i) => (id === ntid && map && map[nt.fields[i].name] == null ? old[i] : v));
        run('UPDATE notes SET flds=?,sfld=?,first=?,tags=?,mod=? WHERE id=?', nv.join('\x1f'), stripHtml(nv[nt.sortf] ?? ''), stripHtml(nv[0]), packTags(e.tags + tg), clock.now(), e.id); generateCards(e.id, null, nt); res.updated++; continue;
      }
      const named = at(r, deckCol).trim(); const deck = named && !/^default$/i.test(named) ? ensureDeck(named) : did; if (get('SELECT filtered f FROM decks WHERE id=?', deck)?.f) throw bad('Choose a normal deck, not a custom study deck');
      const nid = insertNote({ fields: vals, tags: tg, guid }, nt); if (generateCards(nid, deck, nt)) res.added++; else { run('DELETE FROM notes WHERE id=?', nid); res.skipped++; }
    }
    clearUndo();
  });
  return res;
}
export function exportText(did) {
  const ids = did ? subtree(did).map((d) => d.id) : all('SELECT id FROM decks').map((d) => d.id); const w = (s) => (/["\t\n]|^#/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const rows = all(`SELECT n.guid,n.tags,n.flds,t.name nt,(SELECT name FROM decks d WHERE d.id=(CASE WHEN c.odid THEN c.odid ELSE c.did END)) deck FROM notes n JOIN notetypes t ON t.id=n.ntid JOIN cards c ON c.id=(SELECT min(id) FROM cards WHERE nid=n.id AND (did IN (${inList(ids)}) OR odid IN (${inList(ids)})))`);
  return `#separator:tab\n#html:true\n#guid column:1\n#notetype column:2\n#deck column:3\n#tags column:4\n${rows.map((r) => [r.guid, r.nt, r.deck, r.tags.trim(), ...r.flds.split('\x1f')].map(w).join('\t')).join('\n')}\n`;
}

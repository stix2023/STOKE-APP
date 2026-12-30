// Notes, note types, cards generation, and deck helpers.
import crypto from 'node:crypto';
import { all, get, run, newId, stripHtml, undoable, today, hash } from './db.js';
import { cardOrds, isEmptyField } from './render.js';
import { clock } from './time.js';

export const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const chunk = (a, n = 500) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
export const inList = (ids) => ids.map((x) => { const n = Number(x); if (!Number.isSafeInteger(n)) throw bad('Bad id'); return n; }).join(',') || 'NULL';

/* ---- Tags are stored " a b " so LIKE '% tag %' works ---- */
export const parseTags = (t) => [...new Set((Array.isArray(t) ? t.join(' ') : String(t || '')).split(/[\s,]+/).filter(Boolean))];
export const packTags = (list) => { const seen = new Map(); for (const t of parseTags(list)) if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t); return ` ${[...seen.values()].sort((a, b) => a.localeCompare(b)).join(' ')} `.replace(/^ +$/, ' '); };

/* ---- Note types ---- */
export function notetype(id) {
  const r = get('SELECT * FROM notetypes WHERE id=?', id);
  if (!r) throw bad('That note type no longer exists', 404);
  return { ...r, fields: JSON.parse(r.fields), templates: JSON.parse(r.templates) };
}
export const notetypes = () => all('SELECT id FROM notetypes ORDER BY name').map((r) => ({ ...notetype(r.id), notes: get('SELECT count(*) c FROM notes WHERE ntid=?', r.id).c }));
export const fieldMap = (nt, flds) => { const v = flds.split('\x1f'); return Object.fromEntries(nt.fields.map((f, i) => [f.name, v[i] ?? ''])); };

function checkNt(nt) {
  if (!nt.name?.trim()) throw bad('Give the note type a name');
  if (!nt.fields?.length) throw bad('A note type needs at least one field');
  if (!nt.templates?.length) throw bad('A note type needs at least one card template');
  const names = nt.fields.map((f) => f.name.trim());
  if (names.some((n) => !n || /[:"{}]|^[#^/]/.test(n))) throw bad('Field names can’t be empty, contain : " { } or start with # ^ /');
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) throw bad('Two fields have the same name');
  if (names.includes('FrontSide')) throw bad('“FrontSide” is reserved');
  if (nt.cloze && !nt.templates[0].qfmt.includes('cloze:')) throw bad('The front template of a fill-in-the-blank type needs {{cloze:Field}}');
}
export function createNotetype(nt) {
  checkNt(nt);
  let name = nt.name.trim(); for (let i = 2; get('SELECT 1 x FROM notetypes WHERE name=?', name); i++) name = `${nt.name.trim()} ${i}`;
  const id = newId('notetypes');
  run('INSERT INTO notetypes(id,name,cloze,fields,templates,css,sortf) VALUES(?,?,?,?,?,?,?)', id, name, nt.cloze ? 1 : 0, JSON.stringify(nt.fields), JSON.stringify(nt.templates), nt.css || '', nt.sortf || 0);
  return id;
}
export const fieldKey = (f) => f.key ?? f.name;
/** fields/templates may carry `from` = their previous index, so content follows renames and reorders. */
export function updateNotetype(id, nt) {
  const old = notetype(id); checkNt({ ...nt, cloze: old.cloze });
  if (get('SELECT 1 x FROM notetypes WHERE name=? AND id<>?', nt.name.trim(), id)) throw bad('Another note type already has that name');
  undoable('Edit note type', () => {
    const fmap = nt.fields.map((f) => f.from ?? null); const tmap = nt.templates.map((t) => t.from ?? null);
    // Renamed fields: update references in templates.
    const ren = nt.fields.filter((f) => f.from != null && old.fields[f.from] && old.fields[f.from].name !== f.name).map((f) => [old.fields[f.from].name, f.name]);
    const fix = (s) => s.replace(/\{\{([#^/]?)([^{}]*?)([^:{}]+)\}\}/g, (m, a, pre, key) => { const r = ren.find(([o]) => o === key.trim()); return r ? `{{${a}${pre}${r[1]}}}` : m; });
    const templates = nt.templates.map((t) => ({ name: t.name, qfmt: fix(t.qfmt), afmt: fix(t.afmt) }));
    // `key` stays with a field through renames and moves, so sync can match fields between devices. A field without one goes by its name.
    const keys = nt.fields.map((f) => (old.fields[f.from] ? fieldKey(old.fields[f.from]) : null)); nt.fields.forEach((f, i) => { if (keys[i] == null) keys[i] = keys.includes(f.name.trim()) ? crypto.randomUUID() : f.name.trim(); });
    const fields = nt.fields.map(({ from, ...f }, i) => ({ ...f, name: f.name.trim(), key: keys[i] }));
    const sortf = Math.min(nt.sortf || 0, fields.length - 1);
    run('UPDATE notetypes SET name=?,fields=?,templates=?,css=?,sortf=? WHERE id=?', nt.name.trim(), JSON.stringify(fields), JSON.stringify(templates), nt.css || '', sortf, id);
    const fieldsMoved = fmap.length !== old.fields.length || fmap.some((f, i) => f !== i) || sortf !== old.sortf;
    if (fieldsMoved) {
      for (const n of all('SELECT id,flds FROM notes WHERE ntid=?', id)) {
        const v = n.flds.split('\x1f'); saveFlds(n.id, fmap.map((f) => (f == null ? '' : v[f] ?? '')), sortf);
      }
    }
    const home = new Map(); // each note's deck, for notes that lose all their cards below
    if (!old.cloze && (tmap.length !== old.templates.length || tmap.some((t, i) => t !== i))) {
      const cards = all('SELECT c.id,c.nid,c.ord,c.did,c.odid FROM cards c JOIN notes n ON n.id=c.nid WHERE n.ntid=? ORDER BY c.ord', id);
      for (const c of cards) {
        if (!home.has(c.nid)) home.set(c.nid, c.odid || c.did);
        const to = tmap.indexOf(c.ord);
        if (to < 0) run('DELETE FROM cards WHERE id=?', c.id); else if (to !== c.ord) run('UPDATE cards SET ord=? WHERE id=?', to, c.id);
      }
    }
    if (JSON.stringify(templates) !== JSON.stringify(old.templates) || fieldsMoved) {
      const fresh = notetype(id);
      for (const n of all('SELECT id FROM notes WHERE ntid=?', id)) { generateCards(n.id, home.get(n.id), fresh); keepOne(n.id, home.get(n.id)); }
    }
  });
}
export function deleteNotetype(id) {
  notetype(id);
  if (get('SELECT count(*) c FROM notetypes').c < 2) throw bad('You need at least one note type');
  undoable('Delete note type', () => {
    run('DELETE FROM cards WHERE nid IN (SELECT id FROM notes WHERE ntid=?)', id);
    run('DELETE FROM notes WHERE ntid=?', id); run('DELETE FROM notetypes WHERE id=?', id);
  });
}

/* ---- Notes ---- */
/** Files are stored by bare name; the page shows them from /media/, which must not end up in a note. */
const bareMedia = (s) => s.replace(/(\bsrc\s*=\s*)(["'])\/media\/(.*?)\2/gi, (m, a, q, n) => { let d = n; try { d = decodeURIComponent(n); } catch { /* not encoded */ } return `${a}${q}${d.includes(q) ? n : d.replace(/&(?!amp;)/g, '&amp;')}${q}`; });
const clean = (v) => bareMedia(String(v ?? '').replace(/\x1f/g, ''));
export function saveFlds(nid, vals, sortf) {
  run('UPDATE notes SET flds=?,sfld=?,first=?,mod=? WHERE id=?', vals.join('\x1f'), stripHtml(vals[sortf] ?? ''), stripHtml(vals[0]), clock.now(), nid);
}
export function insertNote({ ntid, fields, tags, guid, id, mod }, nt = notetype(ntid)) {
  const vals = nt.fields.map((f, i) => clean(Array.isArray(fields) ? fields[i] : fields[f.name]));
  const nid = id && !get('SELECT 1 x FROM notes WHERE id=?', id) ? id : newId('notes');
  run('INSERT INTO notes(id,guid,ntid,mod,tags,flds,sfld,first) VALUES(?,?,?,?,?,?,?,?)', nid, guid || crypto.randomBytes(8).toString('base64url'), nt.id, mod || clock.now(),
    packTags(tags), vals.join('\x1f'), stripHtml(vals[nt.sortf] ?? ''), stripHtml(vals[0]));
  return nid;
}
export const nextPos = () => (get('SELECT max(due) m FROM cards WHERE state=0').m ?? 0) + 1;
export function generateCards(nid, did, nt) {
  const n = get('SELECT * FROM notes WHERE id=?', nid); nt ??= notetype(n.ntid);
  const have = all('SELECT ord,did,odid FROM cards WHERE nid=?', nid); const ords = new Set(have.map((c) => c.ord));
  const want = cardOrds(nt, fieldMap(nt, n.flds)).filter((o) => !ords.has(o));
  if (!want.length) return 0;
  const deck = did ?? (have[0] ? have[0].odid || have[0].did : 1); const pos = nextPos();
  for (const o of want) run('INSERT INTO cards(id,nid,did,ord,due) VALUES(?,?,?,?,?)', newId('cards'), nid, deck, o, pos);
  return want.length;
}
/** A note is only reachable through its cards, so one that would have none keeps an empty card rather than vanish. */
function keepOne(nid, did) { if (!get('SELECT 1 x FROM cards WHERE nid=?', nid)) run('INSERT INTO cards(id,nid,did,ord,due) VALUES(?,?,?,0,?)', newId('cards'), nid, did ?? 1, nextPos()); }
export function addNote({ ntid, did, fields, tags }) {
  const nt = notetype(ntid); const d = get('SELECT * FROM decks WHERE id=?', did);
  if (!d) throw bad('Choose a deck'); if (d.filtered) throw bad('You can’t add notes to a custom study deck');
  return undoable('Add note', () => {
    const nid = insertNote({ ntid, fields, tags }, nt);
    if (!generateCards(nid, did, nt)) {
      if (nt.name === 'Image Occlusion') throw bad('Draw at least one box over the image');
      if (nt.cloze) throw bad('Add at least one blank: select some text and press the […] button');
      throw bad(`“${nt.fields[0].name}” is empty, so there would be nothing on the front of the card`);
    }
    return nid;
  });
}
export function updateNote(nid, { fields, tags }) {
  const n = get('SELECT * FROM notes WHERE id=?', nid); if (!n) throw bad('That note no longer exists', 404);
  const nt = notetype(n.ntid);
  undoable('Edit note', () => {
    if (fields) {
      const cur = n.flds.split('\x1f');
      saveFlds(nid, nt.fields.map((f, i) => clean(fields[f.name] ?? cur[i])), nt.sortf); generateCards(nid, null, nt);
    }
    if (tags !== undefined) run('UPDATE notes SET tags=?,mod=? WHERE id=?', packTags(tags), clock.now(), nid);
  });
}
export function changeNotetype(nids, toId, fmap, tmap) {
  const to = notetype(toId);
  undoable('Change note type', () => {
    for (const nid of nids) {
      const n = get('SELECT * FROM notes WHERE id=?', nid); if (!n || n.ntid === to.id) continue;
      const v = n.flds.split('\x1f'); const from = notetype(n.ntid); const home = get('SELECT CASE WHEN odid THEN odid ELSE did END d FROM cards WHERE nid=? ORDER BY ord', nid)?.d;
      run('UPDATE notes SET ntid=? WHERE id=?', to.id, nid);
      saveFlds(nid, to.fields.map((_, i) => (fmap[i] == null ? '' : v[fmap[i]] ?? '')), to.sortf);
      if (!to.cloze && !from.cloze) {
        for (const c of all('SELECT id,ord FROM cards WHERE nid=?', nid)) {
          const o = tmap ? tmap.indexOf(c.ord) : (c.ord < to.templates.length ? c.ord : -1);
          if (o < 0) run('DELETE FROM cards WHERE id=?', c.id); else run('UPDATE cards SET ord=? WHERE id=?', o, c.id);
        }
      } else if (!to.cloze) run('DELETE FROM cards WHERE nid=? AND ord>=?', nid, to.templates.length);
      generateCards(nid, home, to); keepOne(nid, home);
    }
  });
}
export function duplicatesOf(ntid, first, except = 0) {
  const f = stripHtml(first || ''); if (!f) return [];
  return all('SELECT id FROM notes WHERE first=? AND ntid=? AND id<>? LIMIT 5', f, ntid, except).map((r) => r.id);
}
export function emptyCards() {
  const out = [];
  for (const nt of notetypes()) {
    for (const n of all('SELECT id,flds,sfld FROM notes WHERE ntid=?', nt.id)) {
      const ok = new Set(cardOrds(nt, fieldMap(nt, n.flds)));
      for (const c of all('SELECT id,ord FROM cards WHERE nid=?', n.id)) if (!ok.has(c.ord)) out.push({ id: c.id, nid: n.id, ord: c.ord, sfld: n.sfld });
    }
  }
  return out;
}
export function deleteCards(ids, label = 'Delete cards') {
  undoable(label, () => {
    for (const c of chunk(ids)) {
      const nids = all(`SELECT DISTINCT nid FROM cards WHERE id IN (${inList(c)})`).map((r) => r.nid);
      run(`DELETE FROM cards WHERE id IN (${inList(c)})`);
      run(`DELETE FROM notes WHERE id IN (${inList(nids)}) AND id NOT IN (SELECT nid FROM cards)`);
    }
  });
}
export function deleteNotes(nids) {
  undoable('Delete notes', () => { for (const c of chunk(nids)) { run(`DELETE FROM cards WHERE nid IN (${inList(c)})`); run(`DELETE FROM notes WHERE id IN (${inList(c)})`); } });
}

/* ---- Decks ---- */
export const cleanDeckName = (name) => {
  const parts = String(name || '').split('::').map((s) => s.trim().replace(/"/g, '')).filter(Boolean);
  if (!parts.length) throw bad('Give the deck a name');
  return parts.join('::');
};
export const deckByName = (name) => get('SELECT * FROM decks WHERE name=?', name);
export function ensureDeck(raw) {
  const parts = cleanDeckName(raw).split('::'); let id; let path = ''; let preset = 1;
  for (const p of parts) {
    path = path ? `${path}::${p}` : p; const d = deckByName(path);
    if (d) { id = d.id; preset = d.preset; path = d.name; if (d.filtered && path.split('::').length < parts.length) throw bad('A custom study deck can’t contain other decks'); }
    else { id = newId('decks'); run('INSERT INTO decks(id,name,preset) VALUES(?,?,?)', id, path, preset); }
  }
  return id;
}
const childrenOf = (name) => all("SELECT * FROM decks WHERE substr(name,1,?)=? COLLATE NOCASE", name.length + 2, `${name}::`);
export const subtree = (id) => { const d = get('SELECT * FROM decks WHERE id=?', id); if (!d) throw bad('That deck no longer exists', 404); return [d, ...childrenOf(d.name)]; };
export function renameDeck(id, raw) {
  const name = cleanDeckName(raw); const [d, ...kids] = subtree(id);
  if (name === d.name) return;
  if (id !== 1) makeRoom(name); const clash = deckByName(name); if (clash && clash.id !== d.id) throw bad('You already have a deck with that name');
  if (name.toLowerCase().startsWith(`${d.name.toLowerCase()}::`)) throw bad('A deck can’t be moved inside itself');
  const up = name.split('::').slice(0, -1); if (up.some((_, i) => deckByName(up.slice(0, i + 1).join('::'))?.filtered)) throw bad('A custom study deck can’t contain other decks');
  undoable('Rename deck', () => {
    for (const k of kids) if (deckByName(name + k.name.slice(d.name.length)) && clash?.id !== d.id) throw bad('A subdeck with the same name already exists there');
    if (name.includes('::')) ensureDeck(name.split('::').slice(0, -1).join('::'));
    run('UPDATE decks SET name=? WHERE id=?', name, id);
    for (const k of kids) run('UPDATE decks SET name=? WHERE id=?', name + k.name.slice(d.name.length), k.id);
  });
}
export function emptyFiltered(id) { run('UPDATE cards SET did=odid,odid=0,fpos=0 WHERE did=? AND odid<>0', id); }
/** Deck 1 is where a card goes if its own deck disappears. Nobody needs to see it while it's empty. */
export const spareDeck = (d, decks) => d.id === 1 && /^Default( \d+)?$/.test(d.name) && !(d.counts?.total) && !decks.some((x) => x.name.toLowerCase().startsWith(`${d.name.toLowerCase()}::`));
/** Someone wants a name that the unseen spare deck is using, so it takes another. */
export function makeRoom(name) { const d = deckByName(name); if (d?.id !== 1 || !spareDeck({ ...d, counts: { total: get('SELECT count(*) c FROM cards WHERE did=1 OR odid=1').c } }, childrenOf(d.name))) return; let i = 2; while (deckByName(`Default ${i}`)) i++; run('UPDATE decks SET name=? WHERE id=1', `Default ${i}`); }
export function deleteDeck(id) {
  const ds = subtree(id);
  undoable('Delete deck', () => {
    for (const d of ds) {
      if (d.filtered) emptyFiltered(d.id);
      else {
        const nids = all('SELECT DISTINCT nid FROM cards WHERE did=? OR odid=?', d.id, d.id).map((r) => r.nid);
        run('DELETE FROM cards WHERE did=? OR odid=?', d.id, d.id);
        for (const c of chunk(nids)) run(`DELETE FROM notes WHERE id IN (${inList(c)}) AND id NOT IN (SELECT nid FROM cards)`);
      }
      if (d.id === 1) run("UPDATE decks SET name='Default '||abs(random()%100000) WHERE id=1"); else run('DELETE FROM decks WHERE id=?', d.id);
    }
    // Deck 1 always exists as the fallback home for cards.
    if (ds.some((d) => d.id === 1) && !deckByName('Default')) run("UPDATE decks SET name='Default' WHERE id=1");
  });
}

/* ---- Bulk card operations ---- */
/** A colour as #rrggbb, or null to go back to normal. */
export const color = (c) => { if (c == null || c === '') return null; if (!/^#[0-9a-f]{6}$/i.test(c)) throw bad('That isn’t a colour'); return c.toLowerCase(); };
export function cardOp(ids, op, arg) {
  if (!ids.length) return;
  const each = (sql, ...p) => { for (const c of chunk(ids)) run(`${sql} WHERE id IN (${inList(c)})`, ...p); };
  const noteIds = () => [...new Set(chunk(ids).flatMap((c) => all(`SELECT nid FROM cards WHERE id IN (${inList(c)})`).map((r) => r.nid)))];
  const ops = {
    suspend: ['Suspend', () => each('UPDATE cards SET suspended=1')],
    unsuspend: ['Unsuspend', () => each('UPDATE cards SET suspended=0')],
    bury: ['Bury', () => each('UPDATE cards SET buried=?', today())],
    unbury: ['Unbury', () => each('UPDATE cards SET buried=-1')],
    flag: ['Flag', () => { if (!(arg >= 0 && arg <= 7)) throw bad('Bad flag'); each('UPDATE cards SET flag=?', arg); }],
    color: ['Card colour', () => each('UPDATE cards SET color=?', color(arg))],
    move: ['Change deck', () => {
      const did = ensureDeck(arg); if (get('SELECT filtered f FROM decks WHERE id=?', did).f) throw bad('Cards can’t be moved into a custom study deck by hand');
      each('UPDATE cards SET did=?,odid=0,fpos=0', did);
    }],
    forget: ['Reset cards', () => { let p = nextPos(); for (const id of ids) run('UPDATE cards SET did=CASE WHEN odid THEN odid ELSE did END,odid=0,state=0,due=?,ivl=0,stability=NULL,difficulty=NULL,step=0,last_review=NULL,reps=0,lapses=0 WHERE id=?', p++, id); }],
    setDue: ['Set due date', () => {
      const m = /^(\d{1,5})(?:-(\d{1,5}))?(!?)$/.exec(String(arg).trim()); if (!m) throw bad('Use a number of days, or a range like 1-7');
      const lo = +m[1], hi = Math.max(lo, +(m[2] ?? m[1]));
      for (const c of all(`SELECT * FROM cards WHERE id IN (${inList(ids)})`)) {
        const days = lo + hash(`${c.id}:${today()}`) % (hi - lo + 1);
        const ivl = c.state === 2 && !m[3] ? c.ivl : Math.max(1, days);
        run('UPDATE cards SET did=CASE WHEN odid THEN odid ELSE did END,odid=0,state=2,due=?,ivl=?,stability=?,difficulty=?,step=0,last_review=coalesce(last_review,?) WHERE id=?',
          today() + days, ivl, c.stability && !m[3] ? c.stability : ivl, c.difficulty ?? 5, clock.now(), c.id);
      }
    }],
    reposition: ['Reposition', () => { let p = Math.max(0, +arg | 0); for (const id of ids) run('UPDATE cards SET due=? WHERE id=? AND state=0', p++, id); }],
    addTags: ['Add tags', () => { for (const nid of noteIds()) run('UPDATE notes SET tags=?,mod=? WHERE id=?', packTags(get('SELECT tags t FROM notes WHERE id=?', nid).t + ' ' + parseTags(arg).join(' ')), clock.now(), nid); }],
    removeTags: ['Remove tags', () => {
      const rm = new Set(parseTags(arg).map((t) => t.toLowerCase()));
      for (const nid of noteIds()) run('UPDATE notes SET tags=?,mod=? WHERE id=?', packTags(parseTags(get('SELECT tags t FROM notes WHERE id=?', nid).t).filter((t) => !rm.has(t.toLowerCase()))), clock.now(), nid);
    }],
    delete: ['Delete notes', () => deleteNotes(noteIds())],
  };
  if (!Object.hasOwn(ops, op)) throw bad('Unknown action');
  undoable(ops[op][0], ops[op][1], ids.length === 1 ? { cid: ids[0] } : null);
}
export function findReplace(nids, { find, replace, regex, matchCase, field }) {
  if (!find) throw bad('Enter something to find');
  let re; try { re = new RegExp(regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'g' : 'gi'); } catch { throw bad('That regular expression isn’t valid'); }
  const rep = regex ? replace : () => replace; let n = 0;
  undoable('Find and replace', () => {
    for (const id of nids) {
      const r = get('SELECT * FROM notes WHERE id=?', id); if (!r) continue; const nt = notetype(r.ntid); const v = r.flds.split('\x1f');
      const nv = v.map((x, i) => (field && nt.fields[i]?.name !== field ? x : x.replace(re, rep)));
      if (nv.some((x, i) => x !== v[i])) { saveFlds(id, nv, nt.sortf); generateCards(id, null, nt); n++; }
    }
  });
  return n;
}
export { isEmptyField };

import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { DatabaseSync } from 'node:sqlite';
import * as D from './db.js';
import * as N from './notes.js';
import * as Q from './queue.js';
import * as A from './anki.js';
import * as S from './stats.js';
import * as P from './notify.js';
import * as T from './timer.js';
import * as L from './link.js';
import * as I from './ai.js';
import * as F from './docs.js';
import * as H from './phone.js';
import { recap } from './recap.js';
import * as Z from './quiz.js';
import * as E from './planner.js';
import { quests } from './quests.js';
import * as U from './usage.js';
import { facts } from './facts.js';
import { awards, score, note } from './awards.js';
import { forecast } from './forecast.js';
import { BUDDIES } from '../public/js/buddies.js';
import * as G from './gdrive.js';
import { findCards } from './search.js';
import { parseSteps, parseGaps } from './sched.js';
import { renderCard } from './render.js';
import { validTz, dayToISO } from './time.js';
import { isMilestone } from './streak.js';

const { all, get, run, undoable } = D; const { bad } = N;
const root = path.resolve(import.meta.dirname, '..'); const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
export function hashPassword(pw) { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`; }
const checkPassword = (pw, h) => { if (!h) return false; const [salt, k] = h.split(':'); return crypto.timingSafeEqual(crypto.scryptSync(String(pw), salt, 32), Buffer.from(k, 'hex')); };
/** Uses APP_PASSWORD if set; otherwise invents one on first run and returns it to be shown once. */
export function initPassword() {
  if (process.env.APP_PASSWORD) { const h = D.getRaw('password'); if (!h || !checkPassword(process.env.APP_PASSWORD, h)) { D.setRaw('password', hashPassword(process.env.APP_PASSWORD)); run('DELETE FROM sessions'); } return null; }
  if (D.getRaw('password')) return null; const pw = crypto.randomBytes(9).toString('base64url'); D.setRaw('password', hashPassword(pw)); return pw;
}
const cookie = (req, n) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${n}=`))?.slice(n.length + 1);
const ids = (v) => { if (!Array.isArray(v)) throw bad('Nothing selected'); return v.map((x) => { if (!Number.isSafeInteger(x)) throw bad('Bad id'); return x; }); };

export function createApp() {
  const app = express(); app.disable('x-powered-by'); app.set('trust proxy', 1); app.set('etag', false);
  app.use((req, res, nx) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; media-src 'self' https: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" });
    // Only this site's own pages may change anything.
    if (!['GET', 'HEAD'].includes(req.method)) { const o = req.headers.origin; let host = null; try { host = o && new URL(o).host; } catch { host = 'invalid'; } if ((o && host !== req.headers.host && host !== req.headers['x-forwarded-host']) || (!o && req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return res.status(403).json({ error: 'Request came from another site' }); }
    nx();
  });
  const mod = (p) => express.static(path.join(root, 'node_modules', p), { maxAge: '30d', etag: true });
  app.use('/vendor/katex', mod('katex/dist')); app.use('/vendor/dompurify', mod('dompurify/dist')); app.use('/vendor/display', mod('@fontsource-variable/bricolage-grotesque')); app.use('/vendor/text', mod('@fontsource-variable/figtree'));
  app.use(express.static(path.join(root, 'public'), { etag: true, setHeaders: (r) => r.set('Cache-Control', 'no-cache') }));

  // Readable before signing in, and without internet.
  for (const n of ['PRIVACY', 'TERMS']) app.get(`/legal/${n.toLowerCase()}.md`, (req, res) => { res.set('Cache-Control', 'no-cache'); res.type('text/plain'); res.sendFile(`${n}.md`, { root }); });

  /* ---- Signing in ---- */
  const fails = []; const WAIT = 15 * 60000; const json = express.json({ limit: '30mb' });
  const signIn = (req, res) => { const t = crypto.randomBytes(32).toString('base64url'); run('DELETE FROM sessions WHERE seen<?', Date.now() - 90 * 864e5); run('INSERT INTO sessions VALUES(?,?,?)', sha(t), Date.now(), Date.now()); res.cookie('stoke', t, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 365 * 864e5, path: '/' }); };
  app.post('/api/login', json, (req, res) => {
    const cut = Date.now() - WAIT; while (fails[0]?.at < cut) fails.shift();
    // Counted per address, so a stranger guessing doesn't lock you out. The overall limit is a backstop against guessing from many addresses.
    if (fails.length >= 1000 || fails.filter((f) => f.ip === req.ip).length >= 15) throw bad('Too many attempts. Wait 15 minutes and try again.', 429);
    if (!checkPassword(req.body?.password ?? '', D.getRaw('password'))) { fails.push({ at: Date.now(), ip: req.ip }); throw bad('That password isn’t right', 401); } signIn(req, res); res.json({ ok: true });
  });
  app.use(['/api', '/media'], (req, res, nx) => { if (H.signedIn(cookie(req, 'stokeapp'))) return nx(); const t = cookie(req, 'stoke'); const s = t && get('SELECT * FROM sessions WHERE token=?', sha(t)); if (!s) return res.status(401).json({ error: 'Please sign in' }); if (Date.now() - s.seen > 864e5) run('UPDATE sessions SET seen=? WHERE token=?', Date.now(), s.token); nx(); });
  app.get('/media/:name', (req, res) => { res.set({ 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:", 'Cache-Control': 'private, max-age=86400' }); res.sendFile(path.basename(req.params.name), { root: D.mediaDir(), dotfiles: 'deny' }, (e) => { if (e && !res.headersSent) res.status(404).end(); }); });
  const big = express.raw({ type: () => true, limit: '1gb' });

  /* ---- Files (raw bodies, so before the JSON parser) ---- */
  app.post('/api/media', express.raw({ type: () => true, limit: '100mb' }), (req, res) => { if (!req.body?.length) throw bad('That file is empty'); let n = String(req.query.name || 'file');
    // Two devices may both add an “image.jpg”, so names carry a fingerprint once they sync.
    if (L.linked()) { const x = path.extname(n); n = `${path.basename(n, x)}-${sha(req.body).slice(0, 10)}${x}`; } res.json({ name: A.saveMedia(n, req.body) }); });
  app.post('/api/docs', express.raw({ type: () => true, limit: '100mb' }), async (req, res) => res.json(await F.addFile(String(req.query.name || 'file'), req.body)));
  app.post('/api/import/apkg', big, (req, res) => res.json(A.importApkg(req.body, { scheduling: req.query.scheduling !== '0', update: req.query.update !== '0', name: String(req.query.name || '') })));
  app.post('/api/restore', big, async (req, res) => { await L.idle(); restore(req.body); res.json({ ok: true }); });
  app.use(json);
  const attach = (res, name, data) => { res.attachment(name); res.send(data); };
  const day = () => dayToISO(D.today());
  app.get('/api/export/apkg', (req, res) => attach(res, `stoke-${day()}.apkg`, A.exportApkg({ did: Number(req.query.deck) || null, scheduling: req.query.scheduling !== '0', media: req.query.media !== '0' })));
  app.get('/api/export/deck/:id', (req, res) => { const d = get('SELECT name FROM decks WHERE id=?', +req.params.id); if (!d) throw bad('That deck no longer exists', 404); attach(res, A.fileName(d.name), A.exportApkg({ did: +req.params.id, scheduling: false, share: true })); });
  app.get('/api/export/text', (req, res) => attach(res, `stoke-${day()}.txt`, Buffer.from(A.exportText(Number(req.query.deck) || null))));
  app.get('/api/backup', (req, res) => attach(res, `stoke-backup-${day()}.zip`, backupZip()));
  app.post('/api/import/text/preview', (req, res) => { const p = A.parseText(String(req.body.text || ''), req.body.separator); res.json({ ...p, count: p.rows.length, rows: p.rows.slice(0, 5) }); });
  app.post('/api/import/notebook', (req, res) => res.json(A.importNotebook(String(req.body.text || ''), req.body)));
  app.post('/api/import/text', (req, res) => res.json(A.importText(String(req.body.text || ''), req.body)));

  H.routes(app);
  /* ---- Home ---- */
  app.get('/api/home', (req, res) => {
    D.tx(() => Q.letGo()); // a mistakes session that was closed halfway, or undone after it ended, mustn't hold on to cards
    const t = Q.deckTree();
    res.json({ decks: t.decks.filter((d) => !N.spareDeck(d, t.decks)).map((d) => ({ id: d.id, name: d.name, preset: d.preset, filtered: d.filtered, description: d.description, look: d.look && JSON.parse(d.look), plan: d.plan || null, parent: d.parent?.id ?? null, total: d.counts.total, new: d.counts.new, learn: d.counts.learn, review: d.counts.review })), streak: Q.streakInfo(), settings: D.settings(), undo: D.undoLabel(), quests: quests(), mistakes: Q.mistakes().length, usual: U.usual(), score: score() });
  });
  app.get('/api/facts', (req, res) => res.json(facts()));
  app.post('/api/here', (req, res) => { U.seen(req.body.on !== false); res.json({ ok: true }); });
  app.get('/api/streak', (req, res) => res.json(Q.streakInfo()));
  app.post('/api/undo', (req, res) => { const u = D.undo(); if (!u) throw bad('Nothing to undo'); res.json({ ...u, undo: D.undoLabel() }); });

  /* ---- Studying ---- */
  const skips = (l) => (Array.isArray(l) ? l : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 500);
  app.post('/api/quiz', (req, res) => res.json(Z.make(Number(req.body.did) || null, req.body)));
  app.post('/api/quiz/answer', (req, res) => { const r = Z.answer(Number(req.body.cid), !!req.body.right, req.body.ms); if (r.streak) { P.celebrate(r.streak).catch((e) => console.error('Push failed:', e.message)); L.soon(0); } res.json(r); });
  app.post('/api/match', (req, res) => res.json(Z.pairs(Number(req.body.did) || null)));
  app.get('/api/awards', (req, res) => res.json(awards()));
  app.post('/api/awards/:id', (req, res) => { note(req.params.id); res.json({ ok: true }); });
  app.post('/api/mistakes', (req, res) => res.json(Q.studyMistakes()));
  app.post('/api/mistakes/leave', (req, res) => { D.tx(() => Q.letGo()); res.json({ ok: true }); });
  app.put('/api/decks/:id/exam', (req, res) => { if (!get('SELECT 1 x FROM decks WHERE id=? AND filtered IS NULL', +req.params.id)) throw bad('That deck no longer exists', 404); E.setExam(+req.params.id, req.body.date || null); res.json({ ok: true }); });
  app.get('/api/recap/:period', (req, res) => res.json(recap(req.params.period, Number(req.query.back) || 0)));
  app.post('/api/goal/lock', (req, res) => { Q.lockGoal(Number(req.body.days)); res.json(Q.streakInfo()); });
  app.get('/api/study/:did', (req, res) => res.json({ ...Q.next(+req.params.did, Number(req.query.card) || null, skips(String(req.query.skip || '').split(','))), undo: D.undoLabel() }));
  app.post('/api/answer', (req, res) => {
    const { cid, rating, ms, did } = req.body; const r = Q.answer(cid, rating, ms); if (r.streak) { P.celebrate(r.streak).catch((e) => console.error('Push failed:', e.message)); L.soon(0); } // tell Google at once, so no email nags about a finished day
    let nx; try { nx = Q.next(did, null, skips(req.body.skip)); } catch { nx = null; } res.json({ ...r, next: nx && { ...nx, undo: D.undoLabel() } });
  });
  app.post('/api/custom/:did', (req, res) => res.json(Q.customStudy(+req.params.did, req.body)));
  app.post('/api/filtered', (req, res) => res.json(Q.createFiltered(req.body.name, req.body)));
  app.post('/api/filtered/:did/:op', (req, res) => { const d = +req.params.did; if (!get('SELECT filtered f FROM decks WHERE id=?', d)?.f) throw bad('That isn’t a custom study deck'); if (req.params.op === 'rebuild') res.json({ count: Q.rebuildFiltered(d) }); else if (req.params.op === 'empty') { undoable('Empty custom study deck', () => N.emptyFiltered(d)); res.json({ ok: true }); } else throw bad('Unknown action', 404); });

  /* ---- Decks and options ---- */
  app.post('/api/decks', (req, res) => { const n = N.cleanDeckName(req.body.name); N.makeRoom(n); if (N.deckByName(n)) throw bad('You already have a deck with that name'); res.json({ id: undoable('Create deck', () => N.ensureDeck(n)) }); });
  app.patch('/api/decks/:id', (req, res) => { const id = +req.params.id; const b = req.body; undoable('Edit deck', () => { if (b.name !== undefined) N.renameDeck(id, b.name); if (b.description !== undefined) run('UPDATE decks SET description=? WHERE id=?', String(b.description), id); if (b.look !== undefined) { const l = { deck: N.color(b.look?.deck), card: N.color(b.look?.card) }; for (const k of Object.keys(l)) if (!l[k]) delete l[k]; run('UPDATE decks SET look=? WHERE id=?', Object.keys(l).length ? JSON.stringify(l) : null, id); } if (b.preset !== undefined) { if (!get('SELECT 1 x FROM presets WHERE id=?', b.preset)) throw bad('Unknown preset'); const list = b.withChildren ? N.subtree(id).map((d) => d.id) : [id]; for (const d of list) run('UPDATE decks SET preset=? WHERE id=?', b.preset, d); } }); res.json({ ok: true }); });
  app.delete('/api/decks/:id', (req, res) => { N.deleteDeck(+req.params.id); res.json({ ok: true }); });
  app.post('/api/decks/:id/unbury', (req, res) => { const l = N.inList(N.subtree(+req.params.id).map((d) => d.id)); undoable('Unbury', () => run(`UPDATE cards SET buried=-1 WHERE did IN (${l})`)); res.json({ ok: true }); });
  app.get('/api/presets', (req, res) => res.json(all('SELECT id FROM presets ORDER BY name').map((r) => ({ ...Q.preset(r.id), decks: get('SELECT count(*) c FROM decks WHERE preset=? AND filtered IS NULL', r.id).c }))));
  const cleanCfg = (c) => {
    const o = { ...D.DEFAULT_PRESET }; for (const k of Object.keys(o)) if (c[k] !== undefined) o[k] = c[k]; parseSteps(o.learnSteps); parseSteps(o.relearnSteps); if (!['auto', 'gaps'].includes(o.spacing)) throw bad('Unknown way of spacing cards'); if (o.spacing === 'gaps') o.gaps = parseGaps(o.gaps).join(' ');
    const n = (k, a, b, l) => { o[k] = Number(o[k]); if (!(o[k] >= a && o[k] <= b)) throw bad(`${l} must be between ${a} and ${b}`); };
    n('newPerDay', 0, 9999, 'New cards per day'); n('reviewsPerDay', 0, 9999, 'Reviews per day'); n('retention', 0.7, 0.99, 'Target recall'); n('maxInterval', 1, 36500, 'Longest interval'); n('leechThreshold', 0, 99, 'Leech threshold'); n('maxAnswerSecs', 5, 7200, 'Longest answer time');
    for (const k of ['newPerDay', 'reviewsPerDay', 'maxInterval', 'leechThreshold']) o[k] = Math.round(o[k]);
    if (!Array.isArray(o.params) || ![0, 17, 19, 21].includes(o.params.length) || !o.params.every(Number.isFinite)) throw bad('Scheduling parameters must be empty, or 17, 19 or 21 numbers'); return o;
  };
  app.post('/api/presets', (req, res) => { const id = D.newId('presets'); undoable('Add preset', () => run('INSERT INTO presets VALUES(?,?,?)', id, String(req.body.name || 'New preset'), JSON.stringify(cleanCfg(req.body.config || {})))); res.json({ id }); });
  app.put('/api/presets/:id', (req, res) => { const id = +req.params.id; const old = Q.preset(id); if (old.id !== id) throw bad('That preset no longer exists', 404); const cfg = cleanCfg(req.body.config); undoable('Edit deck options', () => { run('UPDATE presets SET name=?,config=? WHERE id=?', String(req.body.name || old.name), JSON.stringify(cfg), id); if (JSON.stringify(cfg.params) !== JSON.stringify(old.config.params)) S.recomputeMemory(id); }); res.json({ ok: true }); });
  app.delete('/api/presets/:id', (req, res) => { const id = +req.params.id; if (id === 1) throw bad('The default preset can’t be deleted'); undoable('Delete preset', () => { run('UPDATE decks SET preset=1 WHERE preset=?', id); run('DELETE FROM presets WHERE id=?', id); }); res.json({ ok: true }); });
  // What unsaved options would mean, next to how things are now. `deck` may be about to join this preset.
  app.post('/api/presets/:id/forecast', (req, res) => { const id = +req.params.id; const deck = Number(req.body.deck) || null; const cfg = cleanCfg(req.body.config || {}); const ids = new Set(all('SELECT id FROM decks WHERE preset=? AND filtered IS NULL', id).map((r) => r.id)); if (deck) for (const d of req.body.withChildren ? N.subtree(deck) : [get('SELECT id FROM decks WHERE id=?', deck)]) if (d) ids.add(d.id); const by = new Map(); for (const d of ids) { const p = get('SELECT preset p FROM decks WHERE id=?', d).p; if (!by.has(p)) by.set(p, []); by.get(p).push(d); } const was = [...by].map(([p, l]) => forecast(l, Q.preset(p).config)); const sum = (k) => was.reduce((n, x) => n + x[k], 0); res.json({ now: { perDay: sum('perDay'), minutes: sum('minutes') }, next: forecast([...ids], cfg) }); });
  app.post('/api/presets/:id/optimize', async (req, res) => res.json(await S.optimize(+req.params.id)));

  /* ---- Notes and cards ---- */
  const noteView = (id) => { const n = get('SELECT * FROM notes WHERE id=?', id); if (!n) throw bad('That note no longer exists', 404); const nt = N.notetype(n.ntid); return { id: n.id, ntid: n.ntid, notetype: nt.name, fields: N.fieldMap(nt, n.flds), tags: n.tags.trim().split(/\s+/).filter(Boolean), cards: all('SELECT id,ord,did,odid FROM cards WHERE nid=? ORDER BY ord', id) }; };
  app.post('/api/notes', (req, res) => { const id = N.addNote(req.body); res.json({ id, cards: get('SELECT count(*) c FROM cards WHERE nid=?', id).c }); });
  app.get('/api/notes/:id', (req, res) => res.json(noteView(+req.params.id)));
  app.put('/api/notes/:id', (req, res) => { N.updateNote(+req.params.id, req.body); res.json(noteView(+req.params.id)); });
  app.post('/api/notes/dupes', (req, res) => res.json({ ids: N.duplicatesOf(req.body.ntid, req.body.first, req.body.except) }));
  app.post('/api/notes/change-type', (req, res) => { const { nids, to, fmap, tmap } = req.body; N.changeNotetype(ids(nids), to, fmap, tmap); res.json({ ok: true }); });
  app.post('/api/notes/find-replace', (req, res) => res.json({ count: N.findReplace(noteIds(ids(req.body.ids)), req.body) }));
  const noteIds = (c) => [...new Set(N.chunk(c).flatMap((x) => all(`SELECT nid FROM cards WHERE id IN (${N.inList(x)})`).map((r) => r.nid)))];
  app.post('/api/cards/op', (req, res) => { const had = Q.counted(); N.cardOp(ids(req.body.ids), req.body.op, req.body.arg); let streak = null;
    if (!had && Q.counted()) { const s = Q.streakInfo(); streak = { ...s, milestone: isMilestone(s.current) }; P.celebrate(streak).catch((e) => console.error('Push failed:', e.message)); L.soon(0); }
    res.json({ undo: D.undoLabel(), streak }); });
  app.post('/api/cards/delete', (req, res) => { N.deleteCards(ids(req.body.ids), 'Delete cards'); res.json({ ok: true }); });
  app.post('/api/cards/mark/:cid', (req, res) => { const c = get('SELECT c.id,n.tags FROM cards c JOIN notes n ON n.id=c.nid WHERE c.id=?', +req.params.cid); if (!c) throw bad('That card no longer exists', 404); const on = !/ marked /i.test(c.tags); N.cardOp([c.id], on ? 'addTags' : 'removeTags', 'marked'); res.json({ marked: on }); });
  app.get('/api/cards/:id', (req, res) => res.json(S.cardInfo(+req.params.id)));
  app.get('/api/cards/:id/view', (req, res) => res.json(Q.cardView(+req.params.id)));
  const SORT = { sfld: 'n.sfld COLLATE NOCASE', due: 'c.state=0 DESC, CASE c.state WHEN 2 THEN c.due WHEN 0 THEN c.due ELSE 0 END', deck: '(SELECT name FROM decks d WHERE d.id=c.did)', added: 'c.id', edited: 'n.mod', ivl: 'c.ivl', reps: 'c.reps', lapses: 'c.lapses', d: 'c.difficulty', s: 'c.stability', type: 'n.ntid' };
  app.get('/api/browse', (req, res) => {
    const dir = req.query.dir === 'desc' ? 'DESC' : 'ASC'; const col = (Object.hasOwn(SORT, req.query.sort) ? SORT[req.query.sort] : 'c.id').split(', ').map((x) => `${x.replace(/ DESC$/, '')} ${dir}`).join(', '); const found = findCards(String(req.query.q || ''), { order: `${col}, c.id` }); const off = Math.max(0, +req.query.offset || 0); const page = found.slice(off, off + 100);
    const rows = new Map(all(`SELECT c.*,n.sfld,n.tags,n.mod,n.ntid,d.name deck FROM cards c JOIN notes n ON n.id=c.nid LEFT JOIN decks d ON d.id=(CASE WHEN c.odid THEN c.odid ELSE c.did END) WHERE c.id IN (${N.inList(page)})`).map((r) => [r.id, r])); const nts = new Map(); const t = D.today();
    res.json({ total: found.length, ids: req.query.ids ? found : undefined, rows: page.map((id) => { const r = rows.get(id); if (!nts.has(r.ntid)) nts.set(r.ntid, N.notetype(r.ntid)); const nt = nts.get(r.ntid); return { id, nid: r.nid, sfld: r.sfld.replace(/\{\{c[\d,]+::(.*?)(?:::.*?)?\}\}/g, '$1').slice(0, 200), deck: r.deck, notetype: nt.name, card: nt.cloze ? `Blank ${r.ord + 1}` : nt.templates[r.ord]?.name, state: r.state, due: r.state === 2 ? { days: r.due - t, date: dayToISO(r.due) } : r.state === 0 ? { pos: r.due } : { at: r.due }, ivl: r.ivl, reps: r.reps, lapses: r.lapses, flag: r.flag, suspended: !!r.suspended, buried: r.buried >= t, tags: r.tags.trim(), mod: r.mod }; }) });
  });
  app.get('/api/tags', (req, res) => { const m = new Map(); for (const r of all("SELECT tags,count(*) c FROM notes WHERE trim(tags)<>'' GROUP BY tags")) for (const t of r.tags.trim().split(/\s+/)) m.set(t, (m.get(t) || 0) + r.c); res.json([...m].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name))); });
  app.post('/api/tags/rename', (req, res) => { const { from, to } = req.body; const nt = N.parseTags(to); if (to && nt.length !== 1) throw bad('A tag can’t contain spaces'); const lo = from.toLowerCase(); let n = 0; undoable(to ? 'Rename tag' : 'Delete tag', () => { for (const r of all('SELECT id,tags FROM notes WHERE lower(tags) LIKE ?', `%${lo.replace(/[%_]/g, '_')}%`)) { const old = N.parseTags(r.tags); const nx = old.map((t) => { const l = t.toLowerCase(); return l === lo ? nt[0] : l.startsWith(`${lo}::`) ? (to ? nt[0] + t.slice(from.length) : null) : t; }).filter(Boolean); if (nx.join(' ') !== old.join(' ')) { run('UPDATE notes SET tags=? WHERE id=?', N.packTags(nx), r.id); n++; } } }); res.json({ count: n }); });

  /* ---- Note types ---- */
  app.get('/api/notetypes', (req, res) => res.json(N.notetypes()));
  app.post('/api/notetypes', (req, res) => res.json({ id: undoable('Add note type', () => N.createNotetype(req.body)) }));
  app.put('/api/notetypes/:id', (req, res) => { N.updateNotetype(+req.params.id, req.body); res.json(N.notetype(+req.params.id)); });
  app.delete('/api/notetypes/:id', (req, res) => { N.deleteNotetype(+req.params.id); res.json({ ok: true }); });
  app.post('/api/preview', (req, res) => { const { nt, fields, ord = 0, tags = '' } = req.body; const tpl = nt.templates[nt.cloze ? 0 : ord]; if (!tpl) throw bad('No such template'); res.json({ ...renderCard({ nt, tpl, ord, fields, special: { Tags: tags, Deck: 'Deck', Subdeck: 'Deck', Card: tpl.name, Type: nt.name, CardFlag: '' } }), css: nt.css }); });

  /* ---- Tools, stats, settings ---- */
  app.get('/api/stats', (req, res) => res.json(S.stats(Number(req.query.deck) || null, Number(req.query.days) || 0)));
  app.get('/api/tools/empty-cards', (req, res) => res.json(N.emptyCards()));
  const unused = () => { const used = new Set(); for (const n of all('SELECT flds FROM notes')) A.mediaRefs(n.flds).forEach((r) => used.add(r)); for (const n of N.notetypes()) A.mediaRefs(n.css + n.templates.map((t) => t.qfmt + t.afmt).join(' ')).forEach((r) => used.add(r)); const files = new Set(fs.readdirSync(D.mediaDir())); const docs = new Set(F.files()); return { unused: [...files].filter((f) => !used.has(f) && (f.startsWith(F.PREFIX) ? !docs.has(f) : !f.startsWith('_'))), missing: [...used].filter((f) => !files.has(f) && !/^(https?:|data:|\/)/.test(f) && !/%[0-9a-f]{2}/i.test(f)) }; };
  app.get('/api/tools/media', (req, res) => res.json(unused()));
  app.post('/api/tools/media/clean', (req, res) => { const u = unused().unused; for (const f of u) fs.rmSync(path.join(D.mediaDir(), f)); res.json({ count: u.length }); });
  app.put('/api/settings', (req, res) => {
    const cur = D.settings(); const o = { ...cur }; for (const k of Object.keys(D.DEFAULT_SETTINGS)) if (k !== 'goalLock' && req.body[k] !== undefined) o[k] = req.body[k];
    if (req.body.easyDays !== undefined) E.checkEasy(o.easyDays);
    if (!Object.hasOwn(BUDDIES, String(o.buddy))) throw bad('Unknown study buddy'); for (const k of ['swipeLeft', 'swipeRight', 'swipeUp', 'swipeDown']) if (!['again', 'hard', 'good', 'easy', 'skip', 'question', 'none'].includes(o[k])) throw bad('Unknown swipe'); if (!['none', 'answer', 'skip'].includes(o.swipeFront)) throw bad('Unknown swipe');
    const until = Q.goalLocked(); if (until && (Number(o.goal) !== cur.goal || !!o.goalAny !== cur.goalAny)) throw bad(`You locked your daily goal until ${new Date(until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: cur.tz || 'UTC' })}`);
    if (!validTz(o.tz)) throw bad('Unknown time zone'); for (const k of ['reminderTime', 'warnTime', 'quietFrom', 'quietTo']) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(o[k])) throw bad('Enter times like 18:00');
    const int = (k, a, b, l) => { o[k] = Math.round(Number(o[k])); if (!(o[k] >= a && o[k] <= b)) throw bad(`${l} must be between ${a} and ${b}`); }; int('goal', 1, 999, 'Daily goal'); int('rollover', 0, 12, 'Start of day'); int('learnAhead', 0, 720, 'Learn-ahead minutes'); int('focusMin', 1, 180, 'Focus minutes'); int('breakMin', 1, 60, 'Short break minutes'); int('longMin', 1, 120, 'Long break minutes'); int('longEvery', 1, 12, 'Sessions before a long break'); if (!['auto', 'light', 'dark'].includes(o.theme)) throw bad('Unknown theme'); if (!['playful', 'gentle'].includes(o.tone)) throw bad('Unknown reminder style'); for (const k of ['reminderOn', 'warnOn', 'emailReminder', 'emailWarn', 'swipe', 'haptics', 'welcomed', 'goalAny', 'buddyOn', 'toured', 'questsOn', 'xpOn', 'smartTime', 'factsOn', 'factsAi', 'celebrateOn']) o[k] = !!o[k];
    D.tx(() => { D.setRaw('app', o); Q.updateToday(); }); if (String(cur.easyDays) !== String(o.easyDays)) E.spread(); res.json(D.settings());
  });
  app.post('/api/password', (req, res) => { if (process.env.APP_PASSWORD) throw bad('The password is set by the server’s APP_PASSWORD setting, so change it there'); if (!checkPassword(req.body.current ?? '', D.getRaw('password'))) throw bad('Your current password isn’t right'); if (String(req.body.next || '').length < 8) throw bad('Use at least 8 characters'); D.setRaw('password', hashPassword(req.body.next)); run('DELETE FROM sessions'); signIn(req, res); res.json({ ok: true }); });
  app.post('/api/logout', (req, res) => { run('DELETE FROM sessions WHERE token=?', sha(cookie(req, 'stoke'))); res.clearCookie('stoke'); res.json({ ok: true }); });

  /* ---- Focus timer ---- */
  app.get('/api/timer', (req, res) => { T.sync(); res.json(T.view()); });
  app.post('/api/timer/:op', (req, res) => res.json(T.act(req.params.op, req.body || {})));
  app.get('/api/time', (req, res) => { T.sync(); res.json(T.studyTime(Number(req.query.days) || 0)); });
  app.delete('/api/time/:id', (req, res) => { T.deleteSession(+req.params.id); res.json({ ok: true }); });

  /* ---- Google: Drive, sync, email ---- */
  app.get('/api/link', (req, res) => res.json(L.view()));
  app.post('/api/link', async (req, res) => res.json(await L.connect(req.body.input)));
  app.delete('/api/link', async (req, res) => { await L.disconnect(); res.json(L.view()); });
  app.get('/api/link/code', (req, res) => res.json({ code: L.code() }));
  app.get('/api/link/signin', (req, res) => res.json(G.progress()));
  app.post('/api/link/signin', async (req, res) => res.json(await L.signIn()));
  app.delete('/api/link/signin', (req, res) => { G.cancel(); res.json({ ok: true }); });
  app.put('/api/link/client', async (req, res) => { await G.setClient(req.body); res.json(L.view()); });
  app.post('/api/link/sync', async (req, res) => { const r = req.body?.soft ? await L.soon() : await L.sync(); res.json({ ...L.view(), ...r }); });
  app.post('/api/link/test-email', async (req, res) => res.json(await L.testEmail()));
  app.get('/api/link/backups', async (req, res) => res.json(await L.backups()));
  app.post('/api/link/restore', async (req, res) => { const z = await L.fetchBackup(String(req.body.id)); await L.idle(); restore(z); await L.sync(); res.json({ ok: true }); });

  /* ---- Assistant ---- */
  app.get('/api/ai', (req, res) => res.json(I.view()));
  app.put('/api/ai', async (req, res) => res.json(await I.setup(req.body)));
  app.delete('/api/ai', (req, res) => { I.forget(); res.json(I.view()); });
  app.get('/api/ai/models', async (req, res) => res.json(await I.models()));
  app.post('/api/ai/cards', async (req, res) => res.json(await I.makeCards(req.body)));
  app.post('/api/ai/prompt', (req, res) => res.json({ prompt: I.promptFor(req.body) }));
  app.post('/api/ai/parse', (req, res) => res.json(I.parseCards(req.body.reply, String(req.body.text || ''))));
  app.post('/api/ai/add', (req, res) => res.json(I.addCards(req.body)));
  app.get('/api/docs', (req, res) => res.json(F.list()));
  app.post('/api/docs/photos', (req, res) => res.json({ scan: F.addPhotos(String(req.body.name || 'Photos'), I.pics(req.body.images, 30)) }));
  app.post('/api/docs/scan/:token', async (req, res) => res.json(await F.scanStep(req.params.token, I.transcribe)));
  app.get('/api/docs/:id', (req, res) => res.json(F.read(+req.params.id, Number(req.query.from) || 1, Number(req.query.to) || Infinity)));
  app.patch('/api/docs/:id', (req, res) => res.json(F.edit(+req.params.id, req.body)));
  app.delete('/api/docs/:id', (req, res) => { F.remove(+req.params.id); res.json({ ok: true }); });
  app.post('/api/ai/chat', async (req, res) => res.json(await I.chat(req.body)));

  /* ---- Notifications ---- */
  app.get('/api/push', (req, res) => res.json(H.phone.on ? { devices: H.notifying() ? [{ endpoint: 'phone', label: 'This phone' }] : [] } : { key: P.vapid().publicKey, devices: all('SELECT endpoint,label,created FROM push_subs ORDER BY created') }));
  app.post('/api/push', (req, res) => { const s = req.body.sub; let u; try { u = new URL(s.endpoint); } catch { throw bad('Bad subscription'); } if (u.protocol !== 'https:' || !s.keys?.p256dh || !s.keys?.auth) throw bad('Bad subscription'); run('INSERT INTO push_subs VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET json=excluded.json,label=excluded.label', s.endpoint, JSON.stringify(s), String(req.body.label || 'Device').slice(0, 80), Date.now()); if (req.secure) D.setRaw('origin', `https://${req.headers.host}`); res.json({ ok: true }); });
  app.post('/api/push/remove', (req, res) => { run('DELETE FROM push_subs WHERE endpoint=?', String(req.body.endpoint)); res.json({ ok: true }); });
  app.post('/api/push/test', async (req, res) => { const s = Q.streakInfo(); const r = await P.push({ title: 'Reminders are working', body: s.current ? `You’re on a ${s.current}-day streak.` : 'We’ll nudge you when it’s time to study.', tag: 'test', url: '/#/streak' }); if (!r.devices) throw bad('No devices are set up for notifications yet'); if (!r.sent) throw bad(`The notification couldn’t be delivered (${r.error || 'the device has unsubscribed; turn it on again'})`, 502); res.json(r); });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((e, req, res, _n) => { const st = e.status || 500; if (st >= 500 && !e.status) console.error(e); if (res.headersSent) return res.end(); res.status(st).json({ error: st === 500 ? 'Something went wrong on the server' : e.type === 'entity.too.large' ? 'That file is too large' : e.message }); });
  return app;
}

/* ---- Backups ---- */
const PRIVATE = ['password', 'vapid', 'origin', 'timer', 'link', 'oldlink', 'ai', 'phonenotify', 'gclient', 'phonebackup', 'usage', 'facts'];
/** Never hand out a backup that doesn't open: read it back, and store it uncompressed if it comes out wrong. */
export const packer = { zip: zipSync };
function checked(z) {
  for (const level of [6, 0]) { const out = packer.zip(z, { level }); try { if (Buffer.compare(unzipSync(out, { filter: (f) => f.name === 'stoke.db' })['stoke.db'], z['stoke.db']) === 0) return Buffer.from(out); } catch { /* try the plainer way */ } }
  throw new Error('The backup came out damaged');
}
export function backupZip({ media = true } = {}) {
  const f = path.join(D.dir(), 'export.tmp.db'); D.vacuumInto(f);
  try {
    // Credentials and device registrations stay out of the downloaded file.
    const d = new DatabaseSync(f); d.exec(`DELETE FROM sessions; DELETE FROM push_subs; DELETE FROM settings WHERE key IN (${PRIVATE.map((k) => `'${k}'`)}); VACUUM;`); d.close();
    const z = { 'stoke.db': fs.readFileSync(f) }; if (media) for (const m of fs.readdirSync(D.mediaDir())) z[`media/${m}`] = [fs.readFileSync(path.join(D.mediaDir(), m)), { level: 0 }]; return checked(z); 
  } finally { fs.rmSync(f, { force: true }); }
}
export function restore(buf) {
  let z; try { z = unzipSync(buf); } catch { throw bad('That isn’t a Stoke backup file'); } if (!z['stoke.db']) throw bad('That isn’t a Stoke backup file');
  const tmp = path.join(D.dir(), 'restore.tmp.db'); fs.writeFileSync(tmp, z['stoke.db']);
  try { const d = new DatabaseSync(tmp); const ok = d.prepare('PRAGMA integrity_check').get().integrity_check === 'ok'; d.prepare('SELECT count(*) FROM cards').get(); d.prepare('SELECT count(*) FROM streak_days').get(); d.close(); if (!ok) throw new Error('damaged'); } catch { fs.rmSync(tmp, { force: true }); throw bad('That backup is damaged, so nothing was changed'); }
  dailyBackup(true); // keep what was here before
  const keep = PRIVATE.map((k) => [k, D.getRaw(k)]); const ses = all('SELECT * FROM sessions'); const subs = all('SELECT * FROM push_subs'); const dir = D.dir(); D.close();
  for (const x of ['-wal', '-shm']) fs.rmSync(path.join(dir, `stoke.db${x}`), { force: true }); fs.renameSync(tmp, path.join(dir, 'stoke.db'));
  D.open(dir); D.tx(() => { for (const [k, v] of keep) if (v !== undefined) D.setRaw(k, v); run('DELETE FROM sessions'); run('DELETE FROM push_subs'); for (const s of ses) run('INSERT INTO sessions VALUES(?,?,?)', s.token, s.created, s.seen); for (const s of subs) run('INSERT INTO push_subs VALUES(?,?,?,?)', s.endpoint, s.json, s.label, s.created); });
  for (const [k, v] of Object.entries(z)) if (k.startsWith('media/') && k.length > 6) fs.writeFileSync(path.join(D.mediaDir(), A.safeName(k.slice(6))), v);
  L.restored();
}
export function dailyBackup(force = false) {
  const dir = path.join(D.dir(), 'backups'); fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, `${force ? `before-restore-${Date.now()}` : dayToISO(D.today())}.db`); if (!force && fs.existsSync(f)) return;
  D.vacuumInto(f); for (const re of [/^\d{4}-/, /^before-/]) for (const o of fs.readdirSync(dir).filter((x) => re.test(x)).sort().slice(0, -14)) fs.rmSync(path.join(dir, o));
}

L.hooks.backup = () => dailyBackup(true); L.hooks.zip = () => backupZip({ media: false }); // media has its own folder in Drive

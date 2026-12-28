import express from 'express';
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
import * as D from './db.js';
import { bad, readFile, toPassages } from './text.js';
import { runSearch } from './search.js';

const root = path.resolve(import.meta.dirname, '..'); const sha = (s) => crypto.createHash('sha256').update(s).digest('hex'); const HOUR = 3600e3; const WEEKS = 30 * 24 * HOUR;
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => `${salt}:${crypto.scryptSync(String(pw), salt, 32).toString('hex')}`;
const check = (pw, h) => crypto.timingSafeEqual(Buffer.from(hash(pw, h.split(':')[0])), Buffer.from(h));

/** Uses ADMIN_PASSWORD if set; otherwise makes one up on the first start and returns it to be shown once. */
export function initPassword() {
  const env = process.env.ADMIN_PASSWORD; const old = D.meta('password');
  if (env) { if (!old || !check(env, old)) { D.setMeta('password', hash(env)); D.run('DELETE FROM sessions'); } return null; }
  if (old) return null; const pw = crypto.randomBytes(9).toString('base64url'); D.setMeta('password', hash(pw)); return pw;
}
/** Made-up judgments for trying the site, added once to an empty collection. */
export function seedSamples() {
  if (D.meta('seeded')) return; D.setMeta('seeded', '1'); if (D.listCases().length) return;
  const dir = path.join(root, 'samples'); for (const f of fs.readdirSync(dir).sort()) { const [head, ...body] = fs.readFileSync(path.join(dir, f), 'utf8').split('\n---\n'); D.addCase({ ...Object.fromEntries(head.split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1)])), text: body.join('\n---\n'), sample: 1 }); }
}
/** Counts events per key over a sliding window, in memory only. */
function limiter(max, ms) { const m = new Map(); return (key) => { const now = Date.now(); if (m.size > 5000) for (const [k, v] of m) if (v.at(-1) < now - ms) m.delete(k); const l = (m.get(key) || []).filter((t) => t > now - ms); m.set(key, l); if (l.length >= max) return false; l.push(now); return true; }; }

export function createApp({ ai = null, perHour = Number(process.env.SEARCHES_PER_HOUR) || 20, perDay = Number(process.env.SEARCHES_PER_DAY) || 100 } = {}) {
  const app = express(); app.disable('x-powered-by'); app.set('trust proxy', 1);
  app.use((req, res, nx) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" });
    if (!['GET', 'HEAD'].includes(req.method)) { const o = req.headers.origin; let host = null; try { host = o && new URL(o).host; } catch { host = 'invalid'; } if ((o && host !== req.headers.host && host !== req.headers['x-forwarded-host']) || (!o && req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) throw bad('Request came from another site', 403); }
    nx();
  });
  app.use('/font', express.static(path.join(root, 'node_modules/@fontsource-variable/literata/files'), { maxAge: '365d', immutable: true }));
  app.use(express.static(path.join(root, 'public'), { extensions: ['html'], setHeaders: (r) => r.set('Cache-Control', 'no-cache') }));
  app.use('/api', (req, res, nx) => { res.set('Cache-Control', 'no-store'); nx(); });
  const json = express.json({ limit: '5mb' });

  /* ---- Searching ---- */
  app.get('/api/info', (req, res) => res.json({ ...D.info(), ai: !!ai }));
  app.get('/api/cases/:id', (req, res) => { const c = D.getCase(Number(req.params.id) || 0); if (!c) throw bad('That judgment is not in the collection.', 404); res.json(c); });
  const mine = limiter(perHour, HOUR); const everyone = limiter(perDay, 24 * HOUR);
  const year = (v) => { if (v === undefined || v === null || v === '') return null; const n = Number(v); if (!Number.isInteger(n) || n < 1800 || n > 2200) throw bad('Years need four digits, such as 2015.'); return n; };
  app.post('/api/search', json, async (req, res) => {
    const situation = String(req.body?.situation ?? '').trim(); const f = req.body?.filters || {};
    if (situation.length < 30) throw bad('Describe the situation in a sentence or two so there is something to compare.');
    if (situation.length > 30000) throw bad('That is too long. Keep it under 30,000 characters, about ten pages.');
    const filters = { court: String(f.court || ''), from: year(f.from), to: year(f.to) }; if (filters.from && filters.to && filters.from > filters.to) throw bad('The first year must be before the last year.');
    if (!mine(req.ip)) throw bad('You have reached the hourly search limit. Try again later.', 429); if (!everyone('all')) throw bad('This site has reached its search limit for today.', 429);
    res.type('application/x-ndjson').set('X-Accel-Buffering', 'no'); const send = (o) => { if (!res.writableEnded) res.write(`${JSON.stringify(o)}\n`); };
    try { send({ result: await runSearch({ situation, filters, ai, onStage: (stage, n) => send({ stage, n }) }) }); }
    catch (e) { if (!e.expose) console.error('Search failed:', e?.constructor?.name, e?.stack?.split('\n')[1]?.trim() ?? ''); send({ error: e.expose ? e.message : 'Something went wrong with this search. Please try again.' }); }
    res.end();
  });

  /* ---- Managing the collection ---- */
  const tries = limiter(10, HOUR / 4); const cookie = (req) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith('cases='))?.slice(6);
  app.post('/api/login', json, (req, res) => {
    if (!tries(req.ip)) throw bad('Too many attempts. Wait 15 minutes and try again.', 429); if (!check(req.body?.password ?? '', D.meta('password'))) throw bad('That password isn’t right.', 401);
    const t = crypto.randomBytes(32).toString('base64url'); D.run('DELETE FROM sessions WHERE made<?', Date.now() - WEEKS); D.run('INSERT INTO sessions VALUES(?,?)', sha(t), Date.now()); res.cookie('cases', t, { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: WEEKS, path: '/' }); res.json({ ok: true });
  });
  app.post('/api/logout', (req, res) => { D.run('DELETE FROM sessions WHERE token=?', sha(cookie(req) || '')); res.clearCookie('cases', { path: '/' }); res.json({ ok: true }); });
  app.use('/api/admin', (req, res, nx) => { if (!D.get('SELECT 1 x FROM sessions WHERE token=? AND made>?', sha(cookie(req) || ''), Date.now() - WEEKS)) throw bad('Please sign in.', 401); nx(); });
  app.get('/api/admin/cases', (req, res) => res.json({ cases: D.listCases(), ai: !!ai }));
  app.post('/api/admin/read', express.raw({ type: () => true, limit: '40mb' }), async (req, res) => {
    if (!Buffer.isBuffer(req.body)) throw bad('That file is empty.'); const text = await readFile(req.query.name || '', req.body); const draft = { name: '', citation: '', court: '', date: '', topics: '' }; let note = '';
    if (ai) try { const d = await ai.details(text); for (const k of Object.keys(draft)) draft[k] = String(d[k] || '').trim(); if (!D.validDate(draft.date)) draft.date = ''; } catch (e) { note = `The details couldn’t be filled in for you. ${e.expose ? e.message : ''}`.trim(); }
    if (toPassages(text).every((p) => p.para === null)) note = `${note} No paragraph numbers were found, so quotes will be shown as unnumbered. If this Word file numbers its paragraphs automatically, save it as PDF and upload that instead.`.trim();
    res.json({ text, draft, note });
  });
  app.post('/api/admin/cases', json, (req, res) => res.json({ id: D.addCase({ ...req.body, sample: 0 }) }));
  app.delete('/api/admin/cases/:id', (req, res) => { if (!D.deleteCase(Number(req.params.id) || 0)) throw bad('That judgment is already gone.', 404); res.json({ ok: true }); });

  app.use('/api', () => { throw bad('Not found', 404); });
  app.use((req, res) => res.status(404).type('text').send('Page not found'));
  app.use((e, req, res, nx) => { if (res.headersSent) return nx(e); const status = e.status || 500; if (status >= 500 && !e.expose) console.error('Error:', req.method, req.path, e?.stack ?? e); res.status(status).json({ error: e.type === 'entity.too.large' ? 'That is too large. Files can be up to 40 MB.' : status < 500 || e.expose ? (e.type ? 'That request couldn’t be read.' : e.message) : 'Something went wrong. Please try again.' }); });
  return app;
}

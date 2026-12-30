// The link to the user's own Google account: Drive backups, syncing between devices, and email reminders.
// It uses either Google sign-in (gdrive.js) or the small script in public/google/Code.gs, which can also send emails.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import * as D from './db.js';
import * as N from './notes.js';
import * as A from './anki.js';
import * as P from './notify.js';
import { files as docFiles } from './docs.js';
import { merge } from './merge.js';
import * as G from './gdrive.js';
import { BUDDIES, buddyOf } from '../public/js/buddies.js';
import { clock, dayToISO } from './time.js';

const { bad } = N; const SCHEMA = 5; // 2: study files, 3: colours and milestone freezes, 4: exam dates and quizzes, 5: streak repairs and own gaps
export const net = { fetch: (...a) => fetch(...a) };
const load = () => D.getRaw('link'); const save = (o) => { const l = { ...load(), ...o }; D.setRaw('link', l); return l; };
export const linked = () => !!load();
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

async function call(action, body = {}, l = load()) {
  if (!l) throw bad('Connect Google first'); if (l.drive) return G.call(action, body, l); let r, text;
  try { r = await net.fetch(l.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ ...body, action, secret: l.secret }), signal: AbortSignal.timeout(180000) }); text = await r.text(); }
  catch (e) { throw bad(e.name === 'TimeoutError' ? 'Google took too long to answer. Try again in a few minutes.' : 'Can’t reach Google. Check your internet connection.', 502); }
  let d; try { d = JSON.parse(text); } catch { throw bad(r.status === 404 ? 'Google can’t find that script. Check the address, or deploy the script again.' : 'Google sent back a page instead of an answer. In the script’s deployment settings, check that “Who has access” is set to “Anyone”.', 502); }
  if (d.error === 'denied') throw bad('This script is already connected to another copy of Stoke. Use the connection code from that device, or run “resetAccess” in the script.', 409);
  if (d.error) throw bad(`Google said: ${d.error}`, 502); return d;
}
const goodUrl = (s) => { let u; try { u = new URL(String(s).trim()); } catch { return null; } return u.protocol === 'https:' && u.host === 'script.google.com' && !u.username && /^\/(a\/macros\/[^/]+|macros(\/u\/\d+)?)\/s\/[\w-]+\/exec$/.test(u.pathname) ? u.origin + u.pathname : null; };
/** Accepts the script's address (first device) or a connection code from another device. */
export async function connect(input) {
  const s = String(input || '').trim(); let l; if (s.startsWith('stoke2.')) { let c; try { c = JSON.parse(Buffer.from(s.slice(7), 'base64url')); } catch { /* handled below */ } if (!Array.isArray(c) || c.length !== 3 || !c.every((x) => typeof x === 'string' && x)) throw bad('That connection code isn’t complete. Copy it again from the other device.'); return join({ drive: { id: c[0], secret: c[1], refresh: c[2] } }); }
  if (s.startsWith('stoke1.')) { try { const [url, secret] = JSON.parse(Buffer.from(s.slice(7), 'base64url')); l = { url: goodUrl(url), secret }; } catch { /* handled below */ } if (!l?.url || !l.secret) throw bad('That connection code isn’t complete. Copy it again from the other device.'); }
  else { const url = goodUrl(s); if (!url) throw bad('That doesn’t look right. The address starts with https://script.google.com/ and ends with /exec.'); const old = D.getRaw('oldlink'); l = { url, secret: old?.url === url ? old.secret : crypto.randomBytes(32).toString('base64url') }; }
  return join(l);
}
async function join(l) {
  await idle(); const h = await call('hello', {}, l); D.setRaw('link', { ...l, email: h.email, rev: null, tag: null, epoch: null }); D.setDirty(true); await sync(); return view();
}
export const signIn = () => { if (load()) throw bad('Disconnect Google first'); return G.signIn(join); };
export const code = () => { const l = load(); if (!l) throw bad('Connect Google first'); if (l.drive) return `stoke2.${Buffer.from(JSON.stringify([l.drive.id, l.drive.secret, l.drive.refresh])).toString('base64url')}`; return `stoke1.${Buffer.from(JSON.stringify([l.url, l.secret])).toString('base64url')}`; };
/** Clears the queued emails, which would otherwise go on without knowing about new study. Remembers the script's key, so the same device can reconnect with just the address. */
export async function disconnect() { await idle(); const l = load(); if (l) await call('reminders', { reminders: { items: [] } }).catch(() => {}); if (l?.url) D.setRaw('oldlink', { url: l.url, secret: l.secret }); D.run("DELETE FROM settings WHERE key='link'"); }
export const idle = async () => { while (running) await running.catch(() => {}); };
export function view() { const l = load(); return l ? { linked: true, emails: !l.drive, email: l.email, syncedAt: l.syncedAt || null, backupDay: l.backupDay ? dayToISO(l.backupDay) : null, error: l.error || null, waiting: D.isDirty() } : { linked: false, signIn: !!G.client() }; }

/* ---- Snapshots ---- */
const tmp = (n) => path.join(D.dir(), n);
function snapshot() {
  const f = tmp('push.tmp.db'); D.vacuumInto(f);
  try { const d = new DatabaseSync(f); d.exec("PRAGMA journal_mode=DELETE; DELETE FROM sessions; DELETE FROM push_subs; DELETE FROM notif_log; DELETE FROM settings WHERE key<>'app'; VACUUM;"); d.close(); return gzipSync(fs.readFileSync(f)); } finally { fs.rmSync(f, { force: true }); }
}
function apply(data, hash, opt) {
  const gz = Buffer.from(data, 'base64'); if (sha(gz) !== hash) throw bad('The copy in Google Drive looks damaged, so nothing here was changed', 502); const f = tmp('pull.tmp.db'); fs.writeFileSync(f, gunzipSync(gz));
  try { return merge(f, opt); } finally { for (const x of ['', '-wal', '-shm', '-journal']) fs.rmSync(f + x, { force: true }); }
}
const reminders = () => { const o = D.getRaw('origin'); return { link: o || null, items: P.upcoming() }; };

/* ---- Syncing ---- */
export const hooks = { backup: () => {}, zip: () => null };
let running = null; let asked = 0;
/** One sync at a time; callers during a sync share its result. Resolves to { changed }. */
export function sync() { return (running ??= doSync().then((r) => { save({ error: null, syncedAt: clock.now() }); return r; }, (e) => { if (load()) save({ error: e.message }); throw e; }).finally(() => { running = null; asked = clock.now(); })); }
async function doSync() {
  let changed = false; let l = load(); if (!l) throw bad('Connect Google first'); let s = await call('status');
  for (let i = 0; ; i++) {
    if (s.schema > SCHEMA) throw bad('Another device has a newer version of Stoke. Update this one to keep syncing.'); l = load(); if (!l) return { changed };
    if (s.tag && s.rev === l.rev && s.tag !== l.tag) D.setDirty(true); // another device’s copy took our place, so send ours again
    if (s.rev > 0 && (s.rev !== l.rev || (s.tag && s.tag !== l.tag)) && !l.force) {
      const p = await call('pull'); const join = !l.epoch; const replace = !join && p.epoch !== l.epoch; if (replace || (join && D.get('SELECT 1 x FROM notes'))) hooks.backup();
      if (p.data) changed = apply(p.data, p.hash, { join, replace }) || changed; if (replace) D.setDirty(false); l = save({ rev: p.rev, tag: p.tag, epoch: p.epoch }); s = p;
    }
    if (!D.isDirty() && s.rev > 0 && !l.force) break;
    const gz = snapshot(); D.pushStarted(); const epoch = l.epoch || crypto.randomUUID(); let r;
    try { r = await call('push', { base: s.rev, tag: s.tag, data: gz.toString('base64'), hash: sha(gz), epoch, schema: SCHEMA, reminders: reminders() }); } catch (e) { D.pushEnded(false); throw e; }
    if (!r.conflict) { save({ rev: r.rev, tag: r.tag, epoch, force: false }); D.pushEnded(true); break; }
    D.pushEnded(false); s = r; if (i >= 4) throw bad('Your devices are all syncing at once. Try again in a minute.', 503);
  }
  await media(); await backup(); return { changed };
}
/** Only files that notes use. Names are unique per content once linked, so a name means the same file everywhere. */
async function media() {
  const used = new Set(docFiles()); for (const n of D.all('SELECT flds FROM notes')) A.mediaRefs(n.flds).forEach((x) => used.add(x)); for (const n of N.notetypes()) A.mediaRefs(n.css + n.templates.map((t) => t.qfmt + t.afmt).join(' ')).forEach((x) => used.add(x));
  const key = sha([...used].sort().join('\n')); if (!used.size || load()?.media === key) return; const have = new Set(fs.readdirSync(D.mediaDir())); const there = new Set((await call('mediaList')).names); let batch = [], size = 0; let left = 0;
  const flush = async () => { if (batch.length) await call('mediaPut', { files: batch }); batch = []; size = 0; };
  for (const name of used) if (have.has(name) && !there.has(name)) { const b = fs.readFileSync(path.join(D.mediaDir(), name)); if (b.length > 30e6) continue; if (size + b.length > 12e6) await flush(); batch.push({ name, data: b.toString('base64') }); size += b.length; } await flush();
  let want = [...used].filter((n) => !have.has(n) && there.has(n)); while (want.length) { const { files } = await call('mediaGet', { names: want.slice(0, 100) }); if (!files.length) { left++; break; } for (const f of files) { const n = A.safeName(f.name); if (n === f.name) fs.writeFileSync(path.join(D.mediaDir(), n), Buffer.from(f.data, 'base64')); } const got = new Set(files.map((f) => f.name)); want = want.filter((n) => !got.has(n)); }
  // Files missing on both sides may still arrive from another device, so look again next time.
  if (!left && [...used].every((n) => there.has(n) || have.has(n))) save({ media: key });
}
async function backup() {
  const t = D.today(); if (load()?.backupDay === t || !D.get('SELECT 1 x FROM notes')) return; await call('backup', { name: `Stoke backup ${dayToISO(t)}.zip`, data: hooks.zip().toString('base64') }); save({ backupDay: t });
}
export const backups = async () => (await call('backups')).backups;
export const fetchBackup = async (id) => Buffer.from((await call('backupGet', { id })).data, 'base64');
/** After restoring a backup, that copy becomes the one every device takes. */
export function restored() { if (load()) { save({ epoch: crypto.randomUUID(), force: true, media: null }); D.setDirty(true); } }
export const testEmail = async () => { const s = D.settings(); const { compose } = await import('./messages.js'); const m = compose('reminder', { me: BUDDIES[buddyOf(s)].name, style: s.tone, day: D.today(), n: 6, goal: s.goal, waiting: 12 }); return call('testEmail', { title: `Test: ${m.title}`, body: m.body, link: D.getRaw('origin') || null }); };

/** Sync a little after changes settle, look for other devices' changes every 10 minutes, and ease off after errors. */
export function due(now = clock.now()) { const l = load(); if (!l || running) return false; const since = now - asked; if (l.error) return since > 10 * 60000; return since > (D.isDirty() ? 90000 : 10 * 60000); }
export const soon = async (gap = 30000) => (linked() && clock.now() - asked > gap ? sync().catch(() => ({ changed: false })) : { changed: false });
export function start() {
  P.before.remind = () => soon(60000); if (linked()) sync().catch((e) => console.error('Sync failed:', e.message));
  setInterval(() => { if (due()) sync().catch((e) => console.error('Sync failed:', e.message)); }, 20000).unref();
}

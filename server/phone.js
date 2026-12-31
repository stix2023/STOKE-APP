// The link between this server and the Android app that runs it (see android/). The app starts the server as a child
// process and passes STOKE_APP, a secret made fresh each time. Messages go out as "@stoke {json}" lines on stdout and
// come in as JSON lines on stdin. Reminders are written to alarms.json, so Android can show them while this is not running.
import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import path from 'node:path';
import * as D from './db.js';
import * as P from './notify.js';
import * as T from './timer.js';
import * as L from './link.js';
import { clock, dayStart, localHM, parseHM, studyDay } from './time.js';
import { timeline } from './widget.js';
import * as A from './anki.js';
import * as U from './usage.js';
import { deckUpcoming, deckNow, isQuiet } from './deckreminders.js';
import { takeClip } from './clip.js';
import { deckTree, totals, streakInfo } from './queue.js';
import { keepCopy, copyState, useCopies } from './phonecopy.js';

export const token = process.env.STOKE_APP || ''; delete process.env.STOKE_APP;
export const phone = { on: !!token, allowed: false, out: (line) => process.stdout.write(line) };
export const say = (o) => phone.out(`@stoke ${JSON.stringify(o)}\n`);
export function signedIn(value) { const a = Buffer.from(String(value || '')); const b = Buffer.from(token); return !!token && a.length === b.length && crypto.timingSafeEqual(a, b); }

export const wanted = () => D.getRaw('phonenotify') !== false;
export const notifying = () => phone.on && phone.allowed && wanted();
export const state = () => ({ on: notifying(), allowed: phone.allowed, backup: copyState(), restored, perms: phone.perms || {}, widgets: phone.widgets || 0, answered: phone.answered || 0 });
let restored = false; export const cameBack = () => { restored = true; };
export function choose(on) { D.setRaw('phonenotify', !!on); if (on && !phone.allowed) say({ ask: 'notifications' }); alarms(); return state(); }

/** The buttons on a reminder that puts it off: an hour, or this evening. Never into quiet hours. */
export function snoozes(at) {
  const s = D.settings(); const z = D.tz(); const m = localHM(at, z); const out = []; if (!isQuiet((m + 60) % 1440, s)) out.push({ text: 'In 1 hour', mins: 60 });
  let eve = 1200; const q = parseHM(s.quietFrom); if (s.quietFrom !== s.quietTo && isQuiet(eve, s)) eve = q - 15; if (eve > 720 && eve - m >= 90 && !isQuiet(eve, s)) out.push({ text: 'Tonight', at: dayStart(studyDay(at, z, 0), z, 0) + eve * 60000 }); return out;
}
/** A snoozed reminder's time has come: say what's true now, or nothing. */
export async function again(key) {
  const kind = key.split(':')[1] || ''; const now = localHM(clock.now(), D.tz()); if (U.inApp() || !wanted() || isQuiet(now)) return { show: null }; await P.before.remind(); alarms(); let n;
  if (kind.startsWith('deck-')) n = deckNow(Number(kind.slice(5))); else { const s = D.settings(); const hm = `${String(Math.floor(now / 60)).padStart(2, '0')}:${String(now % 60).padStart(2, '0')}`; const c = totals(deckTree()); const r = P.dueReminder({ minute: now, rollover: s.rollover, settings: { ...s, reminderOn: kind !== 'warn', warnOn: kind === 'warn', reminderTime: hm, warnTime: hm }, streak: streakInfo(), sent: new Set(), waiting: c.new + c.learn + c.review }); n = r && { title: r.title, body: r.body, tag: 'streak', url: '/' }; }
  return { show: n ? { key, ...n, later: snoozes(clock.now()) } : null };
}
/** What Android should show later if nothing else happens. */
export function planned() {
  if (!wanted()) return []; const s = D.settings(); const out = P.upcoming(32, { reminderOn: s.reminderOn, warnOn: s.warnOn }).map((x) => ({ ...x, tag: 'streak', url: '/' })).concat(deckUpcoming()).map((x) => ({ ...x, later: snoozes(x.at) }));
  const t = T.view(); if (t.running && s.focusNotify) { const at = clock.now() + t.left; out.push({ key: `focus:${Math.round(at / 5000)}`, at, tag: 'focus', url: '/#/focus', ...(t.phase === 'focus' ? { title: 'Focus session done', body: 'Time for a break.' } : { title: 'Break’s over', body: 'Ready for the next session?' }) }); }
  return out.sort((a, b) => a.at - b.at);
}
let last = ''; let shown = '';
/** What the home screen widget shows, now and over the next days, so it stays right while this isn't running. */
function widget() { const w = timeline(); const s = JSON.stringify({ ...w, states: w.states.map((x, i) => (i ? x : { ...x, at: 0 })) }); if (s === shown) return; const f = path.join(D.dir(), 'widget.json'); fs.writeFileSync(`${f}.new`, JSON.stringify(w)); fs.renameSync(`${f}.new`, f); shown = s; say({ widget: true }); }
export function alarms() {
  if (!phone.on || !D.dir()) return; widget(); const f = path.join(D.dir(), 'alarms.json'); const s = JSON.stringify(planned()); if (s === last && fs.existsSync(f)) return;
  fs.writeFileSync(`${f}.new`, s); fs.renameSync(`${f}.new`, f); last = s; say({ alarms: true });
}
/** Asked by the app when an alarm goes off: is this one still worth showing? Checks other devices first. */
export async function due(key) {
  if (!/^\d+:/.test(key)) return { show: planned().find((x) => x.key === key) || null };
  if (U.inApp()) return { show: null }; const kind = key.split(':')[1]; await P.before.remind(); alarms();
  return { show: planned().find((x) => x.key.endsWith(`:${kind}`) && x.at <= clock.now() + 120000 && x.at > clock.now() - 2 * 3600000) || null };
}
/** Reads a card aloud. Resolves when the phone has finished, or was told to stop. */
let said = 0; const talks = new Map(); const spoken = (id, ok) => { const t = talks.get(id); if (!t) return; talks.delete(id); clearTimeout(t.tm); t.res({ ok }); };
async function speak({ text, lang, stop }) { if (stop) { say({ hush: true }); return { ok: true }; } const t = String(text || '').trim().slice(0, 3900); if (!t) return { ok: true }; const id = String(++said); return new Promise((res) => { const tm = setTimeout(() => spoken(id, false), 10000 + t.length * 150); tm.unref(); talks.set(id, { res, tm }); say({ speak: { id, text: t, lang: /^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*$/.test(lang || '') ? lang : '' } }); }); }
let queued = null;
const soon = () => { clearTimeout(queued); queued = setTimeout(() => { try { alarms(); } catch (e) { console.error('Alarms failed:', e.message); } }, 400); queued.unref(); };
export function routes(app) {
  if (!phone.on) return;
  app.use('/api', (req, res, nx) => { if (req.method !== 'GET') res.on('finish', soon); nx(); });
  app.get('/api/phone', (req, res) => res.json(state()));
  app.post('/api/phone/notify', (req, res) => res.json(choose(req.body.on)));
  app.post('/api/phone/backup', (req, res) => { useCopies(!!req.body.on); res.json(state()); });
  app.post('/api/phone/backup/settings', (req, res) => { say({ open: 'backup' }); res.json({ ok: true }); });
  app.post('/api/phone/seen', (req, res) => { restored = false; res.json({ ok: true }); });
  app.post('/api/phone/ask', (req, res) => { const w = String(req.body.what); if (!['notifications', 'alarm', 'battery', 'mic'].includes(w)) return res.status(400).json({ error: 'Unknown permission' }); if (w === 'notifications') D.setRaw('phonenotify', true); say({ ask: w }); res.json(state()); });
  app.post('/api/phone/widget', (req, res) => { say({ open: 'widget' }); res.json({ ok: true }); });
  app.post('/api/phone/share-app', (req, res) => { say({ shareText: String(req.body.text || '').slice(0, 600) }); res.json({ ok: true }); });
  // Sending a deck, and opening one that a friend sent (the app copies it to incoming.apkg first).
  app.post('/api/phone/share-deck', (req, res) => { const d = D.get('SELECT id,name FROM decks WHERE id=?', Number(req.body.id)); if (!d) return res.status(404).json({ error: 'That deck no longer exists' }); fs.writeFileSync(path.join(D.dir(), 'share.apkg'), A.exportApkg({ did: d.id, scheduling: false, share: true })); say({ shareFile: A.fileName(d.name) }); res.json({ ok: true }); });
  const incoming = () => path.join(D.dir(), 'incoming.apkg'); const got = () => { if (!fs.existsSync(incoming())) throw Object.assign(new Error('That deck is no longer here. Open the file again.'), { status: 404 }); return fs.readFileSync(incoming()); };
  app.get('/api/phone/incoming', (req, res) => res.json(A.peek(got())));
  app.post('/api/phone/incoming', (req, res) => { const r = A.importApkg(got(), { scheduling: false, update: false, name: String(req.body?.name || '') }); fs.rmSync(incoming(), { force: true }); res.json(r); });
  app.delete('/api/phone/incoming', (req, res) => { fs.rmSync(incoming(), { force: true }); res.json({ ok: true }); });
  app.post('/api/phone/speak', async (req, res) => res.json(await speak(req.body)));
  app.post('/api/phone/look', (req, res) => { say({ dark: !!req.body.dark }); res.json({ ok: true }); });
  // The streak card: the page sends the picture, then Android's own share menu or file saver takes it from here.
  const card = () => path.join(D.dir(), 'share.png');
  app.post('/api/phone/share', express.raw({ type: () => true, limit: '10mb' }), (req, res) => { if (!Buffer.isBuffer(req.body) || req.body.readUInt32BE(0) !== 0x89504e47) return res.status(400).json({ error: 'That isn’t a picture' }); fs.writeFileSync(card(), req.body); res.json({ ok: true }); });
  app.post('/api/phone/share/send', (req, res) => { say({ share: String(req.body.text || '').slice(0, 300) }); res.json({ ok: true }); });
  app.get('/api/phone/share/:name', (req, res) => { if (!fs.existsSync(card())) return res.status(404).json({ error: 'Make the card again' }); res.attachment(/^[\w-]+\.png$/.test(req.params.name) ? req.params.name : 'streak.png'); res.send(fs.readFileSync(card())); });
  app.get('/api/phone/due', async (req, res) => res.json(await (req.query.snoozed ? again : due)(String(req.query.key || ''))));
  app.post('/api/phone/clip', (req, res) => res.json(takeClip()));
}
export function heard(line) {
  let m; try { m = JSON.parse(line); } catch { return; } if (typeof m.allowed === 'boolean') { phone.allowed = m.allowed; soon(); }
  if (m.spoken) spoken(String(m.spoken), m.ok !== false);
  if (m.perms && typeof m.perms === 'object') phone.perms = { alarm: !!m.perms.alarm, battery: !!m.perms.battery, mic: !!m.perms.mic }; if (Number.isInteger(m.widgets)) phone.widgets = m.widgets; if (m.answered) phone.answered = (phone.answered || 0) + 1;
  if (m.hidden) { U.seen(false); try { keepCopy(); } catch (e) { console.error('Phone backup copy failed:', e.message); } alarms(); if (L.linked() && D.isDirty()) L.sync().catch(() => {}).finally(soon); }
}
/** `stop` runs when the app goes away: Android may end it without warning, which closes our stdin. */
export function start(stop) {
  if (!phone.on) return; let buf = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (d) => { buf += d; const l = buf.split('\n'); buf = l.pop(); l.forEach(heard); }); process.stdin.on('end', stop); process.stdin.on('error', stop);
  alarms(); setInterval(soon, 60000).unref(); setTimeout(() => { try { keepCopy(); } catch (e) { console.error('Phone backup copy failed:', e.message); } }, 20000).unref(); say({ ready: true });
}

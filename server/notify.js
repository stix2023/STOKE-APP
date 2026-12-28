// Streak reminders over Web Push.
import * as webpush from 'web-push';
import { all, get, run, getRaw, setRaw, settings, tz, today } from './db.js';
import { clock, localHM, parseHM } from './time.js';
import { streakInfo, deckTree, totals } from './queue.js';

export const sender = { send: (sub, body, opts) => webpush.sendNotification(sub, body, opts) };
export function vapid() { let v = getRaw('vapid'); if (!v) { v = webpush.generateVAPIDKeys(); setRaw('vapid', v); } return v; }
const inQuiet = (m, from, to) => (from === to ? false : from < to ? m >= from && m < to : m >= from || m < to);
const days = (n) => `${n}-day streak`;
const cards = (n) => `${n} card${n === 1 ? '' : 's'}`;

/** Which reminder is due right now, if any. Pure, so it can be tested exhaustively. */
export function dueReminder({ minute, rollover, settings: s, streak, sent, waiting = 0 }) {
  if (streak.doneToday || inQuiet(minute, parseHM(s.quietFrom), parseHM(s.quietTo))) return null;
  const since = (m) => (m - rollover * 60 + 1440) % 1440; // minutes since the study day began
  const now = since(minute); const warn = since(parseHM(s.warnTime)); const rem = since(parseHM(s.reminderTime)); const n = streak.current;
  const left = streak.goal - streak.todayCount; const need = streak.goal > 1 && streak.todayCount > 0 ? `Just ${cards(Math.max(1, left))} to go.` : null;
  if (s.warnOn && n > 0 && now >= warn && !sent.has('warn')) {
    return { kind: 'warn', title: `Your ${days(n)} ends tonight`, body: need || (streak.freezes ? `A freeze will cover you if you miss today, but one quick review keeps it for later.` : `Review ${cards(streak.goal)} before the day is over to keep it.`) };
  }
  // A reminder that is more than 3 hours late (server was off) is no longer useful.
  if (s.reminderOn && now >= rem && now < rem + 180 && !sent.has('reminder') && !sent.has('warn')) {
    const saved = streak.frozen.includes(streak.today - 1) ? 'A freeze saved your streak yesterday. ' : '';
    return n > 0 ? { kind: 'reminder', title: `Keep your ${days(n)} going`, body: saved + (need || (waiting ? `${cards(waiting)} ready to review.` : 'Do a quick practice round to make today count.')) }
      : { kind: 'reminder', title: 'Time for your flashcards', body: need || (streak.lastBroken ? 'A new streak starts with one session.' : 'Review today to start a streak.') };
  }
  return null;
}
export async function push(payload, { ttl = 3 * 3600 } = {}) {
  const v = vapid(); const subs = all('SELECT * FROM push_subs'); let ok = 0; let error = null;
  await Promise.all(subs.map(async (s) => {
    try {
      await sender.send(JSON.parse(s.json), JSON.stringify(payload), { TTL: ttl, urgency: 'high', timeout: 15000, proxy: process.env.HTTPS_PROXY || undefined, vapidDetails: { subject: process.env.VAPID_SUBJECT || getRaw('origin') || 'https://example.com', publicKey: v.publicKey, privateKey: v.privateKey } }); ok++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) run('DELETE FROM push_subs WHERE endpoint=?', s.endpoint); // unsubscribed
      else { error = e.statusCode ? `push service answered ${e.statusCode}` : e.message; console.error('Push failed:', error); }
    }
  }));
  return { sent: ok, devices: subs.length, error };
}
const mark = (day, kind) => run('INSERT OR IGNORE INTO notif_log VALUES(?,?)', day, kind);
let busy = false;
export async function tick() {
  if (busy || !settings().tz || !get('SELECT 1 x FROM push_subs')) return null; busy = true;
  try {
    const t = today(); const s = settings(); const sent = new Set(all('SELECT kind FROM notif_log WHERE day=?', t).map((r) => r.kind)); const c = totals(deckTree());
    const n = dueReminder({ minute: localHM(clock.now(), tz()), rollover: s.rollover, settings: s, streak: streakInfo(), sent, waiting: c.new + c.learn + c.review });
    if (!n) return null; const r = await push({ title: n.title, body: n.body, tag: 'streak', url: '/' }); if (r.sent) mark(t, n.kind); return { ...n, ...r };
  } finally { busy = false; }
}
/** Sent once a day, the moment the day's goal is met. */
export async function celebrate(s) {
  const t = today(); const st = settings(); if (!st.celebrateOn || get("SELECT 1 x FROM notif_log WHERE day=? AND kind='done'", t) || inQuiet(localHM(clock.now(), tz()), parseHM(st.quietFrom), parseHM(st.quietTo))) return;
  mark(t, 'done'); const earned = s.current % 7 === 0 ? ' You earned a streak freeze.' : '';
  await push(s.milestone ? { title: `${s.current} days in a row!`, body: `That’s a milestone.${earned}`, tag: 'streak', url: '/#/streak' } : { title: s.current === 1 ? 'Streak started' : `${days(s.current)}`, body: `Today counts.${earned} See you tomorrow.`, tag: 'streak', url: '/#/streak' }, { ttl: 600 });
}
export function startScheduler() { const h = setInterval(() => tick().catch((e) => console.error('Reminder check failed:', e.message)), 30000); h.unref(); return h; }

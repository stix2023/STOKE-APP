// Streak reminders over Web Push.
import * as webpush from 'web-push';
import { all, get, run, getRaw, setRaw, settings, tz, today } from './db.js';
import { clock, localHM, parseHM, dayStart } from './time.js';
import { compose, LAPSE_DAYS } from './messages.js';
import { remindAt, justHere, inApp } from './usage.js';
import { BUDDIES, buddyOf } from '../public/js/buddies.js';
import { computeStreak, isMilestone, repairOf } from './streak.js';

/** Lets the Google link refresh first, so a day finished on another device isn't nagged about. */
export const before = { remind: async () => {} };
/** Set when the Android app runs this server: it shows notifications itself. */
export const local = { show: null };
import { streakInfo, deckTree, totals } from './queue.js';
import { deckUpcoming } from './deckreminders.js';

export const sender = { send: (sub, body, opts) => webpush.sendNotification(sub, body, opts) };
export function vapid() { let v = getRaw('vapid'); if (!v) { v = webpush.generateVAPIDKeys(); setRaw('vapid', v); } return v; }
const inQuiet = (m, from, to) => (from === to ? false : from < to ? m >= from && m < to : m >= from || m < to);

/** Which reminder is due right now, if any. Pure, so it can be tested exhaustively. */
export function dueReminder({ minute, rollover, settings: s, streak, sent, waiting = 0 }) {
  if (streak.doneToday || inQuiet(minute, parseHM(s.quietFrom), parseHM(s.quietTo))) return null;
  const since = (m) => (m - rollover * 60 + 1440) % 1440; // minutes since the study day began
  const now = since(minute); const warn = since(parseHM(s.warnTime)); const rem = since(parseHM(s.reminderTime)); const n = streak.current;
  const left = Math.max(1, streak.goal - streak.todayCount); const started = streak.goal > 1 && streak.todayCount > 0; const away = streak.lastDone == null ? 0 : streak.today - streak.lastDone;
  const say = (kind, which) => ({ kind, ...compose(which, { me: BUDDIES[buddyOf(s)].name, style: s.tone, day: streak.today, waiting, left, goal: streak.goal, n, lost: (which === 'repair' && streak.repair.n) || streak.lastBroken || 0, need: streak.repair?.need || 0, away }) });
  if (s.warnOn && n > 0 && now >= warn && !sent.has('warn')) return say('warn', started ? 'partial' : streak.freezes ? 'warnfreeze' : 'warn');
  // A reminder that is more than 3 hours late (server was off) is no longer useful.
  if (s.reminderOn && now >= rem && now < rem + 180 && !sent.has('reminder') && !sent.has('warn')) {
    if (streak.repair && streak.todayCount < streak.repair.need) return say('reminder', 'repair');
    if (started) return say('reminder', 'partial');
    if (n > 0) return say('reminder', streak.frozen.includes(streak.today - 1) ? 'frozen' : isMilestone(n + 1) ? 'eve' : n >= 14 ? 'long' : 'reminder');
    if (!away) return say('reminder', 'start');
    if (!LAPSE_DAYS.includes(away)) return null; return say('reminder', away >= LAPSE_DAYS.at(-1) ? 'bye' : away >= 6 || !streak.lastBroken ? 'away' : 'lapse');
  }
  return null;
}
/** The reminders of the next month, assuming no more studying. Email uses this, so it works while this server is off. */
export function upcoming(days = 32, on = null) {
  const s = { ...settings(), reminderTime: remindAt() }; if (!s.tz) return []; const info = streakInfo(); const c = totals(deckTree()); const out = []; const now = clock.now(); const st = { ...s, reminderOn: s.emailReminder, warnOn: s.emailWarn, ...on };
  for (let d = info.today; d < info.today + days; d++) {
    const k = d === info.today ? info : { ...info, ...computeStreak(info.days, d, info.repaired), repair: repairOf(info.days, d, info.repaired, info.goal), today: d, todayCount: 0 };
    for (const [on, time] of [[st.reminderOn, s.reminderTime], [st.warnOn, s.warnTime]]) {
      if (!on) continue; const minute = parseHM(time); const at = dayStart(d, tz(), s.rollover) + ((minute - s.rollover * 60 + 1440) % 1440) * 60000; if (at < now - 3600000) continue;
      const r = dueReminder({ minute, rollover: s.rollover, settings: st, streak: k, sent: new Set(), waiting: d === info.today ? c.new + c.learn + c.review : 0 });
      if (r && !out.some((x) => x.key === `${d}:${r.kind}`)) out.push({ key: `${d}:${r.kind}`, at, title: r.title, body: r.body });
    }
  }
  return out;
}
export async function push(payload, { ttl = 3 * 3600 } = {}) {
  if (local.show) return local.show(payload);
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
  if (justHere()) return null; // never while they're here, or the moment they leave
  if (busy || !settings().tz || !get('SELECT 1 x FROM push_subs')) return null; busy = true;
  try {
    const old = (x) => { const [d, k] = x.key.split(':'); return !!get('SELECT 1 x FROM notif_log WHERE day=? AND kind=?', +d, k); }; const ripe = () => deckUpcoming(1).filter((x) => x.at <= clock.now() && !old(x)); if (ripe().length) { await before.remind(); for (const x of ripe()) { const r = await push({ title: x.title, body: x.body, tag: x.tag, url: x.url }); if (r.sent) { const [d, k] = x.key.split(':'); mark(+d, k); } } }
    const check = () => { const s = { ...settings(), reminderTime: remindAt() }; const sent = new Set(all('SELECT kind FROM notif_log WHERE day=?', today()).map((r) => r.kind)); const c = totals(deckTree()); return dueReminder({ minute: localHM(clock.now(), tz()), rollover: s.rollover, settings: s, streak: streakInfo(), sent, waiting: c.new + c.learn + c.review }); };
    let n = check(); if (n) { await before.remind(); n = check(); } const t = today();
    if (!n) return null; const r = await push({ title: n.title, body: n.body, tag: 'streak', url: '/' }); if (r.sent) mark(t, n.kind); return { ...n, ...r };
  } finally { busy = false; }
}
/** Sent once a day, the moment the day's goal is met. */
export async function celebrate(s) {
  const t = today(); const st = settings(); if (!st.celebrateOn || get("SELECT 1 x FROM notif_log WHERE day=? AND kind='done'", t) || inQuiet(localHM(clock.now(), tz()), parseHM(st.quietFrom), parseHM(st.quietTo))) return;
  mark(t, 'done'); if (local.show && inApp()) return; // the page itself is celebrating
  const earned = s.earned > 1 ? ` You earned ${s.earned} streak freezes.` : s.earned ? ' You earned a streak freeze.' : '';
  const m = compose(s.milestone ? 'milestone' : s.current === 1 ? 'first' : 'done', { me: BUDDIES[buddyOf(st)].name, style: st.tone, day: t, n: s.current }); await push({ title: m.title, body: m.body + earned, tag: 'streak', url: '/#/streak' }, { ttl: 600 });
}
export function startScheduler() { const h = setInterval(() => tick().catch((e) => console.error('Reminder check failed:', e.message)), 30000); h.unref(); return h; }

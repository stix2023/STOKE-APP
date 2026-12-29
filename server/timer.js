// Pomodoro timer. The state lives on the server, so it survives reloads, works across devices,
// and can send a notification when the app is closed.
import { all, get, run, getRaw, setRaw, settings, tx, tz, today, dayOf, undoable } from './db.js';
import { clock, localHM } from './time.js';
import { bad } from './notes.js';
import { push } from './notify.js';

const MIN = 60000; const LABEL = { focus: 'Focus', short: 'Short break', long: 'Long break' };
const lengthOf = (phase) => { const s = settings(); return { focus: s.focusMin, short: s.breakMin, long: s.longMin }[phase] * MIN; };
const idle = (phase = 'focus', round = 0, did = null) => ({ phase, planned: lengthOf(phase), since: null, segs: [], round, did });
const load = () => { const t = getRaw('timer') || idle(); return t.since || t.segs.length ? t : { ...t, planned: lengthOf(t.phase) }; };
const doneMs = (t, now = clock.now()) => t.segs.reduce((a, [s, e]) => a + e - s, 0) + (t.since ? Math.max(0, now - t.since) : 0);
const closeSeg = (t, at) => (t.since ? [...t.segs, [t.since, Math.max(t.since, at)]] : t.segs);

function record(t, segs, completed) {
  const ms = segs.reduce((a, [s, e]) => a + e - s, 0); if (t.phase !== 'focus' || ms < MIN) return 0;
  let id = segs[0][0]; while (get('SELECT 1 x FROM focus WHERE id=?', id)) id++;
  run('INSERT INTO focus(id,did,ms,planned,segs,completed,day) VALUES(?,?,?,?,?,?,?)', id, t.did, ms, t.planned, JSON.stringify(segs), completed ? 1 : 0, dayOf(segs[0][0])); return ms;
}
const nextPhase = (t) => { if (t.phase !== 'focus') return idle('focus', t.phase === 'long' ? 0 : t.round, t.did); const round = t.round + 1; return idle(round >= settings().longEvery ? 'long' : 'short', round, t.did); };

/** Finish any phase whose time is up. Returns the phases that ended. */
export function settle() {
  return tx(() => {
    const ended = []; let t = load(); const now = clock.now();
    while (t.since && doneMs(t, now) >= t.planned) {
      const end = t.since + t.planned - doneMs({ ...t, since: null }); record(t, closeSeg(t, end), true); const n = nextPhase(t);
      // Start the next phase by itself if asked to, but never run on unattended: a long break ends the cycle,
      // and if the server was off when this ended, wait for the person.
      const auto = t.phase === 'focus' ? settings().autoBreak : settings().autoFocus && t.phase === 'short'; if (auto && now - end < 2 * MIN) n.since = end;
      ended.push({ phase: t.phase, next: n.phase, auto: !!n.since }); t = n; setRaw('timer', t);
    }
    return ended;
  });
}
let handle = null;
export function arm() { clearTimeout(handle); const t = load(); if (!t.since) return; handle = setTimeout(() => sync(), Math.max(0, Math.min(t.planned - doneMs(t), 2 ** 31 - 1)) + 50); handle.unref(); }
/** `quiet`: when starting up, a session that ended long ago isn't news. */
export function sync({ quiet = false } = {}) {
  const ended = settle(); arm(); const e = ended.at(-1);
  if (e && !quiet && settings().focusNotify) {
    const n = settings(); const mins = { focus: n.focusMin, short: n.breakMin, long: n.longMin }[e.next];
    push(e.phase === 'focus' ? { title: 'Focus session done', body: e.auto ? `Your ${mins}-minute break has started.` : `Take a ${mins}-minute break when you’re ready.`, tag: 'focus', url: '/#/focus' } : { title: 'Break’s over', body: e.auto ? `Your next ${mins}-minute session has started.` : 'Ready for the next session?', tag: 'focus', url: '/#/focus' }, { ttl: 300 }).catch((x) => console.error('Push failed:', x.message));
  }
  return ended;
}
export function view() {
  const t = load(); const done = doneMs(t);
  return { phase: t.phase, label: LABEL[t.phase], planned: t.planned, left: Math.max(0, t.planned - done), running: !!t.since, started: !!(t.since || t.segs.length), round: t.round, every: settings().longEvery, did: t.did };
}
export function act(op, { did } = {}) {
  sync(); const now = clock.now(); let saved = 0;
  tx(() => {
    let t = load();
    if (did !== undefined) { if (did !== null && !get('SELECT 1 x FROM decks WHERE id=?', did)) throw bad('That deck no longer exists', 404); t = { ...t, did }; }
    if (op === 'start') { if (!t.since) t = { ...t, since: now }; }
    else if (op === 'pause') t = { ...t, segs: closeSeg(t, now), since: null };
    else if (op === 'stop') { if (t.phase === 'focus') { saved = record(t, closeSeg(t, now), false); t = idle('focus', t.round, t.did); } else t = idle('focus', t.phase === 'long' ? 0 : t.round, t.did); }
    else if (op === 'reset') t = idle('focus', 0, t.did);
    else if (op !== 'deck') throw bad('Unknown timer action');
    setRaw('timer', t);
  });
  arm(); return { ...view(), saved };
}
export function deleteSession(id) { undoable('Delete session', () => run('DELETE FROM focus WHERE id=?', id)); }

/** Study time = timer sessions, plus time on cards reviewed outside them. Nothing is counted twice. */
export function studyTime(days) {
  const t = today(); const from = days ? t - days + 1 : -1e9; const daily = new Map(); const hours = Array(24).fill(0); const subj = new Map(); const spans = [];
  const names = new Map(all('SELECT id,name FROM decks').map((d) => [d.id, d.name.split('::')[0]])); const zone = tz(); const at = (d) => { if (!daily.has(d)) daily.set(d, { focus: 0, cards: 0, sessions: 0 }); return daily.get(d); };
  const addSubj = (did, ms) => { const n = did == null ? 'No deck chosen' : names.get(did) ?? 'Deleted decks'; subj.set(n, (subj.get(n) || 0) + ms); };
  for (const f of all('SELECT * FROM focus')) {
    const segs = JSON.parse(f.segs); spans.push(...segs); const d = at(f.day); d.focus += f.ms; d.sessions += f.completed; if (f.day < from) continue; addSubj(f.did, f.ms);
    for (let [s, e] of segs) while (s < e) { const m = localHM(s, zone); const stop = Math.min(e, s + (60 - (m % 60)) * MIN - (s % MIN)); hours[Math.floor(m / 60)] += stop - s; s = stop; }
  }
  const live = load(); const liveMs = live.phase === 'focus' ? doneMs(live) : 0; if (liveMs) spans.push(...closeSeg(live, clock.now()));
  spans.sort((a, b) => a[0] - b[0]); let i = 0;
  // revlog ids are the moment of answering, so walk both lists in time order.
  for (const r of all('SELECT id,did,time_ms ms,day FROM revlog ORDER BY id')) {
    while (i < spans.length && spans[i][1] < r.id) i++; if (i < spans.length && spans[i][0] <= r.id) continue;
    at(r.day).cards += r.ms; if (r.day >= from) { addSubj(r.did, r.ms); hours[Math.floor(localHM(r.id, zone) / 60)] += r.ms; }
  }
  const sum = (a, b) => { let s = 0; for (const [d, v] of daily) if (d >= a && d <= b) s += v.focus + v.cards; return s; }; const inRange = [...daily].filter(([d, v]) => d >= from && v.focus + v.cards > 0); const best = [...daily].reduce((m, [d, v]) => (v.focus + v.cards > (m?.ms || 0) ? { day: d, ms: v.focus + v.cards } : m), null);
  return { today: t, from: days ? from : Math.min(t, ...daily.keys()), daily: Object.fromEntries(daily), hours, subjects: [...subj].map(([name, ms]) => ({ name, ms })).filter((x) => x.ms).sort((a, b) => b.ms - a.ms), todayMs: sum(t, t) + liveMs, sessionsToday: daily.get(t)?.sessions || 0, weekMs: sum(t - 6, t) + liveMs, prevWeekMs: sum(t - 13, t - 7), periodMs: inRange.reduce((a, [, v]) => a + v.focus + v.cards, 0), activeDays: inRange.length, sessions: inRange.reduce((a, [, v]) => a + v.sessions, 0), best,
    recent: all('SELECT f.id,f.ms,f.planned,f.completed,f.day,d.name deck FROM focus f LEFT JOIN decks d ON d.id=f.did ORDER BY f.id DESC LIMIT 8') };
}

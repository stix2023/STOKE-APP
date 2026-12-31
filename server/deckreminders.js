// Extra reminders for single decks, on chosen weekdays. They belong to the device they were set on and are never synced.
import { get, getRaw, setRaw, settings, tz, today, dayOf } from './db.js';
import { clock, dayStart, parseHM, studyDay } from './time.js';
import { bad, subtree, inList } from './notes.js';
import { deckTree } from './queue.js';
import { weekday } from './planner.js';

export const isQuiet = (m, s = settings()) => { const a = parseHM(s.quietFrom), b = parseHM(s.quietTo); return a === b ? false : a < b ? m >= a && m < b : m >= a || m < b; };
const load = () => getRaw('deckremind') || {}; const deck = (id) => get('SELECT id,name FROM decks WHERE id=? AND filtered IS NULL', id);
export const reminderOf = (id) => load()[id] || null;
export function setReminder(id, r) {
  if (!deck(id)) throw bad('That deck no longer exists', 404); const l = load(); for (const k of Object.keys(l)) if (!deck(+k)) delete l[k]; if (!r) { delete l[id]; setRaw('deckremind', l); return null; }
  const days = [...new Set(Array.isArray(r.days) ? r.days : [])].sort((a, b) => a - b); if (!days.length || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw bad('Choose at least one day'); if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)) throw bad('Choose a time'); if (isQuiet(parseHM(r.time))) throw bad(`That’s inside your quiet hours (${settings().quietFrom} to ${settings().quietTo}), so it would never ring. Choose another time.`);
  l[id] = { days, time: r.time }; setRaw('deckremind', l); return l[id];
}
/** Cards waiting in a deck on a study day. For days ahead it assumes no studying until then; the phone asks again when the time comes. */
function waiting(id, day, tree) {
  const d = tree.byId.get(id); if (!d) return 0; if (day <= today()) return d.counts.new + d.counts.learn + d.counts.review; const ids = inList(subtree(id).map((x) => x.id));
  const r = get(`SELECT sum(state=2 AND due<=?) r, sum(state=0) n, sum(state IN (1,3)) l FROM cards WHERE did IN (${ids}) AND suspended=0`, day); return Math.min(r.r || 0, d.limRev) + Math.min(r.n || 0, d.limNew) + (r.l || 0);
}
const say = (d, n) => ({ title: `${d.name.split('::').pop()} is waiting`, body: `${n} card${n === 1 ? ' is' : 's are'} ready. A short session is enough.`, tag: `deck-${d.id}`, url: `/#/study/${d.id}` });
export function deckUpcoming(days = 14) {
  if (!settings().tz) return []; const l = Object.entries(load()); if (!l.length) return []; const tree = deckTree(); const now = clock.now(); const out = []; const t = studyDay(now, tz(), 0);
  for (const [k, r] of l) { const d = deck(+k); const m = parseHM(r.time); if (!d || isQuiet(m)) continue; for (let c = t - 1; c < t + days; c++) { if (!r.days.includes(weekday(c))) continue; const at = dayStart(c, tz(), 0) + m * 60000; if (at < now - 3600000) continue; const n = waiting(d.id, dayOf(at), tree); if (n) out.push({ key: `${c}:deck-${d.id}`, at, ...say(d, n) }); } }
  return out.sort((a, b) => a.at - b.at);
}
/** What a snoozed deck reminder should say now, if anything. */
export function deckNow(id) { const d = deck(id); const n = d && waiting(id, today(), deckTree()); return n ? say(d, n) : null; }

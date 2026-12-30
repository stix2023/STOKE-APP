// Exam dates and easy days: small, honest nudges to the schedule. The memory model decides how long a card can wait;
// this only picks the best day near that, and brings cards back before an exam.
import { all, get, run, today, settings, undoable, hash } from './db.js';
import { bad } from './notes.js';

export const dayOfDate = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5);
export const weekday = (day) => (day + 3) % 7; // Monday is 0
const SHARE = [1, 0.5, 0]; const COST = [1, 3, 1000];
/** 0 normal, 1 light, 2 as few cards as possible. */
export const ease = (day) => settings().easyDays?.[weekday(day)] || 0; export const shareOf = (day) => SHARE[ease(day)];
export const hasEasy = () => (settings().easyDays || []).some((x) => x > 0);
export function checkEasy(a) { if (!Array.isArray(a) || a.length !== 7 || a.some((x) => ![0, 1, 2].includes(x))) throw bad('Choose normal, light or off for each day'); if (a.every((x) => x === 2)) throw bad('Leave at least one day for studying'); return a; }

/** The exam that applies to a deck: its own, or that of the nearest deck above it. Past exams no longer count. */
export function examOf(name, t = today()) { const p = String(name || '').split('::'); for (; p.length; p.pop()) { const e = get('SELECT exam FROM decks WHERE name=?', p.join('::'))?.exam; if (e && dayOfDate(e) >= t) return dayOfDate(e); } return null; }
export function setExam(id, date) {
  if (date) { if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(dayOfDate(date))) throw bad('Choose a date'); const d = dayOfDate(date); if (d <= today()) throw bad('Choose a date after today'); if (d > today() + 1100) throw bad('That date is too far away'); }
  undoable('Exam date', () => run('UPDATE decks SET exam=? WHERE id=?', date || null, id));
}
/** New cards to start today so that every card is learned two days before the exam. */
export function pace(exam, left, doneToday, t = today()) {
  const start = left + doneToday; if (!start) return 0; let sum = 0; for (let d = t; d <= Math.max(t, exam - 3); d++) sum += shareOf(d); if (!sum) return start; return Math.ceil(start * shareOf(t) / sum);
}
const reach = (ivl) => { let d = 1; for (const [a, b, f] of [[2.5, 7, 0.15], [7, 20, 0.1], [20, Infinity, 0.05]]) d += f * Math.max(0, Math.min(ivl, b) - a); return Math.round(d); };
/** The quietest day within reach of `day`, leaning away from easy days. */
function quietest(day, spread, lo, hi, me = 0) {
  let best = day; let low = Infinity; for (let i = 0; i <= spread * 2; i++) { const d = day + (i % 2 ? (i + 1) / 2 : -i / 2); if (d < lo || d > hi) continue; const c = (get('SELECT count(*) c FROM cards WHERE state=2 AND suspended=0 AND due=? AND id<>?', d, me).c + 1) * COST[ease(d)]; if (c < low) { low = c; best = d; } } return best;
}
/** Settles one interval on a day. */
export function settle(ivl, card, exam, t = today()) {
  let day = t + ivl; let hi = Infinity;
  if (exam && t < exam - 7 && day >= exam) { const from = Math.max(t + 1, exam - 7); day = from + hash(`${card.id}:exam`) % (exam - from); hi = exam - 1; } // once more in the last week
  else if (exam && day < exam) hi = exam - 1;
  if (hasEasy() && day - t >= 2) day = quietest(day, reach(day - t), t + 2, hi, card.id); return Math.max(1, day - t);
}
/** After easy days change: moves cards already waiting on those days. */
export function spread() {
  const t = today(); if (!hasEasy()) return 0;
  return undoable('Easy days', () => { let n = 0; for (const c of all('SELECT c.id,c.due,c.ivl,d.name FROM cards c JOIN decks d ON d.id=(CASE WHEN c.odid THEN c.odid ELSE c.did END) WHERE c.state=2 AND c.suspended=0 AND c.due>? AND c.due<=? ORDER BY c.due,c.id', t, t + 120)) {
    const e = ease(c.due); if (!e || (e === 1 && hash(`${c.id}:${c.due}`) % 2)) continue; const exam = examOf(c.name, t); const day = quietest(c.due, Math.max(2, reach(c.ivl)), t + 1, exam && c.due < exam ? exam - 1 : Infinity, c.id); if (day === c.due) continue; run('UPDATE cards SET due=?,ivl=? WHERE id=?', day, Math.max(1, c.ivl + day - c.due), c.id); n++; } return n; });
}
